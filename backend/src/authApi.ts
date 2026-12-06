import { createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router } from 'express';

const scrypt = promisify(nodeScrypt);
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;
const DATABASE_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED',
  'ETIMEDOUT',
  'ENOTFOUND',
  'PROTOCOL_CONNECTION_LOST',
  'ER_CON_COUNT_ERROR',
  'ER_ACCESS_DENIED_ERROR',
  'ER_BAD_DB_ERROR',
  'ER_DBACCESS_DENIED_ERROR',
  'ER_TABLEACCESS_DENIED_ERROR',
]);

export interface AuthUserRecord {
  id: string;
  name: string;
  email: string;
  passwordSalt: string;
  passwordHash: string;
}

export interface AuthRepository {
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  findById(id: string): Promise<AuthUserRecord | null>;
  createUser(input: {
    name: string;
    email: string;
    passwordSalt: string;
    passwordHash: string;
  }): Promise<AuthUserRecord>;
}

interface PublicUser {
  id: string;
  name: string;
  email: string;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isDatabaseUnavailable(error: unknown): boolean {
  if (!isObject(error) || typeof error.code !== 'string') return false;
  return DATABASE_UNAVAILABLE_CODES.has(error.code);
}

function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function publicUser(user: AuthUserRecord): PublicUser {
  // Keep password hashes and salts out of every API response.
  return { id: user.id, name: user.name, email: user.email };
}

// A per-user random salt makes identical passwords produce different stored hashes.
async function passwordHash(password: string, salt: string): Promise<string> {
  const hash = await scrypt(password, salt, 64) as Buffer;
  return hash.toString('hex');
}

async function checkPassword(password: string, salt: string, expected: string): Promise<boolean> {
  const actual = Buffer.from(await passwordHash(password, salt), 'hex');
  const stored = Buffer.from(expected, 'hex');
  // Compare fixed-length hashes in constant time to avoid leaking hash bytes through timing.
  return actual.length === stored.length && timingSafeEqual(actual, stored);
}

// The signed payload contains only a user ID and expiry; the server secret prevents tampering.
function createToken(userId: string, secret: string, now: number) {
  const expiresAtSeconds = Math.floor(now / 1000) + SESSION_DURATION_SECONDS;
  const payload = Buffer.from(JSON.stringify({ sub: userId, exp: expiresAtSeconds })).toString('base64url');
  const signature = createHmac('sha256', secret).update(payload).digest('base64url');
  return {
    token: `${payload}.${signature}`,
    expiresAt: new Date(expiresAtSeconds * 1000).toISOString(),
  };
}

function verifyToken(token: string, secret: string, now: number): string | null {
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = createHmac('sha256', secret).update(payload).digest();
  const actual = Buffer.from(signature, 'base64url');
  // Verify the signature before trusting any decoded claim.
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
  try {
    const data: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (!isObject(data) || typeof data.sub !== 'string' ||
      typeof data.exp !== 'number' || data.exp <= Math.floor(now / 1000)) return null;
    return data.sub;
  } catch {
    return null;
  }
}

function bearerToken(header: string | undefined): string | null {
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function authResponse(user: AuthUserRecord, secret: string) {
  return { ...createToken(user.id, secret, Date.now()), user: publicUser(user) };
}

export function createAuthRouter(repository: AuthRepository, tokenSecret: string): Router {
  // Inject persistence and signing configuration so the same routes can be tested without MySQL.
  const router = Router();

  router.post('/register', async (req, res) => {
    const body: unknown = req.body;
    if (!isObject(body) || typeof body.name !== 'string' || !body.name.trim() ||
      body.name.trim().length > 80 || !validEmail(body.email) ||
      typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
      res.status(400).json({ error: 'Enter a name, valid email, and password with at least 8 characters.' });
      return;
    }

    try {
      const email = body.email.trim().toLowerCase();
      const salt = randomBytes(16).toString('hex');
      const user = await repository.createUser({
        name: body.name.trim(),
        email,
        passwordSalt: salt,
        passwordHash: await passwordHash(body.password, salt),
      });
      res.status(201).json(authResponse(user, tokenSecret));
    } catch (error) {
      if (isObject(error) && error.code === 'ER_DUP_ENTRY') {
        res.status(409).json({ error: 'An account with this email already exists.' });
        return;
      }
      console.error('Account registration failed:', error);
      if (isDatabaseUnavailable(error)) {
        res.status(503).json({ error: 'The account database is unavailable. Start MySQL and check the backend database settings.' });
        return;
      }
      res.status(500).json({ error: 'Could not create your account. Please try again.' });
    }
  });

  router.post('/login', async (req, res) => {
    const body: unknown = req.body;
    if (!isObject(body) || !validEmail(body.email) ||
      typeof body.password !== 'string' || body.password.length < 1 || body.password.length > 128) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    try {
      const user = await repository.findByEmail(body.email.trim().toLowerCase());
      const valid = user
        ? await checkPassword(body.password, user.passwordSalt, user.passwordHash)
        : false;
      if (!user || !valid) {
        res.status(401).json({ error: 'Email or password is incorrect.' });
        return;
      }
      res.json(authResponse(user, tokenSecret));
    } catch (error) {
      console.error('Account login failed:', error);
      if (isDatabaseUnavailable(error)) {
        res.status(503).json({ error: 'The account database is unavailable. Start MySQL and check the backend database settings.' });
        return;
      }
      res.status(500).json({ error: 'Could not sign in. Please try again.' });
    }
  });

  router.get('/me', async (req, res) => {
    const token = bearerToken(req.get('authorization'));
    const userId = token ? verifyToken(token, tokenSecret, Date.now()) : null;
    if (!userId) {
      res.status(401).json({ error: 'Sign in again to continue.' });
      return;
    }
    try {
      const user = await repository.findById(userId);
      if (!user) {
        res.status(401).json({ error: 'Sign in again to continue.' });
        return;
      }
      res.json({ user: publicUser(user) });
    } catch (error) {
      console.error('Account lookup failed:', error);
      res.status(500).json({ error: 'Could not load your account. Please try again.' });
    }
  });

  return router;
}

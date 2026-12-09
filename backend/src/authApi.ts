import { createHmac, randomBytes, scrypt as nodeScrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { Router, type RequestHandler } from 'express';

const scrypt = promisify(nodeScrypt);
// Sessions are short-lived bearer credentials; the client must sign in again after seven days.
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7;
const DUMMY_PASSWORD_SALT = randomBytes(16).toString('hex');
const DUMMY_PASSWORD_HASH = '00'.repeat(64);
// Only known connection/availability failures are reported as a recoverable database outage.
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
  /** Per-account random salt stored alongside the derived password hash. */
  passwordSalt: string;
  /** Scrypt-derived password verifier; the original password is never persisted. */
  passwordHash: string;
}

/**
 * Persistence boundary for authentication. Routes depend on this interface
 * rather than MySQL directly, which keeps HTTP behavior independently testable.
 */
export interface AuthRepository {
  /** Find an account by its normalized email address. */
  findByEmail(email: string): Promise<AuthUserRecord | null>;
  /** Load an account for a verified session subject. */
  findById(id: string): Promise<AuthUserRecord | null>;
  /** Persist an account with an already-generated salt and password hash. */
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

/** Applies basic email syntax and length checks; it is not full RFC mailbox validation. */
function validEmail(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 254 &&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

function publicUser(user: AuthUserRecord): PublicUser {
  // Keep password hashes and salts out of every API response.
  return { id: user.id, name: user.name, email: user.email };
}

/**
 * Derive a fixed-size password verifier using scrypt. Registration supplies a
 * fresh random salt for each account, so equal passwords do not yield equal hashes.
 */
async function passwordHash(password: string, salt: string): Promise<string> {
  const hash = await scrypt(password, salt, 64) as Buffer;
  return hash.toString('hex');
}

async function checkPassword(password: string, salt: string, expected: string): Promise<boolean> {
  const actual = Buffer.from(await passwordHash(password, salt), 'hex');
  const stored = Buffer.from(expected, 'hex');
  // timingSafeEqual requires equal-length buffers; compare only after checking that condition.
  return actual.length === stored.length && timingSafeEqual(actual, stored);
}

/**
 * Create a URL-safe token containing only a user ID and expiry. HMAC-SHA256
 * binds the encoded payload to the server secret so clients cannot edit claims.
 */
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
  // Authenticate the encoded payload before decoding or trusting its claims.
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
  // Require the standard scheme and reject an empty credential.
  if (!header?.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  return token || null;
}

function authResponse(user: AuthUserRecord, secret: string) {
  return { ...createToken(user.id, secret, Date.now()), user: publicUser(user) };
}

export function requireAccount(repository: AuthRepository, tokenSecret: string): RequestHandler {
  return async (req, res, next) => {
    res.set('Cache-Control', 'no-store');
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
      res.locals.user = publicUser(user);
      next();
    } catch (error) {
      console.error('Account lookup failed:', error);
      res.status(isDatabaseUnavailable(error) ? 503 : 500).json({ error: 'Could not load your account. Please try again.' });
    }
  };
}

export function createAuthRouter(repository: AuthRepository, tokenSecret: string): Router {
  /**
   * Inject persistence and signing configuration so the HTTP routes can be
   * exercised with a fake repository, without requiring a live database.
   */
  const router = Router();
  const credentialChecks: number[] = [];
  let activeChecks = 0;
  router.use((_req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });

  function allowCredentialCheck(): boolean {
    const now = Date.now();
    while (credentialChecks.length && credentialChecks[0] <= now - 60000) credentialChecks.shift();
    if (activeChecks >= 4 || credentialChecks.length >= 60) return false;
    credentialChecks.push(now);
    activeChecks++;
    return true;
  }

  // Validate and normalize user input before persistence; never return stored credentials.
  router.post('/register', async (req, res) => {
    const body: unknown = req.body;
    if (!isObject(body) || typeof body.name !== 'string' || !body.name.trim() ||
      body.name.trim().length > 80 || !validEmail(body.email) ||
      typeof body.password !== 'string' || body.password.length < 8 || body.password.length > 128) {
      res.status(400).json({ error: 'Enter a name, valid email, and password with at least 8 characters.' });
      return;
    }

    if (!allowCredentialCheck()) {
      res.set('Retry-After', '60').status(429).json({ error: 'Too many account requests. Try again shortly.' });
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
    } finally {
      activeChecks--;
    }
  });

  // Use the same generic 401 response for unknown accounts and wrong passwords.
  router.post('/login', async (req, res) => {
    const body: unknown = req.body;
    if (!isObject(body) || !validEmail(body.email) ||
      typeof body.password !== 'string' || body.password.length < 1 || body.password.length > 128) {
      res.status(400).json({ error: 'Enter a valid email and password.' });
      return;
    }

    if (!allowCredentialCheck()) {
      res.set('Retry-After', '60').status(429).json({ error: 'Too many account requests. Try again shortly.' });
      return;
    }
    try {
      const user = await repository.findByEmail(body.email.trim().toLowerCase());
      const valid = await checkPassword(body.password, user?.passwordSalt ?? DUMMY_PASSWORD_SALT,
        user?.passwordHash ?? DUMMY_PASSWORD_HASH);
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
    } finally {
      activeChecks--;
    }
  });

  // A valid signature and unexpired token are not enough if the account was deleted.
  router.get('/me', requireAccount(repository, tokenSecret), (_req, res) => {
    res.json({ user: res.locals.user });
  });

  return router;
}

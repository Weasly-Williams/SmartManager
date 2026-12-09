import express from 'express';
import { createHmac } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AuthRepository, AuthUserRecord } from './authApi.js';
import { createAuthRouter } from './authApi.js';

describe('authentication API', () => {
  // Keep the tests independent of MySQL while implementing the repository contract,
  // including the duplicate-account and database-outage errors handled by the routes.
  const users = new Map<string, AuthUserRecord>();
  let databaseUnavailable = false;
  const repository: AuthRepository = {
    async findByEmail(email) {
      return users.get(email) ?? null;
    },
    async findById(id) {
      return [...users.values()].find((user) => user.id === id) ?? null;
    },
    async createUser(input) {
      if (databaseUnavailable) throw Object.assign(new Error('database unavailable'), { code: 'ECONNREFUSED' });
      if (users.has(input.email)) throw Object.assign(new Error('duplicate'), { code: 'ER_DUP_ENTRY' });
      const user = { id: String(users.size + 1), ...input };
      users.set(user.email, user);
      return user;
    },
  };
  let server: Server;
  let baseUrl: string;

  beforeEach(() => {
    users.clear();
    databaseUnavailable = false;
  });
  beforeEach(async () => {
    // Each test gets a fresh Express listener and router configured with a known test secret.
    const app = express();
    app.use(express.json());
    app.use('/api/auth', createAuthRouter(repository, 'test-secret'));
    server = app.listen(0);
    await new Promise<void>((resolve) => server.once('listening', resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api/auth`;
  });
  afterEach(async () => {
    databaseUnavailable = false;
    jest.restoreAllMocks();
    await new Promise<void>((resolve, reject) => {
      server.close((error) => error ? reject(error) : resolve());
    });
  });

  test('Correct Case: registers securely and accepts the signed session at /me', async () => {
    const register = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor', email: 'TAYLOR@example.com', password: 'a-safe-password' }),
    });
    expect(register.status).toBe(201);
    const session = await register.json() as { token: string; user: { id: string; name: string; email: string } };
    expect(session.user).toMatchObject({ name: 'Taylor', email: 'taylor@example.com' });
    expect(session.user).not.toHaveProperty('passwordHash');
    expect(users.get('taylor@example.com')?.passwordHash).not.toBe('a-safe-password');

    const me = await fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${session.token}` } });
    expect(me.status).toBe(200);
    expect(await me.json()).toEqual({ user: { id: '1', name: 'Taylor', email: 'taylor@example.com' } });
  });

  test('Incorrect Case: rejects short passwords, duplicate emails, and incorrect credentials', async () => {
    const send = (path: string, password: string) => fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor', email: 'taylor@example.com', password }),
    });
    expect((await send('/register', 'short')).status).toBe(400);
    expect((await send('/register', 'long-enough-password')).status).toBe(201);
    expect((await send('/register', 'long-enough-password')).status).toBe(409);
    expect((await send('/login', 'incorrect-password')).status).toBe(401);
    expect((await fetch(`${baseUrl}/me`)).status).toBe(401);
  });

  test('Boundary Condition: accepts the registration field limits and rejects values just over them', async () => {
    const register = (name: string, email: string, password: string) => fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password }),
    });

    expect((await register('T', 't@example.com', '12345678')).status).toBe(201);
    const maxLengthEmail = `${'a'.repeat(249)}@b.co`;
    expect(maxLengthEmail).toHaveLength(254);
    expect((await register('N'.repeat(80), maxLengthEmail, 'p'.repeat(128))).status).toBe(201);

    expect((await register('N'.repeat(81), 'long-name@example.com', '12345678')).status).toBe(400);
    expect((await register('T', 'a'.repeat(250) + '@b.co', '12345678')).status).toBe(400);
    expect((await register('T', 'long-password@example.com', 'p'.repeat(129))).status).toBe(400);
  });

  test('Edge Case: handles missing or malformed bodies and unknown-account login safely', async () => {
    const post = (path: string, body: unknown) => fetch(`${baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    expect((await post('/register', null)).status).toBe(400);
    expect((await post('/register', { name: ' ', email: 'bad', password: '' })).status).toBe(400);
    expect((await post('/login', {})).status).toBe(400);
    const unknownUser = await post('/login', { email: 'nobody@example.com', password: 'a-safe-password' });
    expect(unknownUser.status).toBe(401);
    expect(await unknownUser.json()).toEqual({ error: 'Email or password is incorrect.' });

    const malformedToken = await fetch(`${baseUrl}/me`, {
      headers: { Authorization: 'Bearer not.a.valid.token' },
    });
    expect(malformedToken.status).toBe(401);
  });

  test('returns an actionable error when the account database is unavailable', async () => {
    databaseUnavailable = true;
    jest.spyOn(console, 'error').mockImplementation(() => undefined);
    const response = await fetch(`${baseUrl}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor', email: 'taylor@example.com', password: 'a-safe-password' }),
    });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({
      error: 'The account database is unavailable. Start MySQL and check the backend database settings.',
    });
  });

  test('rejects expired, tampered, and deleted-account sessions', async () => {
    const registered = await fetch(`${baseUrl}/register`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Taylor', email: 'taylor@example.com', password: 'long-enough-password' }),
    });
    const { token } = await registered.json() as { token: string };
    const request = (credential: string) => fetch(`${baseUrl}/me`, { headers: { Authorization: `Bearer ${credential}` } });
    const [payload, signature] = token.split('.');
    const tampered = (signature[0] === 'a' ? 'b' : 'a') + signature.slice(1);
    expect((await request(`${payload}.${tampered}`)).status).toBe(401);
    const expired = Buffer.from(JSON.stringify({ sub: '1', exp: 1 })).toString('base64url');
    const signedExpired = createHmac('sha256', 'test-secret').update(expired).digest('base64url');
    expect((await request(`${expired}.${signedExpired}`)).status).toBe(401);
    users.clear();
    expect((await request(token)).status).toBe(401);
  });

  test('bounds concurrent credential work and releases slots when requests finish', async () => {
    let release!: (user: AuthUserRecord | null) => void;
    let started!: () => void;
    const blocked = new Promise<AuthUserRecord | null>((resolve) => { release = resolve; });
    const filled = new Promise<void>((resolve) => { started = resolve; });
    let lookups = 0;
    jest.spyOn(repository, 'findByEmail').mockImplementation(async () => {
      if (++lookups === 4) started();
      return blocked;
    });
    const login = () => fetch(`${baseUrl}/login`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'taylor@example.com', password: 'long-enough-password' }),
    });
    const inFlight = Promise.all(Array.from({ length: 4 }, login));
    try {
      await filled;
      const limited = await login();
      expect(limited.status).toBe(429);
      expect(limited.headers.get('Retry-After')).toBe('60');
      expect(lookups).toBe(4);
    } finally {
      release(null);
      await inFlight;
    }
    expect((await login()).status).toBe(401);
  });
});

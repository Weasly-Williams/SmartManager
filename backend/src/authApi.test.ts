import express from 'express';
import { afterEach, beforeEach, describe, expect, jest, test } from '@jest/globals';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { AuthRepository, AuthUserRecord } from './authApi.js';
import { createAuthRouter } from './authApi.js';

describe('authentication API', () => {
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

  test('registers with a password hash and accepts a signed session', async () => {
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

  test('rejects short passwords, duplicate email addresses, and incorrect credentials', async () => {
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
});

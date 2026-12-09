import 'dotenv/config';
import cors from 'cors';
import express, { type Request } from 'express';
import { randomBytes } from 'node:crypto';
import mysql, { type ResultSetHeader, type RowDataPacket } from 'mysql2/promise';
import { createAuthRouter, requireAccount, type AuthRepository, type AuthUserRecord } from './authApi.js';
import { createAssistantRouter } from './assistantApi.js';
import type { Task } from './taskSorter.js';

const app = express();
const port = Number(process.env.PORT ?? 3000);
const pool = mysql.createPool({
  host: process.env.DB_HOST ?? '127.0.0.1',
  port: Number(process.env.DB_PORT ?? 3306),
  database: process.env.DB_NAME ?? 'smart_manager',
  user: process.env.DB_USER ?? 'smart_manager',
  password: process.env.DB_PASSWORD,
  connectionLimit: 5,
  connectTimeout: 5000,
});

app.disable('x-powered-by');
const configuredOrigin = process.env.CORS_ORIGIN || 'http://localhost:8081';
app.use(cors<Request>((req, callback) => {
  const origin = req.get('Origin');
  const page = origin ? URL.parse(origin) : null;
  const sameHostDevelopment = process.env.NODE_ENV !== 'production' &&
    page?.protocol === 'http:' && page.hostname === req.hostname.toLowerCase();

  callback(null, { origin: origin === configuredOrigin || sameHostDevelopment });
}));
app.use(express.json({ limit: '1mb' }));

let authSchemaReady: Promise<void> | null = null;
async function ensureAuthSchema() {
  if (!authSchemaReady) {
    // Share schema initialization across concurrent requests and retry if MySQL is temporarily unavailable.
    authSchemaReady = pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        email VARCHAR(254) NOT NULL UNIQUE,
        password_salt CHAR(32) NOT NULL,
        password_hash CHAR(128) NOT NULL,
        created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
      ) ENGINE=InnoDB
    `).then(() => undefined).catch((error: unknown) => {
      authSchemaReady = null;
      throw error;
    });
  }
  await authSchemaReady;
}

interface AuthUserRow extends RowDataPacket {
  id: number;
  name: string;
  email: string;
  password_salt: string;
  password_hash: string;
}

function authUser(row: AuthUserRow): AuthUserRecord {
  return {
    id: String(row.id),
    name: row.name,
    email: row.email,
    passwordSalt: row.password_salt,
    passwordHash: row.password_hash,
  };
}

const authRepository: AuthRepository = {
  async findByEmail(email) {
    await ensureAuthSchema();
    const [rows] = await pool.query<AuthUserRow[]>(
      'SELECT id, name, email, password_salt, password_hash FROM users WHERE email = ? LIMIT 1',
      [email],
    );
    return rows[0] ? authUser(rows[0]) : null;
  },
  async findById(id) {
    await ensureAuthSchema();
    const [rows] = await pool.query<AuthUserRow[]>(
      'SELECT id, name, email, password_salt, password_hash FROM users WHERE id = ? LIMIT 1',
      [id],
    );
    return rows[0] ? authUser(rows[0]) : null;
  },
  async createUser(input) {
    await ensureAuthSchema();
    const [result] = await pool.query<ResultSetHeader>(
      'INSERT INTO users (name, email, password_salt, password_hash) VALUES (?, ?, ?, ?)',
      [input.name, input.email, input.passwordSalt, input.passwordHash],
    );
    const user = await authRepository.findById(String(result.insertId));
    if (!user) throw new Error('Registered account could not be loaded.');
    return user;
  },
};

const production = process.env.NODE_ENV === 'production';
const tokenSecret = process.env.AUTH_TOKEN_SECRET?.trim() ||
  (production ? '' : randomBytes(32).toString('hex'));
// Production sessions must use a stable deployment secret; the development fallback changes on restart.
if (production && tokenSecret.length < 32) throw new Error('AUTH_TOKEN_SECRET must be at least 32 characters in production.');
app.use('/api/auth', createAuthRouter(authRepository, tokenSecret));

app.use('/api/assistant', createAssistantRouter({
  apiKey: process.env.OPENAI_API_KEY,
  model: process.env.OPENAI_MODEL,
  requireSession: production ? requireAccount(authRepository, tokenSecret) : undefined,
}));

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok', service: 'smart-manager-api' });
});

app.get('/api/health/db', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch (error) {
    console.error('Database health check failed:', error);
    res.status(503).json({ status: 'error', database: 'unavailable' });
  }
});

import { sortTasksByPriority } from './taskSorter.js';

app.get('/api/tasks/test-view', (req, res) => {
  const sampleTasks: Task[] = [
    { id: 1, title: 'Read CI/CD Project Rubric Chores', priority: 'low' },
    { id: 2, title: 'Debug Node Environment Port Blockages', priority: 'high' },
    { id: 3, title: 'Compile Final Group User Guide Document', priority: 'medium' },
    { id: 4, title: 'Review and Approve Pull Requests', priority: 'high' },
    { id: 5, title: 'Update Documentation for New Features', priority: 'medium' },
    {id: 6, title: 'Showing off our CI/CD Skills', priority: 'high'}
  ];

  const sortedTasks = sortTasksByPriority(sampleTasks);

  res.json({
    deploymentStatus: "Continuous Deployment is Fully Live! 🚀 ( Demo Branch )",
    serverTimestamp: new Date().toISOString(),
    orderedBacklog: sortedTasks
  });
});

const server = app.listen(port, process.env.HOST ?? '0.0.0.0', () => {
  console.log(`Smart Manager API listening on port ${port}`);
});

for (const signal of ['SIGINT', 'SIGTERM'] as const) {
  process.once(signal, () => {
    server.close(() => { void pool.end().then(() => process.exit(0)); });
    setTimeout(() => process.exit(1), 10000).unref();
  });
}

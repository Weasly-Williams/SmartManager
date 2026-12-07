import type { AppSession, AuthUser } from '../storage/authSession';

interface AuthResponse {
  token: string;
  expiresAt: string;
  user: AuthUser;
}

const API_URL = process.env.EXPO_PUBLIC_API_URL?.replace(/\/+$/, '');

function isAuthResponse(value: unknown): value is AuthResponse {
  if (!value || typeof value !== 'object') return false;
  const record = value as Record<string, unknown>;
  const user = record.user;
  return typeof record.token === 'string' && typeof record.expiresAt === 'string' &&
    !!user && typeof user === 'object' &&
    typeof (user as Record<string, unknown>).id === 'string' &&
    typeof (user as Record<string, unknown>).name === 'string' &&
    typeof (user as Record<string, unknown>).email === 'string';
}

export async function authenticate(
  action: 'login' | 'register',
  values: { email: string; password: string; name?: string },
): Promise<AppSession> {
  if (!API_URL) {
    throw new Error('Account sign-in is not configured. Set EXPO_PUBLIC_API_URL and restart the app.');
  }
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api/auth/${action}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    });
  } catch {
    throw new Error('Could not reach Smart Manager. Check your connection and try again.');
  }
  let data: unknown;
  try {
    data = await response.json();
  } catch {
    throw new Error('Smart Manager returned an invalid response. Please try again.');
  }
  if (!response.ok) {
    const message = data && typeof data === 'object' &&
      typeof (data as Record<string, unknown>).error === 'string'
      ? (data as Record<string, string>).error
      : 'Could not sign in. Please try again.';
    throw new Error(message);
  }
  if (!isAuthResponse(data)) throw new Error('Smart Manager returned an invalid account response.');
  return {
    kind: 'account',
    token: data.token,
    expiresAt: data.expiresAt,
    user: data.user,
  };
}

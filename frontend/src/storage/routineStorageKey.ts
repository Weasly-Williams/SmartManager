import type { AppSession } from './authSession';

export type RoutineStorageScope = 'guest' | `account:${string}`;

// Use the stable backend user ID, not email or display name, to isolate task data between accounts.
export function routineStorageScopeFor(session: AppSession): RoutineStorageScope {
  return session.kind === 'guest' ? 'guest' : `account:${session.user.id}`;
}

export function routineStorageKey(scope: RoutineStorageScope): string {
  return `@smart_manager/routines_v1/${encodeURIComponent(scope)}`;
}

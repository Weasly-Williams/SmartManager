export function themePreferenceKey(userId: string) {
  // Keep preferences private to an account and avoid collisions from special characters in IDs.
  return `@smart_manager/theme_v1/account:${encodeURIComponent(userId)}`;
}

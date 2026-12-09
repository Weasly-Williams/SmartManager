import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { resolveApiUrl } from './resolveApiUrl';

export const API_URL = resolveApiUrl({
  override: process.env.EXPO_PUBLIC_API_URL,
  development: __DEV__,
  platform: Platform.OS,
  expoHost: Constants.expoConfig?.hostUri,
  webHost: Platform.OS === 'web' ? globalThis.location?.hostname : undefined,
});

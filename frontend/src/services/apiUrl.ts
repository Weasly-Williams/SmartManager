import Constants from 'expo-constants';
import { Platform } from 'react-native';

function developmentApiUrl(): string | undefined {
  const host = Platform.OS === 'web'
    ? globalThis.location?.hostname
    : Constants.expoConfig?.hostUri?.match(/^(localhost|\d+(?:\.\d+){3}|\[[\da-f:]+\])(?::\d+)?$/i)?.[1];

  if (!host) return undefined;
  const apiHost = Platform.OS === 'android' && (host === 'localhost' || host === '127.0.0.1')
    ? '10.0.2.2'
    : host;

  return `http://${apiHost}:3000`;
}

export const API_URL = process.env.EXPO_PUBLIC_API_URL?.trim().replace(/\/+$/, '') ||
  (__DEV__ ? developmentApiUrl() : undefined);

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';

const STORAGE_HOST_KEY = 'wp_v3_host_url';
const LEGACY_TOKEN_KEY = 'wp_v3_auth_token';
const SECURE_TOKEN_KEY = 'wp_v3_auth_token_secure';

export const DEFAULT_HOST_URL = 'http://127.0.0.1:3891';

let migrationPromise: Promise<void> | null = null;

async function migrateLegacyTokenIfNeeded(): Promise<void> {
  if (!migrationPromise) {
    migrationPromise = (async () => {
      try {
        const legacy = await AsyncStorage.getItem(LEGACY_TOKEN_KEY);
        if (!legacy) return;
        const existingSecure = await SecureStore.getItemAsync(SECURE_TOKEN_KEY);
        if (!existingSecure && legacy.trim()) {
          await SecureStore.setItemAsync(SECURE_TOKEN_KEY, legacy.trim());
        }
        await AsyncStorage.removeItem(LEGACY_TOKEN_KEY);
      } catch {
        // Keep reading current store cleanly if migration cannot finish on unsupported runtime
      }
    })();
  }
  await migrationPromise;
}

export async function getServerConfig(): Promise<{ hostUrl: string; authToken: string }> {
  await migrateLegacyTokenIfNeeded();
  const [host, token] = await Promise.all([
    AsyncStorage.getItem(STORAGE_HOST_KEY),
    SecureStore.getItemAsync(SECURE_TOKEN_KEY).catch(() => null),
  ]);
  return {
    hostUrl: (host || DEFAULT_HOST_URL).trim().replace(/\/$/, ''),
    authToken: (token || '').trim(),
  };
}

export async function saveServerConfig(hostUrl: string, authToken?: string): Promise<void> {
  await migrateLegacyTokenIfNeeded();
  const normalizedHost = hostUrl.trim().replace(/\/$/, '') || DEFAULT_HOST_URL;
  await AsyncStorage.setItem(STORAGE_HOST_KEY, normalizedHost);
  if (typeof authToken === 'string') {
    const trimmed = authToken.trim();
    if (trimmed) {
      await SecureStore.setItemAsync(SECURE_TOKEN_KEY, trimmed);
    } else {
      await SecureStore.deleteItemAsync(SECURE_TOKEN_KEY);
    }
  }
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
}

export async function hasStoredAuthToken(): Promise<boolean> {
  const { authToken } = await getServerConfig();
  return authToken.length > 0;
}

export async function clearAuthToken(): Promise<void> {
  await migrateLegacyTokenIfNeeded();
  await SecureStore.deleteItemAsync(SECURE_TOKEN_KEY).catch(() => {});
  await AsyncStorage.removeItem(LEGACY_TOKEN_KEY).catch(() => {});
}

import * as Keychain from 'react-native-keychain';

const TOKEN_SERVICE = 'com.areamobile.auth';
const TOKEN_USERNAME = 'access_token';

const KEYSTORE_OPTIONS: Keychain.SetOptions = {
  service: TOKEN_SERVICE,
  // AES-GCM backed by the Android Keystore without requiring a biometric
  // prompt on every API request.
  storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
  securityLevel: Keychain.SECURITY_LEVEL.SECURE_SOFTWARE,
};

/**
 * Reads the saved JWT access token from the Android Keystore, or returns null
 * if no token is stored or the Keystore cannot be read.
 */
export async function readToken(): Promise<string | null> {
  try {
    const credentials = await Keychain.getGenericPassword({
      service: TOKEN_SERVICE,
    });
    if (!credentials || !credentials.password) {
      return null;
    }
    return credentials.password;
  } catch {
    return null;
  }
}

/**
 * Persists the JWT access token in the Android Keystore (never AsyncStorage).
 * Returns false if the Keystore write fails.
 */
export async function writeToken(token: string): Promise<boolean> {
  try {
    const saved = await Keychain.setGenericPassword(
      TOKEN_USERNAME,
      token,
      KEYSTORE_OPTIONS,
    );
    return saved !== false;
  } catch {
    return false;
  }
}

/** Deletes the JWT access token from the Android Keystore. */
export async function clearToken(): Promise<void> {
  try {
    await Keychain.resetGenericPassword({ service: TOKEN_SERVICE });
  } catch {
    // Ignore storage errors on logout so the user is never stuck signed in.
  }
}

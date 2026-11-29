import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Keychain from 'react-native-keychain';

import { clearToken, readToken, writeToken } from './tokenStorage';

beforeEach(async () => {
  jest.clearAllMocks();
  await AsyncStorage.clear();
  await clearToken();
});

describe('tokenStorage', () => {
  it('stores, reads, and clears the access token in the Android Keystore, never AsyncStorage', async () => {
    expect(await readToken()).toBeNull();

    const saved = await writeToken('jwt-secret-token');
    expect(saved).toBe(true);
    expect(Keychain.setGenericPassword).toHaveBeenCalledWith(
      'access_token',
      'jwt-secret-token',
      expect.objectContaining({
        service: 'com.areamobile.auth',
        storage: Keychain.STORAGE_TYPE.AES_GCM_NO_AUTH,
        securityLevel: Keychain.SECURITY_LEVEL.SECURE_SOFTWARE,
      }),
    );
    expect(await readToken()).toBe('jwt-secret-token');

    // Never written to AsyncStorage.
    expect(await AsyncStorage.getAllKeys()).toEqual([]);

    await clearToken();
    expect(await readToken()).toBeNull();
  });

  it('returns false on write failure and null on read failure without throwing', async () => {
    (Keychain.setGenericPassword as jest.Mock).mockRejectedValueOnce(
      new Error('keystore locked'),
    );
    await expect(writeToken('jwt')).resolves.toBe(false);

    (Keychain.getGenericPassword as jest.Mock).mockRejectedValueOnce(
      new Error('keystore locked'),
    );
    await expect(readToken()).resolves.toBeNull();

    (Keychain.resetGenericPassword as jest.Mock).mockRejectedValueOnce(
      new Error('keystore locked'),
    );
    await expect(clearToken()).resolves.toBeUndefined();
  });
});

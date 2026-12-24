import '@testing-library/react-native/matchers';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest'),
);

jest.mock('react-native-localize', () =>
  require('react-native-localize/mock/jest'),
);

jest.mock(
  'react-native-safe-area-context',
  () => require('react-native-safe-area-context/jest/mock').default,
);

jest.mock('./src/specs/NativeCustomTabs', () => ({
  __esModule: true,
  default: { open: jest.fn(() => Promise.resolve()) },
}));

jest.mock('react-native-keychain', () => {
  const store = new Map<
    string,
    { username: string; password: string; service: string; storage: string }
  >();
  const serviceOf = (options?: { service?: string }) =>
    options?.service ?? 'default';

  const STORAGE_TYPE = {
    AES_CBC: 'KeystoreAESCBC',
    AES_GCM_NO_AUTH: 'KeystoreAESGCM_NoAuth',
    AES_GCM: 'KeystoreAESGCM',
    RSA: 'KeystoreRSAECB',
  };
  const SECURITY_LEVEL = {
    SECURE_SOFTWARE: 'SECURE_SOFTWARE',
    SECURE_HARDWARE: 'SECURE_HARDWARE',
    ANY: 'ANY',
  };

  return {
    STORAGE_TYPE,
    SECURITY_LEVEL,
    setGenericPassword: jest.fn(
      async (
        username: string,
        password: string,
        options?: { service?: string; storage?: string },
      ) => {
        const service = serviceOf(options);
        const storage = options?.storage ?? STORAGE_TYPE.AES_GCM_NO_AUTH;
        store.set(service, { username, password, service, storage });
        return { service, storage };
      },
    ),
    getGenericPassword: jest.fn(async (options?: { service?: string }) => {
      return store.get(serviceOf(options)) ?? false;
    }),
    resetGenericPassword: jest.fn(async (options?: { service?: string }) => {
      store.delete(serviceOf(options));
      return true;
    }),
  };
});

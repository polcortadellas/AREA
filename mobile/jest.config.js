module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@area/shared$': '<rootDir>/../shared/src/index.ts',
    '^@area/shared/(.*)$': '<rootDir>/../shared/src/$1',
  },
  // These packages ship untranspiled ES modules.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage|@react-navigation|react-native-keychain|react-native-screens|react-native-safe-area-context|react-native-localize|@noble/hashes)/)',
  ],
};

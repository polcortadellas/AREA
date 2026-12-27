module.exports = {
  preset: '@react-native/jest-preset',
  setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
  moduleNameMapper: {
    '^@area/shared$': '<rootDir>/../shared/src/index.ts',
    '^@area/shared/(.*)$': '<rootDir>/../shared/src/$1',
    // The package's react-native entry is .mjs, which babel-jest skips.
    '^lucide-react-native$':
      '<rootDir>/node_modules/lucide-react-native/dist/cjs/lucide-react-native.js',
  },
  // Like nodeModulesPaths in metro.config.js: ../shared has no node_modules.
  modulePaths: ['<rootDir>/node_modules'],
  // These packages ship untranspiled ES modules.
  transformIgnorePatterns: [
    'node_modules/(?!((jest-)?react-native|@react-native(-community)?|@react-native-async-storage|@react-navigation|react-native-keychain|react-native-screens|react-native-safe-area-context|react-native-localize|react-native-svg|@noble/hashes)/)',
  ],
};

import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  ServerSetup: undefined;
  Login: undefined;
  Home: undefined;
  Services: undefined;
  Settings: undefined;
};

export type RootScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;

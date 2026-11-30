import type { NativeStackScreenProps } from '@react-navigation/native-stack';

export type RootStackParamList = {
  ServerSetup: undefined;
  Login: undefined;
  Home: undefined;
  Services: undefined;
  WorkflowDetail: { workflowId: string; workflowName: string };
  RunDetail: { workflowId: string; runId: string; workflowName: string };
  Settings: undefined;
};

export type RootScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;

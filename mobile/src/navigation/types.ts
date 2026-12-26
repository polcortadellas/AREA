import type { BottomTabScreenProps } from '@react-navigation/bottom-tabs';
import type {
  CompositeScreenProps,
  NavigatorScreenParams,
} from '@react-navigation/native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';

/** The three bottom tabs shown once signed in. */
export type MainTabParamList = {
  Workflows: undefined;
  Services: undefined;
  Settings: undefined;
};

export type RootStackParamList = {
  ServerSetup: undefined;
  Login: undefined;
  Register: undefined;
  CheckEmail: { email: string };
  Main: NavigatorScreenParams<MainTabParamList> | undefined;
  WorkflowDetail: { workflowId: string; workflowName: string };
  RunDetail: { workflowId: string; runId: string; workflowName: string };
  Settings: undefined;
};

export type RootScreenProps<T extends keyof RootStackParamList> =
  NativeStackScreenProps<RootStackParamList, T>;

export type MainTabScreenProps<T extends keyof MainTabParamList> =
  CompositeScreenProps<
    BottomTabScreenProps<MainTabParamList, T>,
    NativeStackScreenProps<RootStackParamList>
  >;

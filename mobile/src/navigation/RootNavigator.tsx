import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { Plug, Settings, Workflow, type LucideIcon } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';

import {
  CheckEmailScreen,
  LoginScreen,
  RegisterScreen,
  useAuth,
} from '../features/auth';
import { RunDetailScreen, WorkflowDetailScreen } from '../features/history';
import { HomeScreen } from '../features/home/HomeScreen';
import { ServerSettingsScreen, useServerConfig } from '../features/server';
import { ServicesScreen } from '../features/services';
import { SettingsScreen } from '../features/settings';
import { fontFamily, fontSize, spacing, useTheme } from '../theme/theme';
import type { MainTabParamList, RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

const TAB_ICONS: Record<keyof MainTabParamList, LucideIcon> = {
  Workflows: Workflow,
  Services: Plug,
  Settings: Settings,
};

/** Active tab: a lime pill (onPrimary icon) with a primaryEdge outline. */
function TabIcon({
  name,
  focused,
  color,
}: {
  name: keyof MainTabParamList;
  focused: boolean;
  color: string;
}) {
  const { colors } = useTheme();
  const Icon = TAB_ICONS[name];
  return (
    <View
      style={[
        styles.tabPill,
        focused && {
          backgroundColor: colors.primary,
          borderColor: colors.primaryEdge,
        },
      ]}
    >
      <Icon
        size={22}
        color={focused ? colors.onPrimary : color}
        strokeWidth={focused ? 2.25 : 2}
      />
    </View>
  );
}

function tabIconFor(name: keyof MainTabParamList) {
  return function renderTabIcon({
    focused,
    color,
  }: {
    focused: boolean;
    color: string;
  }) {
    return <TabIcon name={name} focused={focused} color={color} />;
  };
}

function MainTabs() {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerTitleStyle: {
          fontFamily: fontFamily.display,
          fontSize: fontSize.title,
        },
        headerStyle: {
          height: 64 + insets.top,
          backgroundColor: colors.background,
          borderBottomWidth: 2,
          borderBottomColor: colors.inkStrong,
        },
        headerShadowVisible: false,
        // Lime is a fill only: the active label stays in text colour.
        tabBarActiveTintColor: colors.text,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarStyle: {
          height: 64 + insets.bottom,
          paddingTop: spacing.xs + 2,
          borderTopColor: colors.cardBorder,
        },
        tabBarLabelStyle: {
          fontFamily: fontFamily.medium,
          fontSize: fontSize.caption,
        },
        tabBarButtonTestID: `tab-${route.name.toLowerCase()}`,
        tabBarIcon: tabIconFor(route.name),
      })}
    >
      <Tab.Screen
        name="Workflows"
        component={HomeScreen}
        options={{ title: t('workflows.title') }}
      />
      <Tab.Screen
        name="Services"
        component={ServicesScreen}
        options={{ title: t('nav.services') }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{ title: t('settings.title') }}
      />
    </Tab.Navigator>
  );
}

export function RootNavigator() {
  const { t } = useTranslation();
  const { serverUrl, loaded: serverLoaded } = useServerConfig();
  const { token, loaded: authLoaded } = useAuth();
  const { colors, dark } = useTheme();

  // Wait for both saved config and Keystore token so the first screen is right.
  if (!serverLoaded || !authLoaded) {
    return null;
  }

  const base = dark ? DarkTheme : DefaultTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      // Navigation tints text (back buttons) with `primary`: use link blue.
      primary: colors.link,
      background: colors.background,
      card: colors.surface,
      text: colors.text,
      border: colors.cardBorder,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          // With a size, Android scales the title with the user's font size.
          headerTitleStyle: {
            fontFamily: fontFamily.semibold,
            fontSize: fontSize.title,
          },
        }}
      >
        {!serverUrl ? (
          <Stack.Screen
            name="ServerSetup"
            component={ServerSettingsScreen}
            options={{ title: t('settings.title'), headerBackVisible: false }}
          />
        ) : !token ? (
          <>
            <Stack.Screen
              name="Login"
              component={LoginScreen}
              options={{ title: t('auth.login.title') }}
            />
            <Stack.Screen
              name="Register"
              component={RegisterScreen}
              options={{ title: t('auth.register.title') }}
            />
            <Stack.Screen
              name="CheckEmail"
              component={CheckEmailScreen}
              options={{ title: t('auth.checkEmail.title') }}
            />
            <Stack.Screen
              name="Settings"
              component={ServerSettingsScreen}
              options={{ title: t('settings.title') }}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Main"
              component={MainTabs}
              options={{ headerShown: false }}
            />
            <Stack.Screen
              name="WorkflowDetail"
              component={WorkflowDetailScreen}
              options={({ route }) => ({
                title: route.params.workflowName || t('nav.workflowDetail'),
              })}
            />
            <Stack.Screen
              name="RunDetail"
              component={RunDetailScreen}
              options={{ title: t('nav.runDetail') }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

const styles = StyleSheet.create({
  tabPill: {
    width: 64,
    height: 32,
    borderRadius: 16,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useTranslation } from 'react-i18next';

import { LoginScreen, useAuth } from '../features/auth';
import { RunDetailScreen, WorkflowDetailScreen } from '../features/history';
import { HomeScreen } from '../features/home/HomeScreen';
import { ServerSettingsScreen, useServerConfig } from '../features/server';
import { ServicesScreen } from '../features/services';
import { useTheme } from '../theme/theme';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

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
      primary: colors.primary,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator>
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
              name="Settings"
              component={ServerSettingsScreen}
              options={{ title: t('settings.title') }}
            />
          </>
        ) : (
          <>
            <Stack.Screen
              name="Home"
              component={HomeScreen}
              options={{ title: t('home.title') }}
            />
            <Stack.Screen
              name="Services"
              component={ServicesScreen}
              options={{ title: t('nav.services') }}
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
            <Stack.Screen
              name="Settings"
              component={ServerSettingsScreen}
              options={{ title: t('settings.title') }}
            />
          </>
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

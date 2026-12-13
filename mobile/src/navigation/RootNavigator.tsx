import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
} from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { useCallback } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { useTranslation } from 'react-i18next';

import { LoginScreen, useAuth } from '../features/auth';
import { RunDetailScreen, WorkflowDetailScreen } from '../features/history';
import { HomeScreen } from '../features/home/HomeScreen';
import { ServerSettingsScreen, useServerConfig } from '../features/server';
import { ServicesScreen } from '../features/services';
import {
  fontFamily,
  fontSize,
  minTouchTarget,
  spacing,
  useTheme,
} from '../theme/theme';
import type { RootStackParamList } from './types';

const Stack = createNativeStackNavigator<RootStackParamList>();

function HeaderSettingsButton({
  label,
  color,
  onPress,
}: {
  label: string;
  color: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      testID="home-open-settings"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.headerButton,
        pressed && styles.headerButtonPressed,
      ]}
    >
      <Text style={[styles.headerButtonText, { color }]}>{label}</Text>
    </Pressable>
  );
}

export function RootNavigator() {
  const { t } = useTranslation();
  const { serverUrl, loaded: serverLoaded } = useServerConfig();
  const { token, loaded: authLoaded } = useAuth();
  const { colors, dark } = useTheme();

  const renderHomeHeaderRight = useCallback(
    (onPress: () => void) => (
      <HeaderSettingsButton
        label={t('settings.title')}
        color={colors.primary}
        onPress={onPress}
      />
    ),
    [colors.primary, t],
  );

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
      card: colors.surface,
      text: colors.text,
      border: colors.cardBorder,
    },
  };

  return (
    <NavigationContainer theme={navTheme}>
      <Stack.Navigator
        screenOptions={{
          headerTitleStyle: { fontFamily: fontFamily.semibold },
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
              options={({ navigation }) => ({
                title: t('home.title'),
                headerRight: () =>
                  renderHomeHeaderRight(() => navigation.navigate('Settings')),
              })}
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

const styles = StyleSheet.create({
  headerButton: {
    minHeight: minTouchTarget,
    minWidth: minTouchTarget,
    paddingHorizontal: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerButtonPressed: { opacity: 0.6 },
  headerButtonText: {
    fontSize: fontSize.small,
    fontFamily: fontFamily.semibold,
  },
});

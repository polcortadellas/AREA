import { useEffect, useRef, useState } from 'react';
import { AppState, type AppStateStatus } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

function isForegroundState(state: string | null | undefined): boolean {
  return state !== 'background' && state !== 'inactive';
}

/**
 * Keeps a screen's data fresh while it is visible:
 * - refreshes immediately when returning to the screen or foregrounding the app
 * - polls every `intervalMs` while the screen is focused and the app is active
 */
export function useAutoRefresh(onRefresh: () => void, intervalMs: number) {
  const isFocused = useIsFocused();
  const [isAppActive, setIsAppActive] = useState(() =>
    isForegroundState(AppState.currentState),
  );
  const refreshRef = useRef(onRefresh);

  useEffect(() => {
    refreshRef.current = onRefresh;
  }, [onRefresh]);

  useEffect(() => {
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        setIsAppActive(isForegroundState(nextState));
      },
    );
    return () => subscription.remove();
  }, []);

  const isVisible = isFocused && isAppActive;
  const wasVisible = useRef(isVisible);

  useEffect(() => {
    if (isVisible && !wasVisible.current) {
      refreshRef.current();
    }
    wasVisible.current = isVisible;
  }, [isVisible]);

  useEffect(() => {
    if (!isVisible || intervalMs <= 0) {
      return;
    }
    const timer = setInterval(() => {
      refreshRef.current();
    }, intervalMs);
    return () => clearInterval(timer);
  }, [isVisible, intervalMs]);
}

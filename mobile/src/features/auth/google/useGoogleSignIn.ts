import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Linking } from 'react-native';

import { apiFetch } from '../../../api/client';
import CustomTabs from '../../../specs/NativeCustomTabs';
import { useServerConfig } from '../../server';
import { useAuth } from '../AuthContext';
import {
  beginGoogleSignIn,
  completeGoogleSignIn,
  GOOGLE_MOBILE_PATH,
  googleErrorKey,
  GoogleSignInError,
  isGoogleRedirect,
  type GoogleErrorKey,
  type GoogleMobileConfig,
  type PendingGoogleSignIn,
} from './googleFlow';

// How long Google's redirect may take once the app is back; after that the tab was closed.
const CANCEL_GRACE_MS = 1500;

export function useGoogleSignIn() {
  const { serverUrl } = useServerConfig();
  const { storeSession } = useAuth();
  const pending = useRef<PendingGoogleSignIn | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<GoogleErrorKey | null>(null);

  const finish = useCallback(
    async (url: string) => {
      // Single use: a replayed callback finds no verifier.
      const flow = pending.current;
      pending.current = null;
      setBusy(true);
      try {
        if (!serverUrl) {
          throw new Error('Server URL is not configured');
        }
        await storeSession(await completeGoogleSignIn(url, flow, serverUrl));
      } catch (e) {
        setError(googleErrorKey(e));
      } finally {
        setBusy(false);
      }
    },
    [serverUrl, storeSession],
  );

  useEffect(() => {
    const subscription = Linking.addEventListener('url', ({ url }) => {
      if (isGoogleRedirect(url)) {
        finish(url);
      }
    });
    return () => subscription.remove();
  }, [finish]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const subscription = AppState.addEventListener('change', state => {
      const flow = pending.current;
      if (state !== 'active' || !flow) {
        return;
      }
      timer = setTimeout(() => {
        if (pending.current === flow) {
          pending.current = null;
          setBusy(false);
          setError('auth.google.cancelled');
        }
      }, CANCEL_GRACE_MS);
    });
    return () => {
      subscription.remove();
      clearTimeout(timer);
    };
  }, []);

  const signIn = useCallback(async () => {
    setError(null);
    setBusy(true);
    try {
      if (!serverUrl) {
        throw new Error('Server URL is not configured');
      }
      const config = await apiFetch<GoogleMobileConfig>(
        serverUrl,
        GOOGLE_MOBILE_PATH,
      );
      if (!config?.client_id || !config.nonce) {
        throw new GoogleSignInError('rejected');
      }
      const flow = beginGoogleSignIn(config);
      pending.current = flow.pending;
      await CustomTabs.open(flow.url);
    } catch (e) {
      pending.current = null;
      setBusy(false);
      setError(googleErrorKey(e));
    }
  }, [serverUrl]);

  return { signIn, busy, error };
}

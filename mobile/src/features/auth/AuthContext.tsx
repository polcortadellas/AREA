import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { Token } from '@area/shared';

import { clearToken, readToken, writeToken } from '../../storage/tokenStorage';
import { useServerConfig } from '../server';
import { loginRequest, TokenStorageError } from './authApi';

type AuthContextValue = {
  /** JWT access token stored in the Android Keystore, or null when signed out. */
  token: string | null;
  /** False while the saved token is being read from the Keystore on startup. */
  loaded: boolean;
  /** True when the user was signed out automatically because an API call returned 401. */
  sessionExpired: boolean;
  login: (email: string, password: string) => Promise<void>;
  /** Saves a session the server issued outside the password form, like `login` does. */
  storeSession: (session: Token) => Promise<void>;
  /** Deletes the token on the device (the server cannot revoke a stateless JWT). */
  logout: () => Promise<void>;
  /** Called by the API client on any 401: deletes the token and flags session expiry. */
  handleUnauthorized: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const { serverUrl, loaded: serverLoaded } = useServerConfig();
  const [token, setToken] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [sessionExpired, setSessionExpired] = useState(false);
  const prevServerUrl = useRef<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    readToken().then(saved => {
      if (cancelled) {
        return;
      }
      setToken(saved);
      setLoaded(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // If the user switches to a different server, drop the old server's token
  // so it is never sent in an Authorization header to another host.
  useEffect(() => {
    if (!serverLoaded) {
      return;
    }
    const previous = prevServerUrl.current;
    prevServerUrl.current = serverUrl;
    if (previous !== null && serverUrl !== previous) {
      clearToken().then(() => {
        setToken(null);
        setSessionExpired(false);
      });
    }
  }, [serverUrl, serverLoaded]);

  const storeSession = useCallback(async (session: Token) => {
    if (!session?.access_token) {
      throw new Error('Missing access token in sign-in response');
    }
    const saved = await writeToken(session.access_token);
    if (!saved) {
      throw new TokenStorageError();
    }
    setSessionExpired(false);
    setToken(session.access_token);
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      if (!serverUrl) {
        throw new Error('Server URL is not configured');
      }
      await storeSession(await loginRequest(serverUrl, email, password));
    },
    [serverUrl, storeSession],
  );

  const logout = useCallback(async () => {
    await clearToken();
    setSessionExpired(false);
    setToken(null);
  }, []);

  const handleUnauthorized = useCallback(async () => {
    await clearToken();
    setSessionExpired(true);
    setToken(null);
  }, []);

  const value = useMemo(
    () => ({
      token,
      loaded,
      sessionExpired,
      login,
      storeSession,
      logout,
      handleUnauthorized,
    }),
    [
      token,
      loaded,
      sessionExpired,
      login,
      storeSession,
      logout,
      handleUnauthorized,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside <AuthProvider>');
  }
  return ctx;
}

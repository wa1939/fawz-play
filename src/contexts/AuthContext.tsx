import React, { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Provider, Session, User } from '@supabase/supabase-js';
import type { SsoEntry } from '@/lib/sso';
import { supabase } from '@/integrations/supabase/client';
import type { Tables } from '@/integrations/supabase/types';

export interface AuthEntryHandle {
  complete: (session: Session) => boolean;
  cancel: () => void;
}

interface AuthContextType {
  session: Session | null;
  user: User | null;
  profile: Tables<'profiles'> | null;
  isAdmin: boolean;
  loading: boolean;
  profileLoading: boolean;
  profileError: Error | null;
  roleLoading: boolean;
  beginAuthEntry: () => AuthEntryHandle;
  signIn: (email: string, password: string) => Promise<{ error: Error | null }>;
  /** Starts OAuth / OIDC / SAML sign-in. The browser is redirected by Supabase; an error is returned instead of throwing. */
  signInWithProvider: (entry: SsoEntry, samlEmail?: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  refreshProfile: () => Promise<void>;
}

export const AuthContext = createContext<AuthContextType | undefined>(undefined);
const AUTH_ENTRY_INTENT_TTL_MS = 15_000;

const isSameAcceptedSession = (left: Session | null, right: Session | null) =>
  Boolean(
    left
    && right
    && left.user.id === right.user.id
    && left.access_token === right.access_token,
  );

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Tables<'profiles'> | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<Error | null>(null);
  const [roleLoading, setRoleLoading] = useState(true);
  const lastSessionRef = useRef<Session | null>(null);
  const sessionGenerationRef = useRef(0);
  const intentionalSignOutRef = useRef(false);
  const authEntryGenerationRef = useRef(0);
  const pendingAuthEntryGenerationRef = useRef<number | null>(null);
  const authEntryExpiryRef = useRef<number | null>(null);

  const clearPendingAuthEntry = (generation?: number) => {
    if (
      generation !== undefined
      && pendingAuthEntryGenerationRef.current !== generation
    ) return;
    pendingAuthEntryGenerationRef.current = null;
    if (authEntryExpiryRef.current !== null) {
      window.clearTimeout(authEntryExpiryRef.current);
      authEntryExpiryRef.current = null;
    }
  };

  const fetchProfile = async (_userId: string, generation = sessionGenerationRef.current) => {
    setProfileLoading(true);
    setProfileError(null);
    // Use a SECURITY DEFINER RPC so the owner can read their own sensitive columns
    // (email, phone, registration_group) which are not granted to authenticated at the column level.
    const { data, error } = await supabase.rpc('get_my_profile');
    if (generation !== sessionGenerationRef.current || intentionalSignOutRef.current) return;
    if (error) {
      setProfile(null);
      setProfileLoading(false);
      const safeError = new Error('PROFILE_LOAD_FAILED');
      setProfileError(safeError);
      throw safeError;
    }
    setProfile(Array.isArray(data) ? (data[0] ?? null) : (data ?? null));
    setProfileLoading(false);
  };

  const checkAdmin = async (userId: string, generation = sessionGenerationRef.current) => {
    const { data, error } = await supabase.rpc('has_role', { _user_id: userId, _role: 'admin' });
    if (generation !== sessionGenerationRef.current || intentionalSignOutRef.current) return;
    if (error) throw new Error('ROLE_LOAD_FAILED');
    setIsAdmin(!!data);
  };

  const refreshProfile = async () => {
    if (user) {
      const generation = sessionGenerationRef.current;
      await fetchProfile(user.id, generation);
      setRoleLoading(true);
      try {
        await checkAdmin(user.id, generation);
      } finally {
        if (generation === sessionGenerationRef.current) setRoleLoading(false);
      }
    }
  };

  const clearAuthState = () => {
    sessionGenerationRef.current += 1;
    lastSessionRef.current = null;
    setSession(null);
    setUser(null);
    setProfile(null);
    setProfileLoading(false);
    setProfileError(null);
    setIsAdmin(false);
    setLoading(false);
    setRoleLoading(false);
  };

  const applySession = (nextSession: Session | null) => {
    if (intentionalSignOutRef.current && nextSession) return;
    if (!nextSession) {
      clearAuthState();
      return;
    }

    const generation = sessionGenerationRef.current + 1;
    sessionGenerationRef.current = generation;
    lastSessionRef.current = nextSession;
    setSession(nextSession);
    setUser(nextSession.user);
    setLoading(false);
    setProfile(null);
    setProfileError(null);
    setProfileLoading(true);

    if (nextSession.user) {
      const uid = nextSession.user.id;
      setRoleLoading(true);
      void fetchProfile(uid, generation).catch(() => undefined);
      void checkAdmin(uid, generation)
        .catch(() => {
          if (generation === sessionGenerationRef.current) setIsAdmin(false);
        })
        .finally(() => {
          if (generation === sessionGenerationRef.current) setRoleLoading(false);
        });
    }
  };

  const beginAuthEntry = (): AuthEntryHandle => {
    clearPendingAuthEntry();
    const generation = authEntryGenerationRef.current + 1;
    authEntryGenerationRef.current = generation;
    pendingAuthEntryGenerationRef.current = generation;
    authEntryExpiryRef.current = window.setTimeout(
      () => clearPendingAuthEntry(generation),
      AUTH_ENTRY_INTENT_TTL_MS,
    );

    const cancel = () => clearPendingAuthEntry(generation);
    const complete = (nextSession: Session) => {
      if (
        !nextSession
        || pendingAuthEntryGenerationRef.current !== generation
      ) return false;

      clearPendingAuthEntry(generation);
      intentionalSignOutRef.current = false;
      applySession(nextSession);
      return true;
    };

    return { complete, cancel };
  };

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT') {
        intentionalSignOutRef.current = true;
        clearPendingAuthEntry();
        clearAuthState();
        return;
      }

      if (intentionalSignOutRef.current) return;
      if (session && pendingAuthEntryGenerationRef.current !== null) return;
      if (
        event === 'SIGNED_IN'
        || event === 'PASSWORD_RECOVERY'
      ) {
        // Every new entry path must commit the exact Session returned by its
        // provider operation through AuthEntryHandle.complete(). Auth events
        // can arrive late and are not correlated to the operation that caused
        // them, so they may only re-emit the already accepted session.
        if (!isSameAcceptedSession(session, lastSessionRef.current)) return;
      }

      applySession(session);
    });

    // Race getSession against a short timeout so a stuck auth lock never blocks the UI forever.
    const timeout = new Promise<{ data: { session: Session | null } }>((resolve) =>
      window.setTimeout(() => resolve({ data: { session: null } }), 4000),
    );
    const startupGeneration = sessionGenerationRef.current;
    Promise.race([supabase.auth.getSession(), timeout]).then(({ data: { session } }) => {
      if (
        startupGeneration === sessionGenerationRef.current
        && !intentionalSignOutRef.current
      ) {
        applySession(session);
      }
    });

    return () => {
      clearPendingAuthEntry();
      subscription.unsubscribe();
    };
  }, []);

  const signIn = async (email: string, password: string) => {
    const authEntry = beginAuthEntry();
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) {
        authEntry.cancel();
        return { error: error as Error };
      }
      if (!data.session) {
        authEntry.cancel();
        return { error: new Error('AUTH_SESSION_MISSING') };
      }
      if (!authEntry.complete(data.session)) {
        return { error: new Error('AUTH_ENTRY_EXPIRED') };
      }
      return { error: null };
    } catch (error) {
      authEntry.cancel();
      throw error;
    }
  };

  const signInWithProvider = async (entry: SsoEntry, samlEmail?: string) => {
    const redirectTo = `${window.location.origin}/auth/callback`;
    const scopes = entry.scopes || undefined;
    const queryParams = entry.queryParams;
    try {
      if (entry.kind === 'saml') {
        const domain = String(samlEmail ?? '').split('@')[1]?.trim().toLowerCase();
        if (!domain) return { error: new Error('SSO_DOMAIN_REQUIRED') };
        const { error } = await supabase.auth.signInWithSSO({ domain, options: { redirectTo } });
        return { error: error ? (error as Error) : null };
      }
      if (entry.kind === 'saml-id') {
        const { error } = await supabase.auth.signInWithSSO({ providerId: entry.id, options: { redirectTo } });
        return { error: error ? (error as Error) : null };
      }
      const { error } = await supabase.auth.signInWithOAuth({
        provider: entry.id as Provider,
        options: { redirectTo, scopes, queryParams },
      });
      return { error: error ? (error as Error) : null };
    } catch (error) {
      return { error: error instanceof Error ? error : new Error('SSO_REDIRECT_FAILED') };
    }
  };

  const signOut = async () => {
    clearPendingAuthEntry();
    intentionalSignOutRef.current = true;
    clearAuthState();
    await supabase.auth.signOut();
  };

  return (
    <AuthContext.Provider value={{
      session,
      user,
      profile,
      isAdmin,
      loading,
      profileLoading,
      profileError,
      roleLoading,
      beginAuthEntry,
      signIn,
      signInWithProvider,
      signOut,
      refreshProfile,
    }}>
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used within AuthProvider');
  return context;
};

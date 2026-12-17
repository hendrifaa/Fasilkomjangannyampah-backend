import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import type { AuthError, User } from '@supabase/supabase-js';
import { getSupabase, isBackendEnabled } from './client';
import { bindAuth } from './gameSync';
import type { AuthCallResult, Profile, ProfileUpdate } from './types';

const BACKEND_DISABLED = 'Backend belum dikonfigurasi.';

export interface AuthContextValue {
  user: { id: string; email?: string } | null;
  profile: Profile | null;
  loading: boolean;
  enabled: boolean;
  signIn(email: string, password: string): Promise<AuthCallResult>;
  signUp(input: {
    email: string;
    password: string;
    username: string;
    displayName: string;
  }): Promise<AuthCallResult>;
  signOut(): Promise<void>;
  refreshProfile(): Promise<void>;
  updateProfile(patch: ProfileUpdate): Promise<AuthCallResult>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function toAuthUser(user: User | null): AuthContextValue['user'] {
  if (!user) return null;
  return { id: user.id, email: user.email ?? undefined };
}

async function fetchProfile(userId: string): Promise<Profile | null> {
  const supabase = getSupabase();
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) {
    console.warn('[backend] load profile', error);
    return null;
  }
  return (data as Profile | null) ?? null;
}

function mapSignInError(error: AuthError): string {
  const message = error.message ?? '';
  const lower = message.toLowerCase();
  if (lower.includes('invalid login credentials') || lower.includes('invalid credentials')) {
    return 'Email atau password salah.';
  }
  if (
    lower.includes('email not confirmed') ||
    lower.includes('email_not_confirmed') ||
    lower.includes('not confirmed')
  ) {
    return 'Email belum dikonfirmasi. Cek inbox kamu.';
  }
  return message;
}

function mapSignUpError(error: AuthError): string {
  const message = error.message ?? '';
  const lower = message.toLowerCase();
  const looksUnique =
    error.code === '23505' ||
    lower.includes('duplicate key') ||
    lower.includes('unique constraint') ||
    lower.includes('username') ||
    lower.includes('sudah dipakai');
  if (looksUnique) return 'Username sudah dipakai.';
  return message;
}

function mapProfileError(error: { code?: string; message: string }): string {
  const lower = (error.message ?? '').toLowerCase();
  if (
    error.code === '23505' ||
    lower.includes('duplicate key') ||
    lower.includes('unique constraint')
  ) {
    return 'Username sudah dipakai.';
  }
  return error.message;
}

function validateSignUp(input: {
  email: string;
  password: string;
  username: string;
  displayName: string;
}): { error: string | null; username: string } {
  const username = input.username.trim().toLowerCase();
  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return {
      error: 'Username: 3-20 karakter, huruf kecil/angka/garis bawah.',
      username,
    };
  }
  if (input.password.length < 6) {
    return { error: 'Password minimal 6 karakter.', username };
  }
  const displayName = input.displayName.trim();
  if (displayName.length < 1 || displayName.length > 50) {
    return { error: 'Nama tampilan maks 50 karakter.', username };
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email.trim())) {
    return { error: 'Format email tidak valid.', username };
  }
  return { error: null, username };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthContextValue['user']>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState<boolean>(isBackendEnabled);

  useEffect(() => {
    const supabase = getSupabase();
    if (!supabase) {
      setLoading(false);
      return;
    }

    let cancelled = false;

    void (async () => {
      try {
        const { data, error } = await supabase.auth.getSession();
        if (error) console.warn('[backend] getSession', error);
        if (cancelled) return;
        const nextUser = toAuthUser(data.session?.user ?? null);
        setUser(nextUser);
        bindAuth(nextUser);
        if (nextUser) {
          const loaded = await fetchProfile(nextUser.id);
          if (!cancelled) setProfile(loaded);
        }
      } catch (err) {
        console.warn('[backend] getSession', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    const { data: subscription } = supabase.auth.onAuthStateChange((event, session) => {
      if (
        event !== 'SIGNED_IN' &&
        event !== 'SIGNED_OUT' &&
        event !== 'TOKEN_REFRESHED' &&
        event !== 'INITIAL_SESSION'
      ) {
        return;
      }
      const nextUser = toAuthUser(session?.user ?? null);
      setUser(nextUser);
      bindAuth(nextUser);

      if (!nextUser) {
        setProfile(null);
        return;
      }
      // Defer the profile query out of the auth callback to avoid lock contention.
      setTimeout(() => {
        void fetchProfile(nextUser.id).then((loaded) => {
          if (!cancelled) setProfile(loaded);
        });
      }, 0);
    });

    return () => {
      cancelled = true;
      subscription.subscription.unsubscribe();
    };
  }, []);

  const refreshProfile = useCallback(async (): Promise<void> => {
    if (!user) {
      setProfile(null);
      return;
    }
    try {
      const loaded = await fetchProfile(user.id);
      setProfile(loaded);
    } catch (err) {
      console.warn('[backend] refresh profile', err);
    }
  }, [user]);

  const signIn = useCallback(
    async (email: string, password: string): Promise<AuthCallResult> => {
      if (!isBackendEnabled) return { error: BACKEND_DISABLED };
      const supabase = getSupabase();
      if (!supabase) return { error: BACKEND_DISABLED };
      try {
        const { error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });
        if (error) return { error: mapSignInError(error) };
        return { error: null };
      } catch (err) {
        console.warn('[backend] signIn', err);
        return { error: 'Gagal masuk. Coba lagi.' };
      }
    },
    [],
  );

  const signUp = useCallback(
    async (input: {
      email: string;
      password: string;
      username: string;
      displayName: string;
    }): Promise<AuthCallResult> => {
      if (!isBackendEnabled) return { error: BACKEND_DISABLED };
      const supabase = getSupabase();
      if (!supabase) return { error: BACKEND_DISABLED };

      const validation = validateSignUp(input);
      if (validation.error) return { error: validation.error };

      try {
        const { data, error } = await supabase.auth.signUp({
          email: input.email.trim(),
          password: input.password,
          options: {
            data: {
              username: validation.username,
              display_name: input.displayName.trim(),
            },
          },
        });
        if (error) return { error: mapSignUpError(error) };
        if (!data.session && data.user) {
          return { error: null, needsConfirmation: true };
        }
        return { error: null };
      } catch (err) {
        console.warn('[backend] signUp', err);
        return { error: 'Pendaftaran gagal. Coba lagi.' };
      }
    },
    [],
  );

  const signOut = useCallback(async (): Promise<void> => {
    setProfile(null);
    setUser(null);
    const supabase = getSupabase();
    if (!supabase) return;
    try {
      const { error } = await supabase.auth.signOut();
      if (error) console.warn('[backend] signOut', error);
    } catch (err) {
      console.warn('[backend] signOut', err);
    }
  }, []);

  const updateProfile = useCallback(
    async (patch: ProfileUpdate): Promise<AuthCallResult> => {
      if (!isBackendEnabled) return { error: BACKEND_DISABLED };
      const supabase = getSupabase();
      if (!supabase || !user) return { error: 'Kamu belum masuk.' };
      try {
        const { error } = await supabase
          .from('profiles')
          .update(patch)
          .eq('id', user.id);
        if (error) {
          console.warn('[backend] update profile', error);
          return { error: mapProfileError(error) };
        }
        await refreshProfile();
        return { error: null };
      } catch (err) {
        console.warn('[backend] update profile', err);
        return { error: 'Profil gagal disimpan.' };
      }
    },
    [user, refreshProfile],
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      profile,
      loading,
      enabled: isBackendEnabled,
      signIn,
      signUp,
      signOut,
      refreshProfile,
      updateProfile,
    }),
    [user, profile, loading, signIn, signUp, signOut, refreshProfile, updateProfile],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  }
  return value;
}

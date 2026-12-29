import { createClient, SupabaseClient, User, Session } from '@supabase/supabase-js';
import { type UserProfile } from '../types/queue';

export const getSupabaseUrl = (): string => {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_URL
      : undefined;
  const url = envUrl || 'https://zondbeazeoxrrsglefpz.supabase.co';
  return typeof url === 'string' ? url.trim() : 'https://zondbeazeoxrrsglefpz.supabase.co';
};

export const getSupabaseAnonKey = (): string => {
  const envKey =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_SUPABASE_ANON_KEY
      : undefined;
  const key = envKey || 'sb_publishable_PhT5QT7rBEm3eBs47Jn8Qg_VGqgFMdl';
  return typeof key === 'string' ? key.trim() : '';
};

export const isSupabaseConfigured = (): boolean => {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  return Boolean(url && url.length > 0 && key && key.length > 0);
};

// Safe debug logging (NO full keys printed)
if (typeof window !== 'undefined') {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  console.log('[Supabase Config Debug]', {
    url,
    hasKey: Boolean(key),
    keyPrefix: key ? key.slice(0, 15) + '...' : 'MISSING',
  });
}

export const supabase: SupabaseClient | null = isSupabaseConfigured()
  ? createClient(getSupabaseUrl(), getSupabaseAnonKey(), {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
      },
    })
  : null;

/**
 * Performs lightweight diagnostic check against Supabase Auth
 */
export async function testSupabaseConnection(): Promise<{
  urlAvailable: boolean;
  keyAvailable: boolean;
  keyPrefix: string;
  clientCreated: boolean;
  pingSuccess: boolean;
  pingMessage: string;
}> {
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  const urlAvailable = Boolean(url && url.length > 0);
  const keyAvailable = Boolean(key && key.length > 0);
  const keyPrefix = key ? key.slice(0, 15) + '...' : 'MISSING';
  const clientCreated = Boolean(supabase);

  if (!supabase || !urlAvailable || !keyAvailable) {
    return {
      urlAvailable,
      keyAvailable,
      keyPrefix,
      clientCreated,
      pingSuccess: false,
      pingMessage: 'Supabase client belum terinisialisasi (URL atau Key kosong).',
    };
  }

  try {
    const { error } = await supabase.auth.getSession();
    if (error) {
      return {
        urlAvailable,
        keyAvailable,
        keyPrefix,
        clientCreated,
        pingSuccess: false,
        pingMessage: error.message,
      };
    }
    return {
      urlAvailable,
      keyAvailable,
      keyPrefix,
      clientCreated,
      pingSuccess: true,
      pingMessage: 'Koneksi ke Supabase Auth API berhasil!',
    };
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : 'Gagal menghubungi server Supabase.';
    return {
      urlAvailable,
      keyAvailable,
      keyPrefix,
      clientCreated,
      pingSuccess: false,
      pingMessage: msg,
    };
  }
}

/**
 * Validates email address format
 */
export function isValidEmail(email: string): boolean {
  const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return re.test(email.trim());
}

export interface SupabaseAuthResult {
  user?: UserProfile | null;
  authUser?: User | null;
  session?: Session | null;
  sessionToken?: string;
  needEmailVerification?: boolean;
  error?: string;
  rawError?: string;
}

/**
 * Registers a new streamer account with Email & Password in Supabase Auth
 */
export async function signUpWithEmail(
  email: string,
  password: string,
  fullName: string
): Promise<SupabaseAuthResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      error:
        'Supabase belum terkonfigurasi. Harap tentukan VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.',
    };
  }

  const cleanEmail = email.trim();
  const cleanName = fullName.trim();

  if (!cleanName) {
    return { error: 'Nama streamer/lengkap wajib diisi.' };
  }
  if (!isValidEmail(cleanEmail)) {
    return { error: 'Format alamat email tidak valid.' };
  }
  if (!password || password.length < 6) {
    return { error: 'Password minimal harus 6 karakter.' };
  }

  try {
    const { data, error } = await supabase.auth.signUp({
      email: cleanEmail,
      password,
      options: {
        data: {
          full_name: cleanName,
          name: cleanName,
        },
        emailRedirectTo: typeof window !== 'undefined' ? window.location.origin : undefined,
      },
    });

    if (error) {
      return { error: translateAuthError(error.message), rawError: error.message };
    }

    const authUser = data.user;
    const session = data.session;

    if (authUser && Array.isArray(authUser.identities) && authUser.identities.length === 0) {
      return {
        error: 'Email ini sudah terdaftar di Supabase Auth. Silakan masuk menggunakan menu Login.',
      };
    }

    const needVerification = Boolean(authUser && !session);
    let sessionToken: string | undefined = undefined;

    if (session) {
      sessionToken = session.access_token;
    }

    return {
      authUser,
      session,
      sessionToken,
      needEmailVerification: needVerification,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
    return { error: errorMsg };
  }
}

/**
 * Logs in an existing streamer with Email & Password
 */
export async function signInWithEmail(
  email: string,
  password: string
): Promise<SupabaseAuthResult> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      error: 'Supabase belum terkonfigurasi.',
    };
  }

  const cleanEmail = email.trim();

  if (!isValidEmail(cleanEmail)) {
    return { error: 'Format alamat email tidak valid.' };
  }
  if (!password) {
    return { error: 'Password wajib diisi.' };
  }

  try {
    const { data, error } = await supabase.auth.signInWithPassword({
      email: cleanEmail,
      password,
    });

    if (error) {
      return {
        error: translateAuthError(error.message),
        rawError: error.message,
      };
    }

    if (!data.user || !data.session) {
      return {
        error: 'Sesi login tidak ditemukan.',
      };
    }

    const sessionToken = data.session.access_token;

    return {
      authUser: data.user,
      session: data.session,
      sessionToken,
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
    return { error: errorMsg };
  }
}

/**
 * Sends a password reset link to user's email
 */
export async function sendPasswordResetEmail(
  email: string
): Promise<{ success: boolean; message?: string; error?: string }> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      success: false,
      error: 'Supabase belum terkonfigurasi.',
    };
  }

  const cleanEmail = email.trim();
  if (!isValidEmail(cleanEmail)) {
    return { success: false, error: 'Format alamat email tidak valid.' };
  }

  const redirectUrl =
    typeof window !== 'undefined'
      ? `${window.location.origin}/reset-password`
      : '/reset-password';

  try {
    const { error } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
      redirectTo: redirectUrl,
    });

    if (error) {
      return { success: false, error: translateAuthError(error.message) };
    }

    return {
      success: true,
      message: 'Link reset password telah dikirim ke email Anda!',
    };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
    return { success: false, error: translateAuthError(errorMsg) };
  }
}

/**
 * Updates user password
 */
export async function updateUserPassword(
  newPassword: string
): Promise<{ success: boolean; error?: string }> {
  if (!isSupabaseConfigured() || !supabase) {
    return {
      success: false,
      error: 'Supabase belum terkonfigurasi.',
    };
  }

  if (!newPassword || newPassword.length < 6) {
    return { success: false, error: 'Password baru minimal harus 6 karakter.' };
  }

  try {
    const { error } = await supabase.auth.updateUser({
      password: newPassword,
    });

    if (error) {
      return { success: false, error: translateAuthError(error.message) };
    }

    return { success: true };
  } catch (err: unknown) {
    const errorMsg = err instanceof Error ? err.message : 'Terjadi kesalahan jaringan.';
    return { success: false, error: translateAuthError(errorMsg) };
  }
}

/**
 * Real Supabase sign out
 */
export async function signOut(): Promise<void> {
  if (supabase) {
    try {
      await supabase.auth.signOut();
    } catch (e) {
      console.error('Supabase signOut error:', e);
    }
  }
  localStorage.removeItem('streamer_session_token');
  localStorage.removeItem('streamer_user_data');
  localStorage.removeItem('streamer_admin_pin');
}

/**
 * Helper to translate raw Supabase Auth errors into Indonesian
 */
function translateAuthError(msg: string): string {
  const lower = msg.toLowerCase();
  if (lower.includes('invalid api key') || lower.includes('api key')) {
    return 'Kunci API Supabase tidak valid.';
  }
  if (lower.includes('disabled') || lower.includes('signup is disabled')) {
    return 'Email Auth Provider di Supabase Console masih NON-AKTIF (DISABLED).';
  }
  if (lower.includes('invalid login credentials') || lower.includes('invalid_grant')) {
    return 'Email atau password yang Anda masukkan salah.';
  }
  if (lower.includes('user already registered') || lower.includes('already exists')) {
    return 'Email ini sudah terdaftar di Supabase Auth.';
  }
  if (lower.includes('email not confirmed')) {
    return 'Email Anda belum dikonfirmasi.';
  }
  if (lower.includes('rate limit')) {
    return 'Terlalu banyak permintaan pengiriman email. Harap tunggu beberapa menit.';
  }
  if (lower.includes('password should be at least')) {
    return 'Password minimal harus 6 karakter.';
  }
  return msg;
}

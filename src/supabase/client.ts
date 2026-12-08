import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;

/** Null when Supabase isn't configured (demo or browser-only mode). */
export const supabase: SupabaseClient | null = url && key ? createClient(url, key) : null;

const TASKS_SCOPE = 'https://www.googleapis.com/auth/tasks';

/** Google sign-in through Supabase, asking for offline access so the server can keep a refresh token. */
export function signInWithGoogle() {
  return supabase!.auth.signInWithOAuth({
    provider: 'google',
    options: {
      scopes: TASKS_SCOPE,
      // Come back to the same page (the connector consent page keeps its request id).
      redirectTo: window.location.href,
      queryParams: { access_type: 'offline', prompt: 'consent' },
    },
  });
}

/**
 * Google hands over its refresh token only right after sign-in. Pass it to the
 * server function, which stores it where browsers can't read it.
 */
export async function saveGoogleToken(refreshToken: string) {
  const { error } = await supabase!.functions.invoke('tasks', { body: { op: 'save_token', refreshToken } });
  if (error) throw error;
}

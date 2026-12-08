/**
 * Google sign-in with Google Identity Services (browser token flow).
 * Milestone 1 only reads tasks, so a short-lived browser token is enough.
 * Milestone 2 moves tokens to a server function, as the build spec says.
 */
const SCOPE = 'https://www.googleapis.com/auth/tasks.readonly';
export const CLIENT_ID = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;

interface TokenResponse { access_token?: string; expires_in?: number; error?: string }
interface TokenClient { requestAccessToken(opts?: { prompt?: string }): void }
declare global {
  interface Window {
    google?: { accounts: { oauth2: {
      initTokenClient(cfg: { client_id: string; scope: string; callback: (r: TokenResponse) => void }): TokenClient;
      revoke(token: string, done: () => void): void;
    } } };
  }
}

let scriptPromise: Promise<void> | null = null;
function loadScript(): Promise<void> {
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true;
    s.onload = () => resolve();
    s.onerror = () => reject(new Error('Could not load Google sign-in'));
    document.head.appendChild(s);
  });
  return scriptPromise;
}

export async function signIn(): Promise<string> {
  if (!CLIENT_ID) throw new Error('No Google Client ID set');
  await loadScript();
  return new Promise((resolve, reject) => {
    const client = window.google!.accounts.oauth2.initTokenClient({
      client_id: CLIENT_ID,
      scope: SCOPE,
      callback: (r) => (r.access_token ? resolve(r.access_token) : reject(new Error(r.error ?? 'Sign-in cancelled'))),
    });
    client.requestAccessToken();
  });
}

export function signOut(token: string) {
  window.google?.accounts.oauth2.revoke(token, () => {});
}

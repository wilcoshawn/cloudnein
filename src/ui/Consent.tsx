import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { saveGoogleToken, signInWithGoogle, supabase } from '../supabase/client';

/**
 * OAuth consent for connectors (Claude, ChatGPT, other MCP clients). Supabase
 * Auth sends the browser here with ?authorization_id=…; the user signs in if
 * needed, sees which app is asking, and allows or denies it.
 */
interface Details { client: { name: string; uri?: string; logo_uri?: string }; scope: string; redirect_uri: string }

export function Consent() {
  const id = new URLSearchParams(window.location.search).get('authorization_id');
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [details, setDetails] = useState<Details | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = supabase.auth.onAuthStateChange((_e, s) => {
      setTimeout(async () => {
        if (s?.provider_refresh_token) await saveGoogleToken(s.provider_refresh_token).catch(() => {});
        setSession(s);
      }, 0);
    });
    return () => data.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    if (!session || !id || !supabase) return;
    supabase.auth.oauth.getAuthorizationDetails(id).then(({ data, error: e }) => {
      if (e || !data) { setError("This connection request has expired. Start connecting again from Claude or ChatGPT."); return; }
      if ('redirect_url' in data && !('authorization_id' in data)) { window.location.href = data.redirect_url; return; }
      setDetails(data as unknown as Details);
    });
  }, [session, id]);

  const decide = async (allow: boolean) => {
    if (!id || !supabase) return;
    setBusy(true);
    const { data, error: e } = allow ? await supabase.auth.oauth.approveAuthorization(id) : await supabase.auth.oauth.denyAuthorization(id);
    if (e || !data) { setBusy(false); setError("Couldn't finish connecting. Please try again."); return; }
    window.location.href = data.redirect_url;
  };

  let body;
  if (!supabase) body = <p>Connectors need CloudNein's cloud setup.</p>;
  else if (!id) body = <p>This page is opened by Claude or ChatGPT when you connect CloudNein.</p>;
  else if (error) body = <p className="consent-error">{error}</p>;
  else if (session === undefined) body = <p className="consent-muted">Loading…</p>;
  else if (!session) body = (
    <>
      <p>Sign in to CloudNein to connect it.</p>
      <button className="consent-primary" onClick={() => signInWithGoogle()}>Sign in with Google</button>
    </>
  );
  else if (!details) body = <p className="consent-muted">Loading…</p>;
  else body = (
    <>
      <p><strong>{details.client.name || 'An app'}</strong> wants to use your CloudNein tasks.</p>
      <ul className="consent-list">
        <li>See your tasks, Today and This Week</li>
        <li>Add, edit, complete and delete tasks (locked tasks stay protected)</li>
      </ul>
      <p className="consent-muted">Signed in as {session.user.email}. You can disconnect it at any time from the app you're connecting.</p>
      <div className="consent-actions">
        <button className="consent-secondary" disabled={busy} onClick={() => decide(false)}>Deny</button>
        <button className="consent-primary" disabled={busy} onClick={() => decide(true)}>Allow</button>
      </div>
    </>
  );

  return (
    <main className="consent">
      <div className="consent-card">
        <h1>CloudNein</h1>
        {body}
      </div>
    </main>
  );
}

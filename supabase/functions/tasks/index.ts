// CloudNein "tasks" server function: the only place that holds Google tokens.
// The browser sends its Supabase session; this function finds that user's
// Google refresh token, gets a short-lived access token, and calls Google Tasks.
//
// Secrets (supabase secrets set ...): GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET.
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase.
import { createClient } from 'npm:@supabase/supabase-js@2';

const TASKS = 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

class NeedsReconnect extends Error {}
class ServerSetupError extends Error {}

async function accessTokenFor(userId: string): Promise<string> {
  const { data: row } = await admin.from('google_tokens').select('*').eq('user_id', userId).maybeSingle();
  if (!row) throw new NeedsReconnect();
  if (row.access_token && row.access_expires_at && new Date(row.access_expires_at).getTime() > Date.now() + 60_000) {
    return row.access_token;
  }
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!,
      client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: row.refresh_token,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    const reason = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `status ${res.status}`;
    console.error('Google token refresh failed:', reason);
    // Revoked or expired access: the user has to connect Google again.
    if (reason === 'invalid_grant') throw new NeedsReconnect();
    // invalid_client / unauthorized_client: GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET is wrong.
    // Signing in again would not help, so report it instead of looping.
    throw new ServerSetupError(`Google refused the server's credentials (${reason})`);
  }
  const t = (await res.json()) as { access_token: string; expires_in: number };
  await admin.from('google_tokens').update({
    access_token: t.access_token,
    access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('user_id', userId);
  return t.access_token;
}

async function google(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  });
  if (res.status === 401) throw new NeedsReconnect();
  if (!res.ok) throw new Error(`Google Tasks error ${res.status}`);
  return res.status === 204 ? null : res.json();
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  try {
    const userClient = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return json({ error: 'not_signed_in' }, 401);

    const body = await req.json();
    const enc = encodeURIComponent;

    switch (body.op) {
      case 'save_token': {
        if (typeof body.refreshToken !== 'string' || !body.refreshToken) return json({ error: 'missing_token' }, 400);
        await admin.from('google_tokens').upsert({
          user_id: user.id, refresh_token: body.refreshToken, access_token: null, access_expires_at: null,
          updated_at: new Date().toISOString(),
        });
        return json({ ok: true });
      }
      case 'list': {
        const token = await accessTokenFor(user.id);
        const items: unknown[] = [];
        let pageToken: string | undefined;
        do {
          const q = new URLSearchParams({ showCompleted: 'true', showHidden: 'true', maxResults: '100' });
          if (pageToken) q.set('pageToken', pageToken);
          const page = await google(token, `${TASKS}?${q}`);
          items.push(...(page.items ?? []));
          pageToken = page.nextPageToken;
        } while (pageToken);
        return json({ items });
      }
      case 'insert': {
        const token = await accessTokenFor(user.id);
        const q = new URLSearchParams();
        if (body.parent) q.set('parent', body.parent);
        if (body.previous) q.set('previous', body.previous);
        return json(await google(token, `${TASKS}?${q}`, { method: 'POST', body: JSON.stringify(body.due ? { title: body.title, due: body.due } : { title: body.title }) }));
      }
      case 'patch': {
        const token = await accessTokenFor(user.id);
        const allowed = ['title', 'status', 'notes', 'due'] as const;
        const patch: Record<string, unknown> = {};
        for (const k of allowed) if (k in body.patch) patch[k] = body.patch[k];
        if (patch.status === 'needsAction') patch.completed = null;
        return json(await google(token, `${TASKS}/${enc(body.id)}`, { method: 'PATCH', body: JSON.stringify(patch) }));
      }
      case 'remove': {
        const token = await accessTokenFor(user.id);
        await google(token, `${TASKS}/${enc(body.id)}`, { method: 'DELETE' });
        return json({ ok: true });
      }
      case 'move': {
        const token = await accessTokenFor(user.id);
        const q = new URLSearchParams();
        if (body.parent) q.set('parent', body.parent);
        if (body.previous) q.set('previous', body.previous);
        await google(token, `${TASKS}/${enc(body.id)}/move?${q}`, { method: 'POST' });
        return json({ ok: true });
      }
      default:
        return json({ error: 'unknown_op' }, 400);
    }
  } catch (e) {
    if (e instanceof NeedsReconnect) return json({ error: 'reconnect_google' }, 409);
    if (e instanceof ServerSetupError) return json({ error: 'server_setup', message: e.message }, 503);
    console.error(e);
    return json({ error: e instanceof Error ? e.message : 'server_error' }, 500);
  }
});

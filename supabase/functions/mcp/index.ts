// CloudNein MCP server: lets Claude, ChatGPT and other MCP clients read and
// write the signed-in user's tasks. Clients connect with OAuth 2.1 through
// Supabase Auth's OAuth server; each request carries a Supabase access token.
//
// Deploy with JWT verification off (it checks tokens itself, so it can answer
// 401 with the discovery header MCP clients need):
//   supabase functions deploy mcp --no-verify-jwt
import { createClient } from 'npm:@supabase/supabase-js@2';

const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
const RESOURCE = `${SUPABASE_URL}/functions/v1/mcp`;
const METADATA = `${RESOURCE}/.well-known/oauth-protected-resource`;
const TASKS = 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks';
const admin = createClient(SUPABASE_URL, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, mcp-protocol-version, mcp-session-id',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Expose-Headers': 'WWW-Authenticate, Mcp-Session-Id',
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json', ...extra } });

class ToolError extends Error {}

// ---------- Google Tasks ----------
async function accessTokenFor(userId: string): Promise<string> {
  const { data: row } = await admin.from('google_tokens').select('*').eq('user_id', userId).maybeSingle();
  if (!row) throw new ToolError('Google Tasks is not connected. Open CloudNein and sign in with Google first.');
  if (row.access_token && row.access_expires_at && new Date(row.access_expires_at).getTime() > Date.now() + 60_000) return row.access_token;
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: Deno.env.get('GOOGLE_CLIENT_ID')!, client_secret: Deno.env.get('GOOGLE_CLIENT_SECRET')!,
      refresh_token: row.refresh_token, grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) throw new ToolError('Google access has expired. Open CloudNein and sign in with Google again.');
  const t = (await res.json()) as { access_token: string; expires_in: number };
  await admin.from('google_tokens').update({
    access_token: t.access_token, access_expires_at: new Date(Date.now() + t.expires_in * 1000).toISOString(),
    updated_at: new Date().toISOString(),
  }).eq('user_id', userId);
  return t.access_token;
}
async function google(token: string, url: string, init: RequestInit = {}) {
  const res = await fetch(url, { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (res.status === 404) throw new ToolError('No task with that id. Call list_tasks to get current ids.');
  if (!res.ok) throw new ToolError(`Google Tasks error ${res.status}`);
  return res.status === 204 ? null : res.json();
}
interface GTask { id: string; title?: string; notes?: string; due?: string; status: string; parent?: string; position: string; deleted?: boolean }
async function allTasks(token: string): Promise<GTask[]> {
  const items: GTask[] = []; let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({ showCompleted: 'true', showHidden: 'true', maxResults: '100' });
    if (pageToken) q.set('pageToken', pageToken);
    const page = await google(token, `${TASKS}?${q}`);
    items.push(...(page.items ?? [])); pageToken = page.nextPageToken;
  } while (pageToken);
  return items.filter((t) => !t.deleted);
}

// ---------- Today / This Week, in the user's own time zone ----------
async function periods(userId: string) {
  const { data } = await admin.from('user_settings').select('data').eq('user_id', userId).maybeSingle();
  const tz = (data?.data as { tz?: string } | undefined)?.tz || 'UTC';
  let today: string;
  try { today = new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date()); }
  catch { today = new Date().toISOString().slice(0, 10); }
  const d = new Date(`${today}T00:00:00Z`);
  const monday = new Date(d); monday.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  const sunday = new Date(monday); sunday.setUTCDate(monday.getUTCDate() + 6);
  const ymd = (x: Date) => x.toISOString().slice(0, 10);
  return { today, weekStart: ymd(monday), weekEnd: ymd(sunday), tz };
}
type Periods = Awaited<ReturnType<typeof periods>>;
async function listMembers(userId: string, p: Periods) {
  const { data } = await admin.from('list_entries').select('task_id, list, period, hidden')
    .eq('user_id', userId).in('period', [p.today, p.weekStart]);
  const pick = (list: string, period: string) => {
    const s = new Set<string>(); const hidden = new Set<string>();
    for (const e of data ?? []) if (e.list === list && e.period === period) (e.hidden ? hidden : s).add(e.task_id);
    for (const h of hidden) s.delete(h);
    return s;
  };
  return { today: pick('today', p.today), week: pick('week', p.weekStart) };
}
async function addToList(userId: string, id: string, list: 'today' | 'week', p: Periods) {
  const rows = [{ user_id: userId, task_id: id, list: 'week', period: p.weekStart, hidden: false, updated_at: new Date().toISOString() }];
  if (list === 'today') rows.push({ ...rows[0], list: 'today', period: p.today });
  const { error } = await admin.from('list_entries').upsert(rows, { onConflict: 'user_id,task_id,list,period' });
  if (error) throw new ToolError("Couldn't add the task to that list.");
}
async function removeFromList(userId: string, id: string, list: 'today' | 'week', p: Periods) {
  const rows = [{ user_id: userId, task_id: id, list: 'today', period: p.today, hidden: true, updated_at: new Date().toISOString() }];
  if (list === 'week') rows.push({ ...rows[0], list: 'week', period: p.weekStart });
  const { error } = await admin.from('list_entries').upsert(rows, { onConflict: 'user_id,task_id,list,period' });
  if (error) throw new ToolError("Couldn't take the task out of that list.");
}
async function lockedIds(userId: string): Promise<Set<string>> {
  const { data } = await admin.from('task_extras').select('task_id, data').eq('user_id', userId);
  return new Set((data ?? []).filter((r) => (r.data as { locked?: boolean })?.locked).map((r) => r.task_id));
}
const dueToGoogle = (d: string) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new ToolError('Due dates must be YYYY-MM-DD.');
  return `${d}T00:00:00.000Z`;
};

// ---------- Tools ----------
const LIST = { type: 'string', enum: ['today', 'week', 'master'] };
const TOOLS = [
  {
    name: 'list_tasks',
    title: 'List tasks',
    description: 'List the user\'s CloudNein tasks as a nested tree. "today" and "week" are the Today and This Week lists; "master" is every task. Each task has an id to use with the other tools, plus title, notes, due (YYYY-MM-DD), done, locked, and which of Today / This Week it is on.',
    inputSchema: { type: 'object', properties: {
      list: { ...LIST, description: 'Which list to show. Defaults to master.' },
      include_completed: { type: 'boolean', description: 'Include completed tasks. Defaults to false.' },
    } },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'add_task',
    title: 'Add a task',
    description: 'Add a task. Put it on Today or This Week with list (Today also puts it on This Week). Nest it under another task with parent_id. When no due date is given, Today tasks are due today and This Week tasks are due this Sunday, as in the app.',
    inputSchema: { type: 'object', required: ['title'], properties: {
      title: { type: 'string' },
      notes: { type: 'string', description: 'Details for the task.' },
      due: { type: 'string', description: 'Due date, YYYY-MM-DD.' },
      list: { ...LIST, description: 'Defaults to master (no list).' },
      parent_id: { type: 'string', description: 'Id of the task to nest this one under.' },
    } },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'update_task',
    title: 'Update a task',
    description: 'Change a task: rename it, edit its details or due date, tick it off or reopen it, or add it to / take it off Today and This Week.',
    inputSchema: { type: 'object', required: ['id'], properties: {
      id: { type: 'string' },
      title: { type: 'string' },
      notes: { type: 'string' },
      due: { type: ['string', 'null'], description: 'YYYY-MM-DD, or null to clear it.' },
      completed: { type: 'boolean' },
      add_to_list: { type: 'string', enum: ['today', 'week'] },
      remove_from_list: { type: 'string', enum: ['today', 'week'] },
    } },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  {
    name: 'delete_task',
    title: 'Delete a task',
    description: 'Delete a task for good. Locked tasks (or tasks with a locked task inside) cannot be deleted; the user unlocks them in CloudNein. A task with nested tasks is only deleted with include_nested: true, which deletes those too. Confirm with the user before deleting.',
    inputSchema: { type: 'object', required: ['id'], properties: {
      id: { type: 'string' },
      include_nested: { type: 'boolean' },
    } },
    annotations: { readOnlyHint: false, destructiveHint: true },
  },
];

interface Node { id: string; title: string; notes?: string; due?: string; done: boolean; locked: boolean; on: string[]; children: Node[] }

async function callTool(userId: string, name: string, a: Record<string, unknown>) {
  const token = await accessTokenFor(userId);
  const p = await periods(userId);
  switch (name) {
    case 'list_tasks': {
      const [tasks, members, locks] = await Promise.all([allTasks(token), listMembers(userId, p), lockedIds(userId)]);
      const showDone = a.include_completed === true;
      const nodes = new Map<string, Node>();
      for (const t of tasks) nodes.set(t.id, {
        id: t.id, title: t.title ?? '', ...(t.notes ? { notes: t.notes } : {}), ...(t.due ? { due: t.due.slice(0, 10) } : {}),
        done: t.status === 'completed', locked: locks.has(t.id),
        on: [members.today.has(t.id) && 'today', members.week.has(t.id) && 'week'].filter(Boolean) as string[], children: [],
      });
      const roots: Node[] = [];
      for (const t of [...tasks].sort((x, y) => x.position.localeCompare(y.position))) {
        const n = nodes.get(t.id)!;
        const parent = t.parent && nodes.get(t.parent);
        (parent ? parent.children : roots).push(n);
      }
      const prune = (ns: Node[]): Node[] => ns.filter((n) => showDone || !n.done).map((n) => ({ ...n, children: prune(n.children) }));
      let out = prune(roots);
      const list = (a.list as string) ?? 'master';
      if (list !== 'master') {
        const ids = list === 'today' ? members.today : members.week;
        const find = (ns: Node[]): Node[] => ns.flatMap((n) => (ids.has(n.id) ? [n] : find(n.children)));
        out = find(out);
      }
      return { list, today: p.today, week: `${p.weekStart} to ${p.weekEnd}`, tasks: out };
    }
    case 'add_task': {
      const title = String(a.title ?? '').trim();
      if (!title) throw new ToolError('A title is needed.');
      const list = (a.list as string) ?? 'master';
      let due = a.due as string | undefined;
      if (!due && list === 'today') due = p.today;
      if (!due && list === 'week') due = p.weekEnd;
      const q = new URLSearchParams();
      if (a.parent_id) q.set('parent', String(a.parent_id));
      const body: Record<string, string> = { title };
      if (a.notes) body.notes = String(a.notes);
      if (due) body.due = dueToGoogle(due);
      const t = await google(token, `${TASKS}?${q}`, { method: 'POST', body: JSON.stringify(body) }) as GTask;
      if (list === 'today' || list === 'week') await addToList(userId, t.id, list, p);
      return { added: { id: t.id, title, due: due ?? null, list } };
    }
    case 'update_task': {
      const id = String(a.id ?? '');
      const patch: Record<string, unknown> = {};
      if (typeof a.title === 'string') patch.title = a.title;
      if (typeof a.notes === 'string') patch.notes = a.notes;
      if (a.due === null) patch.due = null; else if (typeof a.due === 'string') patch.due = dueToGoogle(a.due);
      if (a.completed === true) patch.status = 'completed';
      if (a.completed === false) { patch.status = 'needsAction'; patch.completed = null; }
      let t: GTask | null = null;
      if (Object.keys(patch).length) t = await google(token, `${TASKS}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(patch) });
      else t = await google(token, `${TASKS}/${encodeURIComponent(id)}`);
      if (a.add_to_list === 'today' || a.add_to_list === 'week') await addToList(userId, id, a.add_to_list, p);
      if (a.remove_from_list === 'today' || a.remove_from_list === 'week') await removeFromList(userId, id, a.remove_from_list, p);
      return { updated: { id, title: t?.title, due: t?.due?.slice(0, 10) ?? null, done: t?.status === 'completed' } };
    }
    case 'delete_task': {
      const id = String(a.id ?? '');
      const [tasks, locks] = await Promise.all([allTasks(token), lockedIds(userId)]);
      const target = tasks.find((t) => t.id === id);
      if (!target) throw new ToolError('No task with that id. Call list_tasks to get current ids.');
      const under = (pid: string): string[] => tasks.filter((t) => t.parent === pid).flatMap((t) => [t.id, ...under(t.id)]);
      const nested = under(id);
      if ([id, ...nested].some((x) => locks.has(x))) throw new ToolError(`"${target.title}" is locked (or has a locked task inside). Unlock it in CloudNein to delete it.`);
      if (nested.length && a.include_nested !== true) throw new ToolError(`"${target.title}" has ${nested.length} nested task(s). Ask the user, then call again with include_nested: true to delete them all.`);
      await google(token, `${TASKS}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      return { deleted: { id, title: target.title, nested_deleted: nested.length } };
    }
  }
  throw new ToolError(`Unknown tool ${name}`);
}

// ---------- MCP over streamable HTTP (stateless, JSON responses) ----------
const unauthorized = () => json(
  { jsonrpc: '2.0', error: { code: -32001, message: 'Sign in to CloudNein to use this connector.' }, id: null }, 401,
  { 'WWW-Authenticate': `Bearer resource_metadata="${METADATA}"` },
);

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const path = new URL(req.url).pathname;
  if (path.endsWith('/.well-known/oauth-protected-resource')) {
    return json({
      resource: RESOURCE,
      authorization_servers: [`${SUPABASE_URL}/auth/v1`],
      bearer_methods_supported: ['header'],
      resource_name: 'CloudNein ToDo',
    });
  }
  if (req.method === 'GET') return new Response(null, { status: 405, headers: { ...cors, Allow: 'POST' } });
  if (req.method === 'DELETE') return new Response(null, { status: 200, headers: cors });

  const auth = req.headers.get('Authorization') ?? '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!token) return unauthorized();
  const { data: { user } } = await admin.auth.getUser(token);
  if (!user) return unauthorized();

  let msg: { jsonrpc: string; id?: string | number; method: string; params?: Record<string, unknown> };
  try { msg = await req.json(); } catch { return json({ jsonrpc: '2.0', error: { code: -32700, message: 'Parse error' }, id: null }, 400); }
  if (Array.isArray(msg)) return json({ jsonrpc: '2.0', error: { code: -32600, message: 'Batches are not supported' }, id: null }, 400);
  if (msg.id === undefined) return new Response(null, { status: 202, headers: cors }); // notification

  const reply = (result: unknown) => json({ jsonrpc: '2.0', id: msg.id, result });
  switch (msg.method) {
    case 'initialize':
      return reply({
        protocolVersion: (msg.params?.protocolVersion as string) ?? '2025-06-18',
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'cloudnein', title: 'CloudNein ToDo', version: '1.0.0' },
        instructions: 'CloudNein is a to-do app on Google Tasks with three lists: Today, This Week and the Master List (every task). Call list_tasks before changing a task, to get its id.',
      });
    case 'ping': return reply({});
    case 'tools/list': return reply({ tools: TOOLS });
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      try {
        const out = await callTool(user.id, name, args);
        return reply({ content: [{ type: 'text', text: JSON.stringify(out, null, 2) }], structuredContent: out });
      } catch (e) {
        if (!(e instanceof ToolError)) console.error(e);
        return reply({ content: [{ type: 'text', text: e instanceof Error ? e.message : 'Something went wrong.' }], isError: true });
      }
    }
    default:
      return json({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: `Method not found: ${msg.method}` } });
  }
});

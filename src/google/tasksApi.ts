import type { RawTask } from '../core/tasks';

const BASE = 'https://tasks.googleapis.com/tasks/v1';

export class AuthExpiredError extends Error {}

/** Every task in the user's default list, done ones included (they count toward %). */
export async function fetchDefaultListTasks(token: string): Promise<RawTask[]> {
  const out: RawTask[] = [];
  let pageToken: string | undefined;
  do {
    const q = new URLSearchParams({ showCompleted: 'true', showHidden: 'true', maxResults: '100' });
    if (pageToken) q.set('pageToken', pageToken);
    const res = await fetch(`${BASE}/lists/@default/tasks?${q}`, { headers: { Authorization: `Bearer ${token}` } });
    if (res.status === 401) throw new AuthExpiredError('Google sign-in expired');
    if (!res.ok) throw new Error(`Google Tasks error ${res.status}`);
    const body = (await res.json()) as { items?: RawTask[]; nextPageToken?: string };
    out.push(...(body.items ?? []));
    pageToken = body.nextPageToken;
  } while (pageToken);
  return out;
}

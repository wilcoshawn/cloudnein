import type { RawTask } from '../core/tasks';
import { AuthExpiredError, fetchDefaultListTasks } from '../google/tasksApi';

export interface NewTask { title: string; parent?: string; previous?: string; /** RFC 3339 */ due?: string }
export type TaskPatch = Partial<Pick<RawTask, 'title' | 'status' | 'notes'>> & { due?: string | null };

/** Where tasks live. Google in real use; an in-memory copy in demo mode. */
export interface Backend {
  list(): Promise<RawTask[]>;
  insert(task: NewTask): Promise<RawTask>;
  patch(id: string, patch: TaskPatch): Promise<RawTask>;
  remove(id: string): Promise<void>;
  /** Puts a task under `parent` (none = top level), right after `previous` (none = first). */
  move(id: string, to: { parent?: string; previous?: string }): Promise<void>;
}

const BASE = 'https://tasks.googleapis.com/tasks/v1/lists/@default/tasks';

export class GoogleBackend implements Backend {
  constructor(private token: string) {}

  private async call<T>(url: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(url, {
      ...init,
      headers: { Authorization: `Bearer ${this.token}`, 'Content-Type': 'application/json', ...init.headers },
    });
    if (res.status === 401) throw new AuthExpiredError('Google sign-in expired');
    if (!res.ok) throw new Error(`Google Tasks error ${res.status}`);
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
  }

  list() { return fetchDefaultListTasks(this.token); }

  insert({ title, parent, previous, due }: NewTask) {
    const q = new URLSearchParams();
    if (parent) q.set('parent', parent);
    if (previous) q.set('previous', previous);
    return this.call<RawTask>(`${BASE}?${q}`, { method: 'POST', body: JSON.stringify(due ? { title, due } : { title }) });
  }

  patch(id: string, patch: TaskPatch) {
    // Google keeps a completed date; clear it when a task is reopened.
    const body = patch.status === 'needsAction' ? { ...patch, completed: null } : patch;
    return this.call<RawTask>(`${BASE}/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
  }

  remove(id: string) {
    return this.call<void>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
  }

  async move(id: string, { parent, previous }: { parent?: string; previous?: string }) {
    const q = new URLSearchParams();
    if (parent) q.set('parent', parent);
    if (previous) q.set('previous', previous);
    await this.call<RawTask>(`${BASE}/${encodeURIComponent(id)}/move?${q}`, { method: 'POST' });
  }
}

/** Demo mode: an in-memory list that behaves like Google, with a short delay. */
export class DemoBackend implements Backend {
  private tasks: RawTask[];
  private seq = 0;
  constructor(seed: RawTask[]) { this.tasks = seed.map((t) => ({ ...t })); }
  private wait = () => new Promise((r) => setTimeout(r, 120));

  async list() { await this.wait(); return this.tasks.map((t) => ({ ...t })); }

  async insert({ title, parent, previous, due }: NewTask) {
    await this.wait();
    const prev = previous ? this.tasks.find((t) => t.id === previous) : undefined;
    const task: RawTask = {
      id: `demo-${++this.seq}`, title, parent, status: 'needsAction', ...(due && { due }),
      // Like Google: no "previous" means first among its siblings ('-' sorts before digits; later ones earlier).
      position: prev ? prev.position + '5' : '-' + String(1e6 - this.seq).padStart(7, '0'),
    };
    this.tasks.push(task);
    return { ...task };
  }

  async patch(id: string, patch: TaskPatch) {
    await this.wait();
    const t = this.tasks.find((x) => x.id === id);
    if (!t) throw new Error('Task not found');
    Object.assign(t, patch);
    if (patch.due === null) delete t.due;
    return { ...t };
  }

  async remove(id: string) {
    await this.wait();
    this.tasks = this.tasks.filter((t) => t.id !== id && t.parent !== id);
  }

  async move(id: string, { parent, previous }: { parent?: string; previous?: string }) {
    await this.wait();
    const t = this.tasks.find((x) => x.id === id);
    if (!t) throw new Error('Task not found');
    const sibs = this.tasks.filter((x) => x !== t && x.parent === parent).sort((a, b) => a.position.localeCompare(b.position));
    const i = previous ? sibs.findIndex((x) => x.id === previous) + 1 : 0;
    sibs.splice(i, 0, t);
    t.parent = parent;
    sibs.forEach((x, n) => { x.position = String(n + 1).padStart(8, '0'); });
  }
}

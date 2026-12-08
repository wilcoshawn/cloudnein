import { FunctionsHttpError, type SupabaseClient } from '@supabase/supabase-js';
import type { RawTask } from '../core/tasks';
import { AuthExpiredError } from '../google/tasksApi';
import type { Backend, NewTask, TaskPatch } from './backend';

/** Google Tasks through the CloudNein server function, which holds the Google tokens. */
export class SupabaseBackend implements Backend {
  constructor(private sb: SupabaseClient) {}

  private async call<T>(body: Record<string, unknown>): Promise<T> {
    const { data, error } = await this.sb.functions.invoke('tasks', { body });
    if (error) {
      // Read the HTTP status however the error arrives (class checks can fail across bundles).
      const ctx = (error as { context?: { status?: number } }).context;
      const status = error instanceof FunctionsHttpError || ctx ? ctx?.status ?? 0 : 0;
      // 409: Google access was revoked or never saved. 401: Supabase session ended.
      if (status === 409 || status === 401) throw new AuthExpiredError('Please sign in with Google again');
      if (status === 503) throw new Error("CloudNein's Google settings need fixing on the server, so tasks can't load.");
      throw new Error('Google Tasks is not responding');
    }
    return data as T;
  }

  async list() { return (await this.call<{ items: RawTask[] }>({ op: 'list' })).items; }
  insert(t: NewTask) { return this.call<RawTask>({ op: 'insert', ...t }); }
  patch(id: string, patch: TaskPatch) { return this.call<RawTask>({ op: 'patch', id, patch }); }
  async remove(id: string) { await this.call({ op: 'remove', id }); }
  async move(id: string, to: { parent?: string; previous?: string }) { await this.call({ op: 'move', id, ...to }); }
}

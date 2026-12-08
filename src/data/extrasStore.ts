import type { SupabaseClient } from '@supabase/supabase-js';
import type { ExtrasMap, TaskExtras, TaskImage } from '../core/extras';

/** Where colour, links, images and comments are kept. */
export interface ExtrasStore {
  load(): Promise<ExtrasMap>;
  save(taskId: string, extras: TaskExtras): Promise<void>;
  uploadImage(taskId: string, file: File): Promise<TaskImage>;
  removeImage(path: string): Promise<void>;
  /** Viewable addresses for stored images. */
  imageUrls(paths: string[]): Promise<Record<string, string>>;
}

export const MAX_IMAGE_MB = 10;

const readAsDataUrl = (file: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(r.result as string);
  r.onerror = () => rej(r.error);
  r.readAsDataURL(file);
});

/** Shrinks a picture so it fits in browser storage (demo mode). */
async function shrink(file: File, max = 900): Promise<string> {
  const url = await readAsDataUrl(file);
  const img = new Image();
  await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
  const k = Math.min(1, max / Math.max(img.width, img.height));
  const c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', 0.82);
}

export function localExtrasStore(key: string, seed: ExtrasMap = {}): ExtrasStore {
  const read = (): ExtrasMap => {
    try { const v = localStorage.getItem(key); return v ? JSON.parse(v) : structuredClone(seed); } catch { return structuredClone(seed); }
  };
  const write = (m: ExtrasMap) => {
    try { localStorage.setItem(key, JSON.stringify(m)); } catch { throw new Error('This browser is out of room for pictures.'); }
  };
  return {
    async load() { return read(); },
    async save(id, extras) { const m = read(); m[id] = extras; write(m); },
    async uploadImage(_id, file) { return { path: await shrink(file), name: file.name }; },
    async removeImage() {},
    async imageUrls(paths) { return Object.fromEntries(paths.map((p) => [p, p])); },
  };
}

const BUCKET = 'task-images';

export function supabaseExtrasStore(sb: SupabaseClient, userId: string): ExtrasStore {
  return {
    async load() {
      const { data, error } = await sb.from('task_extras').select('task_id, data');
      if (error) throw error;
      return Object.fromEntries((data ?? []).map((r) => [r.task_id, r.data as TaskExtras]));
    },
    async save(taskId, extras) {
      const { error } = await sb.from('task_extras').upsert({ task_id: taskId, data: extras, updated_at: new Date().toISOString() });
      if (error) throw error;
    },
    async uploadImage(taskId, file) {
      const safe = file.name.replace(/[^\w.-]+/g, '_').slice(-80) || 'image';
      // Each user's pictures live under their own folder; storage rules only let them reach that folder.
      const path = `${userId}/${taskId}/${crypto.randomUUID()}-${safe}`;
      const { error } = await sb.storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false });
      if (error) throw error;
      return { path, name: file.name };
    },
    async removeImage(path) {
      const { error } = await sb.storage.from(BUCKET).remove([path]);
      if (error) throw error;
    },
    async imageUrls(paths) {
      if (!paths.length) return {};
      const { data, error } = await sb.storage.from(BUCKET).createSignedUrls(paths, 60 * 60);
      if (error) throw error;
      return Object.fromEntries((data ?? []).filter((d) => d.signedUrl).map((d) => [d.path!, d.signedUrl as string]));
    },
  };
}

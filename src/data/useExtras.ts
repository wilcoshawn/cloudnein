import { useCallback, useEffect, useRef, useState } from 'react';
import type { ExtrasMap, TaskExtras } from '../core/extras';
import { MAX_IMAGE_MB, type ExtrasStore } from './extrasStore';

/** Colour, links, images and comments, shown at once and saved in the background. */
export function useExtras(store: ExtrasStore, onError: (msg: string) => void) {
  const [extras, setExtras] = useState<ExtrasMap>({});
  const [urls, setUrls] = useState<Record<string, string>>({});
  const ref = useRef(extras);
  ref.current = extras;

  useEffect(() => {
    let live = true;
    store.load().then((m) => { if (live) setExtras(m); }).catch(() => onError("Colours, links and comments couldn't be loaded."));
    return () => { live = false; };
  }, [store]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = useCallback((id: string, fn: (e: TaskExtras) => TaskExtras) => {
    const next = fn(ref.current[id] ?? {});
    ref.current = { ...ref.current, [id]: next };
    setExtras(ref.current);
    store.save(id, next).catch(() => onError("That change to the task's details couldn't be saved."));
  }, [store, onError]);

  /** Loads viewable addresses for a task's pictures (signed links expire, so ask when shown). */
  const loadImages = useCallback((id: string) => {
    const paths = (ref.current[id]?.images ?? []).map((i) => i.path);
    if (!paths.length) return;
    store.imageUrls(paths).then((u) => setUrls((cur) => ({ ...cur, ...u }))).catch(() => onError("Pictures couldn't be loaded."));
  }, [store, onError]);

  const addImages = useCallback(async (id: string, files: File[]) => {
    for (const f of files) {
      if (!f.type.startsWith('image/')) continue;
      if (f.size > MAX_IMAGE_MB * 1024 * 1024) { onError(`"${f.name}" is over ${MAX_IMAGE_MB} MB.`); continue; }
      try {
        const img = await store.uploadImage(id, f);
        update(id, (e) => ({ ...e, images: [...(e.images ?? []), img] }));
        const u = await store.imageUrls([img.path]);
        setUrls((cur) => ({ ...cur, ...u }));
      } catch { onError(`"${f.name}" couldn't be added.`); }
    }
  }, [store, update, onError]);

  const removeImage = useCallback((id: string, path: string) => {
    update(id, (e) => ({ ...e, images: (e.images ?? []).filter((i) => i.path !== path) }));
    store.removeImage(path).catch(() => {});
  }, [store, update]);

  return { extras, urls, update, loadImages, addImages, removeImage };
}

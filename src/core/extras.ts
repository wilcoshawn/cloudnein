/**
 * What CloudNein keeps alongside a Google task: colour, links, images and
 * comments. Details (notes) and the due date live in Google itself.
 */
export interface TaskLink { url: string; label?: string }
export interface TaskImage { path: string; name: string }
export interface TaskComment { id: string; text: string; at: string }
export interface TaskExtras {
  color?: ColorFamily;
  links?: TaskLink[];
  images?: TaskImage[];
  comments?: TaskComment[];
  /** Locked tasks can't be deleted until unlocked. */
  locked?: boolean;
}
export type ExtrasMap = Record<string, TaskExtras>;

/** Colour families: a pastel for the top level, darker for each level down. */
export const FAMILIES = {
  sand:     ['#F7EBDD', '#EBD7BF', '#DDC1A0'],
  sage:     ['#E7F0E3', '#D0E1C9', '#B6CFAD'],
  sky:      ['#E3EEF7', '#C9DDEE', '#ACC8E2'],
  lavender: ['#EEE8F6', '#DCD1EC', '#C7B7E0'],
  rose:     ['#F8E6E6', '#EFCFCF', '#E3B4B4'],
  butter:   ['#FAF3D9', '#F1E5B5', '#E6D48D'],
} as const;
export type ColorFamily = keyof typeof FAMILIES;
export const FAMILY_NAMES = Object.keys(FAMILIES) as ColorFamily[];

/** Row fill for a family at a depth (deeper levels keep the darkest shade). */
export const shade = (family: ColorFamily, depth: number) => FAMILIES[family][Math.min(depth, 2)];

/**
 * A task's colour family: its own, or the nearest ancestor's, so a colour
 * set on a parent carries down its branch.
 */
export function familyOf(id: string, parentOf: (id: string) => string | undefined, extras: ExtrasMap): ColorFamily | undefined {
  for (let cur: string | undefined = id, n = 0; cur && n < 50; cur = parentOf(cur), n++) {
    const c = extras[cur]?.color;
    if (c && c in FAMILIES) return c;
  }
}

const URL_RE = /\bhttps?:\/\/[^\s<>()]+[^\s<>().,;:!?'"]/gi;
/** Web addresses written in a task's details. */
export const linksIn = (text = ''): string[] => [...new Set(text.match(URL_RE) ?? [])];

/** Accepts "example.com/x" as well as full addresses; null if it isn't a web address. */
export function normalizeUrl(input: string): string | null {
  const s = input.trim();
  if (!s || /\s/.test(s)) return null;
  const withScheme = /^https?:\/\//i.test(s) ? s : `https://${s}`;
  try {
    const u = new URL(withScheme);
    return u.hostname.includes('.') ? u.toString() : null;
  } catch { return null; }
}

/** A short label for a link: its host and path, without the scheme. */
export const linkLabel = (url: string) => url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/$/, '');

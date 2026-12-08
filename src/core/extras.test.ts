import { describe, expect, it } from 'vitest';
import { familyOf, linkLabel, linksIn, normalizeUrl, shade } from './extras';

describe('extras', () => {
  it('a colour carries down the branch; a child can set its own', () => {
    const parent: Record<string, string> = { b: 'a', c: 'b', d: 'b' };
    const extras = { a: { color: 'sage' as const }, d: { color: 'rose' as const } };
    expect(familyOf('c', (id) => parent[id], extras)).toBe('sage');
    expect(familyOf('d', (id) => parent[id], extras)).toBe('rose');
    expect(familyOf('x', (id) => parent[id], extras)).toBeUndefined();
  });
  it('gets darker per level and stops at the third shade', () => {
    expect(shade('sky', 0)).not.toBe(shade('sky', 1));
    expect(shade('sky', 5)).toBe(shade('sky', 2));
  });
  it('finds links in details, without trailing punctuation', () => {
    expect(linksIn('See https://a.com/x. And http://b.org, twice https://a.com/x.')).toEqual(['https://a.com/x', 'http://b.org']);
  });
  it('normalizes typed links', () => {
    expect(normalizeUrl('example.com/plan')).toBe('https://example.com/plan');
    expect(normalizeUrl('not a link')).toBeNull();
    expect(normalizeUrl('localhost')).toBeNull();
    expect(linkLabel('https://www.example.com/a/')).toBe('example.com/a');
  });
});

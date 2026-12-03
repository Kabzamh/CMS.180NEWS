import { describe, it, expect } from 'vitest';
import { diffWords, changed } from '../src/lib/diff';

describe('diff.ts', () => {
  describe('diffWords', () => {
    it('returns same parts when strings are identical', () => {
      const parts = diffWords('hello world', 'hello world');
      expect(parts.every((p) => p.kind === 'same')).toBe(true);
    });

    it('detects word differences', () => {
      const parts = diffWords('hello world', 'hello there world');
      expect(changed(parts)).toBe(true);
    });

    it('marks removed words with "del"', () => {
      const parts = diffWords('hello world', 'hello');
      expect(parts.some((p) => p.kind === 'del')).toBe(true);
    });

    it('marks added words with "add"', () => {
      const parts = diffWords('hello', 'hello world');
      expect(parts.some((p) => p.kind === 'add')).toBe(true);
    });

    it('handles empty to non-empty', () => {
      const parts = diffWords('', 'hello');
      expect(parts.some((p) => p.kind === 'add')).toBe(true);
    });

    it('handles both empty', () => {
      const parts = diffWords('', '');
      expect(parts).toEqual([]);
    });

    it('merges adjacent same parts', () => {
      const parts = diffWords('hello world foo', 'hello world bar');
      const kinds = parts.map((p) => p.kind);
      expect(kinds).toContain('same');
      expect(kinds).toContain('del');
      expect(kinds).toContain('add');
    });
  });

  describe('changed', () => {
    it('returns false for all-same parts', () => {
      const parts = diffWords('hello', 'hello');
      expect(changed(parts)).toBe(false);
    });

    it('returns true when there are changes', () => {
      const parts = diffWords('hello', 'world');
      expect(changed(parts)).toBe(true);
    });
  });
});

import { describe, it, expect } from 'vitest';
import {
  fmtDateTime,
  fmtShort,
  fmtDay,
  fmtTime,
  timeAgo,
  timeUntil,
  fmtBytes,
  initials,
  parseBody,
  wordCount,
  siteStoryPath,
} from '../src/lib/format';

describe('format.ts', () => {
  describe('fmtDateTime', () => {
    it('formats a valid ISO date', () => {
      const iso = '2026-12-03T14:30:00Z';
      const result = fmtDateTime(iso);
      expect(result).toContain('2026');
      expect(result).toContain('Dec');
    });

    it('returns empty string for null/undefined', () => {
      expect(fmtDateTime(null)).toBe('');
      expect(fmtDateTime(undefined)).toBe('');
    });
  });

  describe('fmtShort', () => {
    it('formats a date with short format', () => {
      const result = fmtShort('2026-12-03T14:30:00Z');
      expect(result).toBeTruthy();
    });

    it('returns empty for null', () => {
      expect(fmtShort(null)).toBe('');
    });
  });

  describe('fmtDay', () => {
    it('formats just the day', () => {
      const result = fmtDay('2026-12-03T14:30:00Z');
      expect(result).toBeTruthy();
    });
  });

  describe('fmtTime', () => {
    it('formats just the time', () => {
      const result = fmtTime('2026-12-03T14:30:00Z');
      expect(result).toBeTruthy();
    });
  });

  describe('timeAgo', () => {
    it('returns "just now" for current time', () => {
      const now = new Date().toISOString();
      expect(timeAgo(now)).toBe('just now');
    });

    it('returns "1 min ago" for 1 minute ago', () => {
      const oneMinAgo = new Date(Date.now() - 60000).toISOString();
      expect(timeAgo(oneMinAgo)).toBe('1 min ago');
    });

    it('returns "1 hour ago" for 1 hour ago', () => {
      const oneHourAgo = new Date(Date.now() - 3600000).toISOString();
      expect(timeAgo(oneHourAgo)).toContain('hour');
    });

    it('returns "1 day ago" for yesterday', () => {
      const yesterday = new Date(Date.now() - 86400000).toISOString();
      expect(timeAgo(yesterday)).toContain('day');
    });

    it('returns "never" for null', () => {
      expect(timeAgo(null)).toBe('never');
    });

    it('returns date string for old dates', () => {
      const old = new Date(Date.now() - 86400000 * 10).toISOString();
      expect(timeAgo(old)).toBeTruthy();
    });
  });

  describe('timeUntil', () => {
    it('returns "any moment now" for past dates', () => {
      const past = new Date(Date.now() - 3600000).toISOString();
      expect(timeUntil(past)).toBe('any moment now');
    });

    it('returns "in X min" for future dates within an hour', () => {
      const future = new Date(Date.now() + 3600000).toISOString();
      expect(timeUntil(future)).toMatch(/^in \d+ (min|hour)/);
    });
  });

  describe('fmtBytes', () => {
    it('formats small values as KB (rounds up to at least 1)', () => {
      expect(fmtBytes(100)).toBe('1 KB');
      expect(fmtBytes(512)).toBe('1 KB');
    });

    it('formats KB values', () => {
      expect(fmtBytes(2048)).toBe('2 KB');
      expect(fmtBytes(1536)).toBe('2 KB');
    });

    it('formats MB values', () => {
      expect(fmtBytes(5 * 1024 * 1024)).toBe('5.0 MB');
    });

    it('formats 0 as 1 KB', () => {
      expect(fmtBytes(0)).toBe('1 KB');
    });
  });

  describe('initials', () => {
    it('extracts initials from a full name', () => {
      expect(initials('Kabelo Zwelibuyile')).toBe('KZ');
    });

    it('handles single name', () => {
      expect(initials('Kabelo')).toBe('K');
    });

    it('handles empty string', () => {
      expect(initials('').length).toBeLessThanOrEqual(1);
    });
  });

  describe('parseBody', () => {
    it('parses plain text into paragraphs', () => {
      const blocks = parseBody('First paragraph.\n\nSecond paragraph.');
      expect(blocks).toHaveLength(2);
      expect(blocks[0].kind).toBe('p');
      expect(blocks[1].kind).toBe('p');
    });

    it('parses ## headings', () => {
      const blocks = parseBody('## Heading\n\nSome text.');
      expect(blocks[0].kind).toBe('h');
      expect(blocks[0].text).toContain('Heading');
    });

    it('parses blockquotes', () => {
      const blocks = parseBody('> A quote.\n\nSome text.');
      expect(blocks[0].kind).toBe('quote');
    });

    it('returns empty array for empty input', () => {
      expect(parseBody('')).toEqual([]);
    });

    it('does not treat single # as heading', () => {
      const blocks = parseBody('# Not a heading\n\nText.');
      expect(blocks[0].kind).toBe('p');
    });
  });

  describe('wordCount', () => {
    it('counts words in text', () => {
      expect(wordCount('hello world foo')).toBe(3);
    });

    it('returns 0 for empty/whitespace', () => {
      expect(wordCount('')).toBe(0);
      expect(wordCount('   ')).toBe(0);
    });
  });

  describe('siteStoryPath', () => {
    it('generates a story path with padded id', () => {
      const path = siteStoryPath(42);
      expect(path).toContain('0000042');
    });
  });
});

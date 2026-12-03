import { describe, it, expect } from 'vitest';
import { dueLabel, DUE_TONE } from '../src/lib/desk';

describe('desk.ts', () => {
  describe('dueLabel', () => {
    it('returns late tone for past deadlines', () => {
      const past = new Date(Date.now() - 86400000).toISOString();
      const result = dueLabel(past);
      expect(result.tone).toBe('late');
      expect(result.text).toBeTruthy();
    });

    it('returns soon tone for deadlines within the day', () => {
      const soon = new Date(Date.now() + 3600000).toISOString();
      const result = dueLabel(soon);
      expect(result.tone).toBe('soon');
      expect(result.text).toBeTruthy();
    });

    it('returns ahead tone for future deadlines', () => {
      const future = new Date(Date.now() + 86400000 * 3).toISOString();
      const result = dueLabel(future);
      expect(result.tone).toBe('ahead');
      expect(result.text).toBeTruthy();
    });

    it('DUE_TONE has all three tones', () => {
      expect(DUE_TONE.late).toBeTruthy();
      expect(DUE_TONE.soon).toBeTruthy();
      expect(DUE_TONE.ahead).toBeTruthy();
    });
  });
});

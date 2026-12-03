import { describe, it, expect } from 'vitest';
import { resolveHomepageBlocks } from '../src/lib/homepageBlocks';

interface SectionRow {
  id: number;
  slug: string;
  label: string;
  enabled?: boolean;
  sort_order?: number;
}

interface ArticleRow {
  status: string;
  section: string;
  publish_at?: string;
}

interface SettingRow {
  key: string;
  value: Record<string, unknown>;
}

describe('homepageBlocks.ts', () => {
  describe('resolveHomepageBlocks', () => {
    it('returns sections sorted by saved order', () => {
      const sections: SectionRow[] = [
        { id: 1, slug: 'politics', label: 'Politics' },
        { id: 2, slug: 'sport', label: 'Sport' },
      ];
      const settings: SettingRow[] = [
        {
          key: 'homepage',
          value: {
            blocks: [
              { id: 2, enabled: true },
              { id: 1, enabled: true },
            ],
          },
        },
      ];
      const articles: ArticleRow[] = [
        { status: 'published', section: 'politics' },
      ];

      const blocks = resolveHomepageBlocks(sections, settings, articles);
      expect(blocks).toHaveLength(2);
      expect(blocks[0].slug).toBe('sport');
      expect(blocks[1].slug).toBe('politics');
    });

    it('defaults to section order when no saved blocks', () => {
      const sections: SectionRow[] = [
        { id: 1, slug: 'politics', label: 'Politics' },
        { id: 2, slug: 'sport', label: 'Sport' },
      ];
      const settings: SettingRow[] = [
        { key: 'homepage', value: { blocks: [] } },
      ];

      const blocks = resolveHomepageBlocks(sections, settings, []);
      expect(blocks).toHaveLength(2);
      expect(blocks[0].slug).toBe('politics');
      expect(blocks[1].slug).toBe('sport');
    });

    it('excludes disabled sections from saved blocks', () => {
      const sections: SectionRow[] = [
        { id: 1, slug: 'politics', label: 'Politics' },
        { id: 2, slug: 'sport', label: 'Sport' },
      ];
      const settings: SettingRow[] = [
        {
          key: 'homepage',
          value: {
            blocks: [
              { id: 1, enabled: true },
              { id: 2, enabled: false },
            ],
          },
        },
      ];

      const blocks = resolveHomepageBlocks(sections, settings, []);
      const sport = blocks.find((b) => b.slug === 'sport');
      expect(sport?.enabled).toBe(false);
      const politics = blocks.find((b) => b.slug === 'politics');
      expect(politics?.enabled).toBe(true);
    });

    it('counts published articles per section', () => {
      const sections: SectionRow[] = [
        { id: 1, slug: 'politics', label: 'Politics' },
      ];
      const settings: SettingRow[] = [
        { key: 'homepage', value: { blocks: [] } },
      ];
      const articles: ArticleRow[] = [
        { status: 'published', section: 'politics' },
        { status: 'published', section: 'politics' },
        { status: 'draft', section: 'politics' },
        { status: 'published', section: 'sport' },
      ];

      const blocks = resolveHomepageBlocks(sections, settings, articles);
      expect(blocks[0].count).toBe(2);
    });

    it('excludes articles scheduled for the future', () => {
      const sections: SectionRow[] = [
        { id: 1, slug: 'politics', label: 'Politics' },
      ];
      const settings: SettingRow[] = [
        { key: 'homepage', value: { blocks: [] } },
      ];
      const articles: ArticleRow[] = [
        { status: 'published', section: 'politics', publish_at: new Date(Date.now() + 86400000).toISOString() },
      ];

      const blocks = resolveHomepageBlocks(sections, settings, articles);
      expect(blocks[0].count).toBe(0);
    });

    it('handles empty inputs', () => {
      const blocks = resolveHomepageBlocks([], [], []);
      expect(blocks).toEqual([]);
    });

    it('throws on invalid section data', () => {
      expect(() => {
        resolveHomepageBlocks(
          [{ id: 'not-a-number', slug: 'x', label: 'X' } as unknown as SectionRow],
          [],
          []
        );
      }).toThrow('Invalid section data');
    });

    it('throws on invalid homepage settings', () => {
      expect(() => {
        resolveHomepageBlocks(
          [{ id: 1, slug: 'x', label: 'X' }],
          [{ key: 'homepage', value: 'not-an-object' } as unknown as SettingRow],
          []
        );
      }).toThrow('Invalid homepage settings');
    });
  });
});

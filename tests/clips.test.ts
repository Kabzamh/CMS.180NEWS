import { describe, it, expect } from 'vitest';
import { mediaKind, youtubeId, clipKey, MAX_CLIPS, MAX_CLIP_BYTES } from '../src/lib/clips';
import type { ArticleClip } from '../src/lib/types';

describe('clips.ts', () => {
  describe('mediaKind', () => {
    it('detects image', () => {
      expect(mediaKind('image/png')).toBe('image');
      expect(mediaKind('image/jpeg')).toBe('image');
      expect(mediaKind('image/webp')).toBe('image');
    });

    it('detects video', () => {
      expect(mediaKind('video/mp4')).toBe('video');
      expect(mediaKind('video/webm')).toBe('video');
    });

    it('detects audio', () => {
      expect(mediaKind('audio/mpeg')).toBe('audio');
      expect(mediaKind('audio/wav')).toBe('audio');
    });

    it('returns image for unknown types', () => {
      expect(mediaKind('text/plain')).toBe('image');
      expect(mediaKind(null)).toBe('image');
      expect(mediaKind(undefined)).toBe('image');
    });
  });

  describe('youtubeId', () => {
    it('parses a standard YouTube URL', () => {
      const id = youtubeId('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
      expect(id).toBe('dQw4w9WgXcQ');
    });

    it('parses a shorts URL', () => {
      const id = youtubeId('https://www.youtube.com/shorts/dQw4w9WgXcQ');
      expect(id).toBe('dQw4w9WgXcQ');
    });

    it('parses an embed URL', () => {
      const id = youtubeId('https://www.youtube.com/embed/dQw4w9WgXcQ');
      expect(id).toBe('dQw4w9WgXcQ');
    });

    it('parses a bare 11-char ID', () => {
      expect(youtubeId('dQw4w9WgXcQ')).toBe('dQw4w9WgXcQ');
    });

    it('returns null for invalid input', () => {
      expect(youtubeId('not a youtube link')).toBeNull();
      expect(youtubeId('')).toBeNull();
      expect(youtubeId('https://example.com/video')).toBeNull();
    });
  });

  describe('clipKey', () => {
    it('generates a unique key for video clips', () => {
      const clip: ArticleClip = { kind: 'video', url: 'https://example.com/video.mp4' };
      expect(clipKey(clip)).toBe('video:https://example.com/video.mp4');
    });

    it('generates a unique key for YouTube clips', () => {
      const clip: ArticleClip = { kind: 'youtube', url: '', youtube_id: 'dQw4w9WgXcQ' };
      expect(clipKey(clip)).toBe('youtube:dQw4w9WgXcQ');
    });
  });

  describe('constants', () => {
    it('MAX_CLIPS is 10', () => {
      expect(MAX_CLIPS).toBe(10);
    });

    it('MAX_CLIP_BYTES is 50 MB', () => {
      expect(MAX_CLIP_BYTES).toBe(50 * 1024 * 1024);
    });
  });
});

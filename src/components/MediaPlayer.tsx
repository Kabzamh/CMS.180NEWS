import { useState } from 'react';
import type { MediaEmbed } from '../lib/types';

export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0] || null;
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const shorts = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shorts) return shorts[1];
    const embed = u.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
    if (embed) return embed[1];
  } catch {
    return null;
  }
  return null;
}

export function MediaPlayer({
  item,
  className = '',
  compact = false,
}: {
  item: MediaEmbed;
  className?: string;
  compact?: boolean;
}) {
  if (item.kind === 'youtube' && item.youtube_id) {
    return (
      <div className={`overflow-hidden bg-ink ${className}`}>
        <div className="relative aspect-video w-full">
          <iframe
            title={item.title || 'YouTube video'}
            src={`https://www.youtube.com/embed/${item.youtube_id}`}
            className="absolute inset-0 h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        {!compact && (item.caption || item.credit) && (
          <p className="px-3 py-2 text-sm text-white/80">
            {item.caption}
            {item.credit ? ` · ${item.credit}` : ''}
          </p>
        )}
      </div>
    );
  }
  if (item.kind === 'video') {
    return <VideoThumbnail item={item} className={className} compact={compact} 
cat > src/components/RichTextEditor.tsx << 'TSEOF'
import { useEffect, useRef, useState } from 'react';
import {
  Bold, Italic, Underline, Strikethrough, Highlighter, Heading2, Heading3,
  List, ListOrdered, Quote, Link as LinkIcon, Link2Off, Eraser, Undo2, Redo2,
  ImagePlus,
} from 'lucide-react';
import { cn } from './ui';

const HIGHLIGHT_COLOR = '#fde68a';

export function RichTextEditor({
  label,
  value,
  onChange,
  hint,
  minHeight = 360,
  onInsertImage,
}: {
  label?: string;
  value: string;
  onChange: (html: string) => void;
  hint?: string;
  minHeight?: number;
  onInsertImage?: (file: File) => Promise<void>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const lastValue = useRef(value);
  const historyRef = useRef<string[]>([value || '']);
  const historyIndexRef = useRef(0);
  const debounceRef = useRef<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const insertingImage = useRef(false);
  const [wordCount, setWordCount] = useState(0);
  const [readingTime, setReadingTime] = useState(0);

  useEffect(() => {
    if (ref.current) ref.current.innerHTML = value || '';
    updateWordCount();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (ref.current && value !== lastValue.current && document.activeElement !== ref.current) {
      ref.current.innerHTML = value;
      updateWordCount();
    }
  }, [value]);

  const updateWordCount = () => {
    if (!ref.current) return;
    const text = ref.current.textContent || '';
    const words = text.trim().split(/\s+/).filter(Boolean).length;
    setWordCount(words);
    setReadingTime(Math.max(1, Math.ceil(words / 200)));
  };

  const emit = (html: string) => {
    lastValue.current = html;
    onChange(html);
  };

  const recordHistory = (html: string) => {
    const atEnd = historyIndexRef.current === historyRef.current.length - 1;
    if (atEnd && historyRef.current[historyIndexRef.current] === html) return;
    historyRef.current = historyRef.current.slice(0, historyIndexRef.current + 1);
    historyRef.current.push(html);
    historyIndexRef.current = historyRef.current.length - 1;
  };

  const commit = () => {
    if (!ref.current) return;
    if (debounceRef.current) {
      window.clearTimeout(debounceRef.current);
      debounceRef.current = null;
    }
    const html = ref.current.innerHTML;
    emit(html);
    recordHistory(html);
    updateWordCount();
  };

  const commitDebounced = () => {
    if (!ref.current) return;
    const html = ref.current.innerHTML;
    emit(html);
    if (debounceRef.current) window.clearTimeout(debounceRef.current);
    debounceRef.current = window.setTimeout(() => {
      recordHistory(html);
      updateWordCount();
    }, 500);
  };

  const applyHistory = (index: number) => {
    const html = historyRef.current[index];
    if (html === undefined || !ref.current) return;
    historyIndexRef.current = index;
    ref.current.innerHTML = html;
    emit(html);
    updateWordCount();
  };

  const undo = () => {
    if (historyIndexRef.current <= 0) return;
    applyHistory(historyIndexRef.current - 1);
  };

  const redo = () => {
    if (historyIndexRef.current >= historyRef.current.length - 1) return;
    applyHistory(historyIndexRef.current + 1);
  };

  const exec = (command: string, arg?: string) => {
    ref.current?.focus();
    document.execCommand(command, false, arg);
    commit();
  };

  const unwrapElement = (el: HTMLElement) => {
    const parent = el.parentNode;
    if (!parent) return;
    while (el.firstChild) parent.insertBefore(el.firstChild, el);
    parent.removeChild(el);
  };

  const toggleHighlight = () => {
    const editor = ref.current;
    const sel = window.getSelection();
    if (!editor || !sel || sel.rangeCount === 0 || sel.isCollapsed) return;
    const range = sel.getRangeAt(0);
    if (!editor.contains(range.commonAncestorContainer)) return;
    const marks = Array.from(editor.querySelectorAll('mark'));
    const intersecting = marks.filter((m) => range.intersectsNode(m));
    if (intersecting.length > 0) {
      intersecting.forEach(unwrapElement);
    } else {
      const mark = document.createElement('mark');
      mark.style.backgroundColor = HIGHLIGHT_COLOR;
      const contents = range.extractContents();
      mark.appendChild(contents);
      range.insertNode(mark);
      const after = document.createRange();
      after.selectNodeContents(mark);
      sel.removeAllRanges();
      sel.addRange(after);
    }
    editor.normalize();
    commit();
  };

  const clearFormatting = () => {
    const editor = ref.current;
    const sel = window.getSelection();
    editor?.focus();
    document.execCommand('removeFormat', false);
    if (editor && sel && sel.rangeCount > 0 && !sel.isCollapsed) {
      const range = sel.getRangeAt(0);
      Array.from(editor.querySelectorAll('mark'))
        .filter((m) => range.intersectsNode(m))
        .forEach(unwrapElement);
      editor.normalize();
    }
    commit();
  };

  const addLink = () => {
    const url = window.prompt('Link URL');
    if (!url) return;
    exec('createLink', url);
  };

  const insertImageAtCursor = 
python3 << 'PYEOF'
with open('src/pages/ArticleEditor.tsx', 'r') as f:
    c = f.read()

# 1. Add new state variables after clipUploadFile
old = "  const [clipUploadFile, setClipUploadFile] = useState<string | null>(null);"
new = old + "\n  const [mediaView, setMediaView] = useState<'list' | 'grid'>('list');\n  const [mediaSearch, setMediaSearch] = useState('');\n  const [dragIndex, setDragIndex] = useState<number | null>(null);\n  const [insertingImage, setInsertingImage] = useState(false);"
assert old in c, "FAIL: clipUploadFile state not found"
c = c.replace(old, new, 1)
print("1. State variables added")

# 2. Replace onClipUpload with uploadSingleClip + onClipUpload + insertImageToBody
old_fn = """  const onClipUpload = async (file: File) => {
    setClipUploading(true);
    setClipUploadFile(file.name);
    try {
      const row = await uploadFile(file);
      const kind: MediaEmbed['kind'] =
        row.kind === 'audio' || row.content_type?.startsWith('audio/') ? 'audio' : 'video';

      // Generate a thumbnail frame for video uploads
      let thumbnail: string | null = null;
      if 
grep -n "wordCount\|onInsertImage\|onDrop" src/components/RichTextEditor.tsx | head -5
grep -n "compact" src/components/MediaPlayer.tsx | head -5
grep -n "uploadSingleClip\|mediaView\|insertImageToBody\|mediaSearch" src/pages/ArticleEditor.tsx | head -10
git add -A && git commit -m "Upgrade article editor: social-media-grade writing and media uploads"
git push origin main
npx vercel --prod --force
Ctrl+C
echo "back to normal"
echo "back to normal"
cd ~/cms-repo
cat > src/components/MediaPlayer.tsx << 'TSEOF'
import { useState } from 'react';
import type { MediaEmbed } from '../lib/types';

export function parseYouTubeId(input: string): string | null {
  const s = input.trim();
  if (!s) return null;
  if (/^[a-zA-Z0-9_-]{11}$/.test(s)) return s;
  try {
    const u = new URL(s.startsWith('http') ? s : `https://${s}`);
    if (u.hostname.includes('youtu.be')) return u.pathname.slice(1).split('/')[0] || null;
    if (u.searchParams.get('v')) return u.searchParams.get('v');
    const shorts = u.pathname.match(/\/shorts\/([a-zA-Z0-9_-]{11})/);
    if (shorts) return shorts[1];
    const embed = u.pathname.match(/\/embed\/([a-zA-Z0-9_-]{11})/);
    if (embed) return embed[1];
  } catch {
    return null;
  }
  return null;
}

export function MediaPlayer({
  item,
  className = '',
  compact = false,
}: {
  item: MediaEmbed;
  className?: string;
  compact?: boolean;
}) {
  if (item.kind === 'youtube' && item.youtube_id) {
    return (
      <div className={`overflow-hidden bg-ink ${className}`}>
        <div className="relative aspect-video w-full">
          <iframe
            title={item.title || 'YouTube video'}
            src={`https://www.youtube.com/embed/${item.youtube_id}`}
            className="absolute inset-0 h-full w-full"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
            allowFullScreen
          />
        </div>
        {!compact && (item.caption || item.credit) && (
          <p className="px-3 py-2 text-sm text-white/80">
            {item.caption}
            {item.credit ? ` · ${item.credit}` : ''}
          </p>
        )}
      </div>
    );
  }
  if (item.kind === 'video') {
    return <VideoThumbnail item={item} className={className} compact={compact} />;
  }
  if (item.kind === 'audio') {
    return (
      <figure className={`border border-line bg-wash ${compact ? 'p-2' : 'p-4'} ${className}`}>
        {!compact && item.title && <p className="mb-2 font-bold text-ink">{item.title}</p>}
        <audio src={item.url} controls className="w-full" />
        {!compact && (item.caption || item.credit) && (
          <figcaption className="mt-2 text-sm text-muted">
            {item.caption}
            {item.credit ? ` · ${item.credit}` : ''}
          </figcaption>
        )}
      </figure>
    );
  }
  return null;
}

function VideoThumbnail({
  item,
  className = '',
  compact = false,
}: {
  item: MediaEmbed;
  className?: string;
  compact?: boolean;
}) {
  const [expanded, setExpanded] = useState(false);
  if (expanded) {
    return (
      <figure className={className}>
        <video src={item.url} controls playsInline className="w-full bg-ink" />
        {(item.caption || item.title) && (
          <figcaption className="mt-1.5 text-sm text-muted">
            {item.title || item.caption}
            {item.credit ? ` · ${item.credit}` : ''}
          </figcaption>
        )}
      </figure>
    );
  }
  return (
    <figure className={className}>
      <button
        type="button"
        onClick={() => setExpanded(true)}
        className="group relative block w-full overflow-hidden bg-ink"
        aria-label={`Play video: ${item.title || item.file_name || 'Video'}`}
      >
        {item.thumbnail ? (
          <img src={item.thumbnail} alt={item.title || ''} className="aspect-video w-full object-cover" />
        ) : (
          <div className="flex aspect-video w-full items-center justify-center bg-ink">
            <span className="text-sm font-bold text-white/60">Video</span>
          </div>
        )}
        <div className="absolute inset-0 bg-black/30 transition-colors group-hover:bg-black/45" />
        <span className="absolute inset-0 flex items-center justify-center">
          <span className={`flex items-center justify-center rounded-full bg-white/90 text-ink shadow-lg transition-transform group-hover:scale-110 ${compact ? 'h-8 w-8' : 'h-12 w-12'}`}>
            <svg width={compact ? 14 : 20} height={compact ? 14 : 20} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path d="M8 5v14l11-7z" />
            </svg>
          </span>
        </span>
        {!compact && item.title && (
          <span className="absolute bottom-0 left-0 right-0 truncate bg-black/60 px-3 py-1.5 text-left text-xs font-bold text-white">
            {item.title}
          </span>
        )}
      </button>
    </figure>
  );
}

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

  const insertImageAtCursor = (url: string, alt = '') => {
    const editor = ref.current;
    if (!editor) return;
    editor.focus();
    const img = document.createElement('img');
    img.src = url; img.alt = alt;
    img.style.maxWidth = '100%'; img.style.height = 'auto';
    img.style.borderRadius = '0.5rem'; img.style.display = 'block'; img.style.margin = '1rem 0';
    editor.appendChild(img);
    const range = document.createRange();
    range.setStartAfter(img); range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges(); sel?.addRange(range);
    commit();
  };

  const handleImageUpload = async (file: File) => {
    if (!onInsertImage) {
      const reader = new FileReader();
      reader.onload = () => insertImageAtCursor(String(reader.result), file.name);
      reader.readAsDataURL(file);
      return;
    }
    insertingImage.current = true;
    try {
      await onInsertImage(file);
    } finally {
      insertingImage.current = false;
    }
  };

  const onFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await handleImageUpload(file);
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    e.preventDefault();
    ref.current?.focus();
    files.forEach((f) => void handleImageUpload(f));
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.currentTarget.classList.add('ring-2', 'ring-navy/40');
    }
  };

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.currentTarget.classList.remove('ring-2', 'ring-navy/40');
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageItem = items.find((i) => i.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    void handleImageUpload(file);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); redo(); }
  };

  const ToolButton = ({ onClick, label: title, children }: { onClick: () => void; label: string; children: React.ReactNode }) => (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-none text-ink hover:bg-navy-tint"
      aria-label={title} title={title}>{children}</button>
  );

  return (
    <div>
      {label && <span className="mb-1.5 block text-sm font-bold text-ink">{label}</span>}
      <div className="border border-line-strong bg-paper focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/20">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-wash px-2 py-1.5">
          <ToolButton onClick={undo} label="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={redo} label="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('bold')} label="Bold"><Bold className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('italic')} label="Italic"><Italic className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('underline')} label="Underline"><Underline className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('strikeThrough')} label="Strikethrough"><Strikethrough className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={toggleHighlight} label="Highlight (click again to remove)"><Highlighter className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('formatBlock', 'h2')} label="Heading"><Heading2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('formatBlock', 'h3')} label="Subheading"><Heading3 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('formatBlock', 'blockquote')} label="Quote"><Quote className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('insertUnorderedList')} label="Bullet list"><List className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('insertOrderedList')} label="Numbered list"><ListOrdered className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          {onInsertImage && (
            <ToolButton onClick={() => fileInputRef.current?.click()} label="Insert image"><ImagePlus className="h-4 w-4" /></ToolButton>
          )}
          <ToolButton onClick={addLink} label="Add link"><LinkIcon className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('unlink')} label="Remove link"><Link2Off className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={clearFormatting} label="Clear formatting"><Eraser className="h-4 w-4" /></ToolButton>
          <span className="ml-2 hidden text-xs text-muted sm:inline">
            {insertingImage.current ? 'Inserting image…' : 'Select text, then pick a tool. Drag or paste images to insert them.'}
          </span>
        </div>
        <div ref={ref} contentEditable suppressContentEditableWarning
          onInput={commitDebounced} onKeyDown={onKeyDown}
          onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave} onPaste={onPaste}
          className={cn(
            'w-full overflow-y-auto px-3.5 py-3 text-base leading-relaxed text-ink outline-none',
            '[&_mark]:bg-amber-200 [&_mark]:px-0.5',
            '[&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:my-2',
            '[&_h3]:text-lg [&_h3]:font-bold [&_h3]:my-2',
            '[&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_blockquote]:italic',
            '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6',
            '[&_a]:text-navy [&_a]:underline',
            '[&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-3'
          )}
          style={{ minHeight }}
          data-placeholder="Write the full story. Use the toolbar to format text. Drag or paste images to include them."
        />
      </div>
      <div className="mt-1 flex items-center justify-between text-[13px] text-muted">
        <span>{hint}</span>
        {wordCount > 0 && (
          <span>{wordCount} {wordCount === 1 ? 'word' : 'words'} · {readingTime} min read</span>
        )}
      </div>
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFileInputChange} />
    </div>
  );
}

  const insertImageAtCursor = (url: string, alt = '') => {
    const editor = ref.current;
    if (!editor) return;
    editor.focus();
    const img = document.createElement('img');
    img.src = url; img.alt = alt;
    img.style.maxWidth = '100%'; img.style.height = 'auto';
    img.style.borderRadius = '0.5rem'; img.style.display = 'block'; img.style.margin = '1rem 0';
    editor.appendChild(img);
    const range = document.createRange();
    range.setStartAfter(img); range.collapse(true);
    const sel = window.getSelection();
    sel?.removeAllRanges(); sel?.addRange(range);
    commit();
  };

  const handleImageUpload = async (file: File) => {
    if (!onInsertImage) {
      const reader = new FileReader();
      reader.onload = () => insertImageAtCursor(String(reader.result), file.name);
      reader.readAsDataURL(file);
      return;
    }
    insertingImage.current = true;
    try {
      await onInsertImage(file);
    } finally {
      insertingImage.current = false;
    }
  };

  const onFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    await handleImageUpload(file);
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    const files = Array.from(e.dataTransfer.files).filter((f) => f.type.startsWith('image/'));
    if (files.length === 0) return;
    e.preventDefault();
    ref.current?.focus();
    files.forEach((f) => void handleImageUpload(f));
  };

  const onDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    if (Array.from(e.dataTransfer.types).includes('Files')) {
      e.preventDefault();
      e.currentTarget.classList.add('ring-2', 'ring-navy/40');
    }
  };

  const onDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.currentTarget.classList.remove('ring-2', 'ring-navy/40');
  };

  const onPaste = (e: React.ClipboardEvent<HTMLDivElement>) => {
    const items = Array.from(e.clipboardData.items);
    const imageItem = items.find((i) => i.type.startsWith('image/'));
    if (!imageItem) return;
    const file = imageItem.getAsFile();
    if (!file) return;
    e.preventDefault();
    void handleImageUpload(file);
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const key = e.key.toLowerCase();
    if (key === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if ((key === 'z' && e.shiftKey) || key === 'y') { e.preventDefault(); redo(); }
  };

  const ToolButton = ({ onClick, label: title, children }: { onClick: () => void; label: string; children: React.ReactNode }) => (
    <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onClick}
      className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-none text-ink hover:bg-navy-tint"
      aria-label={title} title={title}>{children}</button>
  );

  return (
    <div>
      {label && <span className="mb-1.5 block text-sm font-bold text-ink">{label}</span>}
      <div className="border border-line-strong bg-paper focus-within:border-navy focus-within:ring-2 focus-within:ring-navy/20">
        <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-wash px-2 py-1.5">
          <ToolButton onClick={undo} label="Undo (Ctrl+Z)"><Undo2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={redo} label="Redo (Ctrl+Y)"><Redo2 className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('bold')} label="Bold"><Bold className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('italic')} label="Italic"><Italic className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('underline')} label="Underline"><Underline className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('strikeThrough')} label="Strikethrough"><Strikethrough className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={toggleHighlight} label="Highlight (click again to remove)"><Highlighter className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('formatBlock', 'h2')} label="Heading"><Heading2 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('formatBlock', 'h3')} label="Subheading"><Heading3 className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('formatBlock', 'blockquote')} label="Quote"><Quote className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          <ToolButton onClick={() => exec('insertUnorderedList')} label="Bullet list"><List className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('insertOrderedList')} label="Numbered list"><ListOrdered className="h-4 w-4" /></ToolButton>
          <span className="mx-1 h-5 w-px bg-line-strong" />
          {onInsertImage && (
            <ToolButton onClick={() => fileInputRef.current?.click()} label="Insert image"><ImagePlus className="h-4 w-4" /></ToolButton>
          )}
          <ToolButton onClick={addLink} label="Add link"><LinkIcon className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={() => exec('unlink')} label="Remove link"><Link2Off className="h-4 w-4" /></ToolButton>
          <ToolButton onClick={clearFormatting} label="Clear formatting"><Eraser className="h-4 w-4" /></ToolButton>
          <span className="ml-2 hidden text-xs text-muted sm:inline">
            {insertingImage.current ? 'Inserting image…' : 'Select text, then pick a tool. Drag or paste images to insert them.'}
          </span>
        </div>
        <div ref={ref} contentEditable suppressContentEditableWarning
          onInput={commitDebounced} onKeyDown={onKeyDown}
          onDrop={onDrop} onDragOver={onDragOver} onDragLeave={onDragLeave} onPaste={onPaste}
          className={cn(
            'w-full overflow-y-auto px-3.5 py-3 text-base leading-relaxed text-ink outline-none',
            '[&_mark]:bg-amber-200 [&_mark]:px-0.5',
            '[&_h2]:text-xl [&_h2]:font-extrabold [&_h2]:my-2',
            '[&_h3]:text-lg [&_h3]:font-bold [&_h3]:my-2',
            '[&_blockquote]:border-l-4 [&_blockquote]:border-line-strong [&_blockquote]:pl-3 [&_blockquote]:text-muted [&_blockquote]:italic',
            '[&_ul]:list-disc [&_ul]:pl-6 [&_ol]:list-decimal [&_ol]:pl-6',
            '[&_a]:text-navy [&_a]:underline',
            '[&_img]:max-w-full [&_img]:h-auto [&_img]:rounded-lg [&_img]:my-3'
          )}
          style={{ minHeight }}
          data-placeholder="Write the full story. Use the toolbar to format text. Drag or paste images to include them."
        />
      </div>
      <div className="mt-1 flex items-center justify-between text-[13px] text-muted">
        <span>{hint}</span>
        {wordCount > 0 && (
          <span>{wordCount} {wordCount === 1 ? 'word' : 'words'} · {readingTime} min read</span>
        )}
      </div>
      <input ref={fileInputRef} type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={onFileInputChange} />
    </div>
  );
}

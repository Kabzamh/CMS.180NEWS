import { useEffect } from 'react';
import { Inbox, Mail as MailIcon, PenLine, X } from 'lucide-react';
import { fmtDate } from './ui';
import type { MailSummary } from '../lib/mail';

type NewItem = MailSummary['recent'][number];

/**
 * The pop-up window for new mail: what just arrived, with the three things
 * a desk wants to do about it — Read it (opens the reading pop-up on the
 * Mail page), Create a message, or Open Mail and look around. Shown by the
 * mail provider the moment fresh messages land; dismissing is final for
 * that batch (the unread counts keep it honest either way).
 */
export function NewMailDialog({
  items,
  onRead,
  onCreate,
  onOpenMail,
  onDismiss,
}: {
  items: NewItem[];
  onRead: (item: NewItem) => void;
  onCreate: () => void;
  onOpenMail: () => void;
  onDismiss: () => void;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onDismiss();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onDismiss]);

  const one = items.length === 1 ? items[0] : null;
  const title = one
    ? one.kind === 'alert'
      ? 'New alert'
      : `New message from ${one.from}`
    : `${items.length} new in Mail`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/50 p-3 backdrop-blur-sm sm:p-6"
      role="dialog"
      aria-modal="true"
      aria-label="New mail"
      onClick={onDismiss}
    >
      <div
        className="flex max-h-[80vh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-paper shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-line bg-wash px-4 py-3">
          <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-navy text-white">
            <MailIcon className="h-4 w-4" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-bold text-ink">{title}</p>
            <p className="text-xs text-muted">{fmtDate(items[0]?.at ?? null)}</p>
          </div>
          <button
            type="button"
            onClick={onDismiss}
            className="grid h-8 w-8 cursor-pointer place-items-center rounded-lg text-off hover:bg-line hover:text-ink"
            aria-label="Dismiss"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto divide-y divide-line">
          {items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onRead(item)}
              className="flex w-full cursor-pointer items-start gap-3 px-4 py-3 text-left hover:bg-wash"
            >
              <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-tint text-sm font-black text-navy">
                {(item.from || '?').trim().charAt(0).toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-2">
                  <span className="truncate text-sm font-bold text-ink">{item.kind === 'alert' ? '180news alert' : item.from}</span>
                  {item.kind === 'alert' && (
                    <span className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-black uppercase tracking-wide text-amber-700">
                      Alert
                    </span>
                  )}
                </span>
                <span className="mt-0.5 block truncate text-sm text-body">{item.subject || '(no subject)'}</span>
              </span>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-wash px-4 py-3">
          <button
            type="button"
            onClick={onCreate}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg bg-navy px-3.5 text-sm font-bold text-white hover:bg-navy-deep"
          >
            <PenLine className="h-4 w-4" aria-hidden />
            Create
          </button>
          <button
            type="button"
            onClick={onOpenMail}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-lg border border-line bg-paper px-3.5 text-sm font-bold text-ink hover:border-line-strong"
          >
            <Inbox className="h-4 w-4" aria-hidden />
            Open Mail
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="ml-auto h-9 cursor-pointer rounded-lg px-3 text-sm font-bold text-muted hover:text-ink"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
}

import { NEWSROOM_PUBLISHABLE_KEY, NEWSROOM_URL, newsroomClient } from './newsroomReal';
import { resolveHomepageBlocks } from './homepageBlocks';
import { uploadMedia } from './newsroomMedia';

/**
 * Client-side bridge: every /api/* call the CMS makes is resolved here against
 * the Supabase newsroom. Reads and writes both go through SECURITY DEFINER
 * RPCs, which enforce the newsroom role model (owner / editor / writer). The
 * RPCs are the permission boundary, so no client-side write gate is needed.
 */
export async function newsroomReadPreview(
  method: string,
  path: string,
  payload?: unknown,
): Promise<{ status: number; body: unknown }> {
  const url = new URL(path, window.location.origin);
  const rpc = async (name: string, args: Record<string, unknown> = {}) => {
    const result = await newsroomClient().rpc(name, args);
    if (result.error) {
      const code = result.error.code || '';
      const status = code === '40001' ? 409 : code === '42501' ? 403 : code === 'P0002' ? 404 : code === '22023' ? 400 : 500;
      return { status, body: { error: result.error.message } };
    }
    return { status: 200, body: result.data };
  };

  const collection = url.pathname === '/api/sections' ? 'sections'
    : url.pathname === '/api/media' ? 'media'
    : url.pathname === '/api/ads' ? 'ads'
    : url.pathname === '/api/comments' ? 'comments'
    : url.pathname === '/api/team' && (url.searchParams.get('authors') === '1' || url.searchParams.get('resource') === 'authors') ? 'authors'
    : null;

  // --------------------------------------------------------------------- team
  if (url.pathname === '/api/team') {
    if (url.searchParams.get('me') === '1' || url.searchParams.get('resource') === 'me') return rpc('newsroom_me');

    // Desk: audit log, backups, board.
    if (url.searchParams.get('resource') === 'desk') {
      const view = url.searchParams.get('view');
      if (view === 'audit') {
        return rpc('newsroom_audit_list', {
          p_view: view,
          p_who: url.searchParams.get('who') || null,
          p_kind: url.searchParams.get('kind') || null,
          p_day: url.searchParams.get('day') || null,
          p_q: url.searchParams.get('q') || null,
          p_before: url.searchParams.get('before') ? Number(url.searchParams.get('before')) : null,
          p_limit: url.searchParams.get('limit') ? Number(url.searchParams.get('limit')) : 50,
        });
      }
      if (view === 'backups') return rpc('newsroom_backup_list');
      if (view === 'board') return rpc('newsroom_desk_board');
      // POST desk actions (backup, restore_story, backup_stories, backup_link).
      if (method === 'POST') {
        const action = (payload as Record<string, unknown>)?.action as string | undefined;
        if (action === 'backup') return rpc('newsroom_backup_make', { p_kind: (payload as Record<string, unknown>).kind || 'manual' });
        if (action === 'backup_stories') return rpc('newsroom_backup_stories', { p_name: String((payload as Record<string, unknown>).name || '') });
        if (action === 'backup_link') return rpc('newsroom_backup_link', { p_name: String((payload as Record<string, unknown>).name || '') });
        if (action === 'restore_story') return rpc('newsroom_backup_restore', { p_name: String((payload as Record<string, unknown>).name || ''), p_story_id: Number((payload as Record<string, unknown>).id) });
        return { status: 501, body: { error: 'This desk action is not connected.' } };
      }
    }

    // Mail: list, directory, counts, sync.
    if (url.searchParams.get('resource') === 'mail') {
      if (url.searchParams.get('counts') === '1') {
        const r = await rpc('newsroom_mail_counts');
        if (r.status !== 200) return r;
        const unread = Number((r.body as { unread?: unknown } | null)?.unread ?? 0);
        // Answer in the desk's MailSummary shape so the provider can consume it.
        return { status: 200, body: { email: null, counts: { inbox: unread, alerts: 0 }, recent: [] } };
      }
      if (method === 'POST') {
        const action = (payload as Record<string, unknown>)?.action as string | undefined;
        if (action === 'sync') {
          // Call the mail-sync via Vercel serverless proxy to avoid CORS.
          // The proxy forwards to the Supabase mail-sync edge function server-side.
          const syncToken = await newsroomClient().auth.getSession().then((s) => s.data.session?.access_token).catch(() => null);
          const syncResp = await fetch('/api/mail-sync', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: syncToken ? `Bearer ${syncToken}` : '',
            },
            body: JSON.stringify({}),
          });
          const syncData = await syncResp.json().catch(() => ({ ok: false, error: 'Invalid response from proxy' }));
          if (!syncResp.ok || syncData.error) {
            return { status: 500, body: { ok: false, error: syncData.error || 'Sync proxy failed', imported: 0, more: false, account: null } };
          }
          return {
            status: 200,
            body: {
              ok: !!syncData.ok,
              skipped: !!syncData.skipped,
              imported: syncData.imported || 0,
              more: false,
              error: syncData.errors && syncData.errors.length ? syncData.errors.join('; ') : null,
              account: null,
            },
          };
        }
        return { status: 501, body: { error: 'This mail action is not connected.' } };
      }
      return { status: 200, body: { items: [], directory: null } };
    }

    // Team writes (invite, role, password, remove) go to the team edge function.
    if (method !== 'GET') {
      return await teamEdge(method, url.pathname + url.search, payload);
    }

    // Authors read.
    if (collection === 'authors') {
      const result = await rpc('newsroom_collection_read', { p_collection: 'authors' });
      if (result.status !== 200) return result;
      const authors = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
      const articles = await rpc('newsroom_articles_read', { p_id: null });
      const tally = tallyByAuthor(articles.body);
      return { status: 200, body: { authors: authors.map((a) => ({ ...a, stories: tally.get(String(a.name).toLowerCase())?.stories || 0, published: tally.get(String(a.name).toLowerCase())?.published || 0 })) } };
    }

    // Full team list.
    return rpc('newsroom_team_list');
  }

  // ------------------------------------------------------------------- mail
  if (url.pathname === '/api/mail') {
    if (url.searchParams.get('resource') === 'directory') return rpc('newsroom_mail_directory');
    if (url.searchParams.get('counts') === '1') return rpc('newsroom_mail_counts');
    if (method === 'GET') {
      return rpc('newsroom_mail_list', {
        p_box: url.searchParams.get('box') || 'inbox',
        p_q: url.searchParams.get('q') || null,
      });
    }
    const body = (payload || {}) as Record<string, unknown>;
    if (method === 'POST') {
      return rpc('newsroom_mail_save', {
        p_id: body.id ? Number(body.id) : null,
        p_to_email: body.to_email ?? null,
        p_to_name: body.to_name ?? null,
        p_subject: body.subject ?? null,
        p_body: body.body ?? null,
        p_cc_email: body.cc_email ?? null,
        p_draft: body.draft === true,
        p_draft_id: body.draft_id ? Number(body.draft_id) : null,
        p_starred: null,
        p_read: null,
        p_archived: null,
        p_deleted: null,
        p_ids: null,
      });
    }
    if (method === 'PUT') {
      if (Array.isArray(body.ids)) {
        return rpc('newsroom_mail_save', {
          p_id: null, p_to_email: null, p_to_name: null, p_subject: null, p_body: null,
          p_cc_email: null, p_draft: null, p_draft_id: null, p_starred: body.starred ?? null, p_read: body.read ?? null,
          p_archived: body.archived === true, p_deleted: body.deleted === true,
          p_ids: (body.ids as number[]).map(Number),
        });
      }
      return rpc('newsroom_mail_save', {
        p_id: body.id ? Number(body.id) : null,
        p_to_email: body.to_email ?? null,
        p_to_name: body.to_name ?? null,
        p_subject: body.subject ?? null,
        p_body: body.body ?? null,
        p_cc_email: body.cc_email ?? null,
        p_draft: body.draft === true,
        p_draft_id: body.draft_id ? Number(body.draft_id) : null,
        p_starred: body.starred ?? null,
        p_read: body.read ?? null,
        p_archived: body.archived === true,
        p_deleted: body.deleted === true,
        p_ids: null,
      });
    }
    if (method === 'DELETE') {
      return rpc('newsroom_mail_delete', {
        p_id: body.id ? Number(body.id) : null,
        p_ids: Array.isArray(body.ids) ? (body.ids as number[]).map(Number) : null,
      });
    }
  }

  // ------------------------------------------------------------------ notes
  if (url.pathname === '/api/notes') {
    if (method === 'GET') return rpc('newsroom_notes_list', { p_q: url.searchParams.get('q') || null });
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_note_save', { p_id: null, p_title: String(body.title || ''), p_body: String(body.body || ''), p_pinned: false });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_note_save', { p_id: Number(body.id), p_title: String(body.title ?? ''), p_body: String(body.body ?? ''), p_pinned: body.pinned === true });
    }
    if (method === 'DELETE') return rpc('newsroom_note_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // -------------------------------------------------------------- reminders
  if (url.pathname === '/api/reminders') {
    if (method === 'GET') return rpc('newsroom_reminders_list');
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_reminder_save', { p_id: null, p_title: String(body.title || ''), p_note: String(body.note || ''), p_due_at: body.due_at ? new Date(String(body.due_at)).toISOString() : null, p_done: null });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_reminder_save', {
        p_id: Number(body.id),
        p_title: String(body.title ?? ''),
        p_note: String(body.note ?? ''),
        p_due_at: body.due_at ? new Date(String(body.due_at)).toISOString() : null,
        p_done: body.done === true ? true : body.done === false ? false : null,
      });
    }
    if (method === 'DELETE') return rpc('newsroom_reminder_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // ----------------------------------------------------------- notifications
  if (url.pathname === '/api/notifications') {
    if (url.searchParams.get('resource') === 'prefs') {
      if (method === 'GET') return rpc('newsroom_prefs_get');
      if (method === 'PUT') {
        const body = (payload || {}) as Record<string, unknown>;
        return rpc('newsroom_prefs_save', {
          p_email: String(body.email ?? ''),
          p_notify_publish: body.notify_publish === true,
          p_notify_review: body.notify_review === true,
          p_notify_comments: body.notify_comments === true,
          p_notify_schedule: body.notify_schedule === true,
          p_notify_team: body.notify_team === true,
          p_digest: String(body.digest ?? 'instant'),
        });
      }
    }
    if (url.searchParams.get('counts') === '1') return rpc('newsroom_notifications_counts');
    if (method === 'GET') return rpc('newsroom_notifications_list');
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_notification_save', {
        p_id: body.id ? Number(body.id) : null,
        p_read: body.read === true || body.action === 'read_all' ? true : null,
        p_action: (body.action as string) || null,
      });
    }
  }

  // -------------------------------------------------------------- interviews
  if (url.pathname === '/api/interviews') {
    if (method === 'GET') return rpc('newsroom_interviews_list', { p_q: url.searchParams.get('q') || null });
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_interview_save', {
        p_id: null,
        p_title: String(body.title || ''),
        p_guest: String(body.guest || ''),
        p_summary: String(body.summary || ''),
        p_body: String(body.body || ''),
        p_status: String(body.status || 'draft'),
        p_audio_url: body.audio_url ? String(body.audio_url) : null,
      });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_interview_save', {
        p_id: Number(body.id),
        p_title: String(body.title ?? ''),
        p_guest: String(body.guest ?? ''),
        p_summary: String(body.summary ?? ''),
        p_body: String(body.body ?? ''),
        p_status: String(body.status ?? 'draft'),
        p_audio_url: body.audio_url ? String(body.audio_url) : null,
      });
    }
    if (method === 'DELETE') return rpc('newsroom_interview_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // ---------------------------------------------------------- scheduler control
  if (url.pathname === '/api/automations/scheduler') {
    if (method === 'GET') return rpc('newsroom_scheduler_status');
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      if (body.enabled === true) return rpc('newsroom_set_scheduler_enabled', { p_enabled: true });
      if (body.enabled === false) return rpc('newsroom_set_scheduler_enabled', { p_enabled: false });
      return rpc('newsroom_run_scheduler_recorded');
    }
  }

  // -------------------------------------------------------------- automations
  if (url.pathname === '/api/automations') {
    if (method === 'GET') {
      if (url.searchParams.get('scheduler') === '1') return rpc('newsroom_scheduler_status');
      return rpc('newsroom_automations_list');
    }
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_automation_save', {
        p_id: null,
        p_name: String(body.name || ''),
        p_kind: String(body.kind || 'schedule'),
        p_config: (body.config as Record<string, unknown>) || {},
        p_enabled: body.enabled !== false,
      });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_automation_save', {
        p_id: Number(body.id),
        p_name: String(body.name ?? ''),
        p_kind: String(body.kind ?? 'schedule'),
        p_config: (body.config as Record<string, unknown>) || {},
        p_enabled: body.enabled !== false,
      });
    }
    if (method === 'DELETE') return rpc('newsroom_automation_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // -------------------------------------------------------------------- tags
  if (url.pathname === '/api/tags') {
    if (method === 'GET') return rpc('newsroom_tags_list');
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_tag_rename', { p_from: String(body.from || ''), p_to: String(body.to || '') });
    }
    if (method === 'DELETE') return rpc('newsroom_tag_delete', { p_tag: String((payload as Record<string, unknown>).tag || '') });
  }

  // ------------------------------------------------------------- sections
  if (url.pathname === '/api/sections') {
    if (method === 'GET') {
      const result = await rpc('newsroom_collection_read', { p_collection: 'sections' });
      if (result.status !== 200) return result;
      const sections = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
      const articles = await rpc('newsroom_articles_read', { p_id: null });
      const counts = countBySection(articles.body);
      return { status: 200, body: sections.map((s) => ({ ...s, count: counts.get(String(s.slug)) || 0 })) };
    }
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_section_save', { p_id: null, p_label: String(body.label || ''), p_enabled: true, p_slug: slugify(String(body.label || '')), p_sort_order: null, p_action: null, p_ids: null });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      if (body.action === 'reorder') return rpc('newsroom_section_save', { p_id: null, p_label: null, p_enabled: null, p_slug: null, p_sort_order: null, p_action: 'reorder', p_ids: (body.ids as number[]).map(Number) });
      return rpc('newsroom_section_save', {
        p_id: Number(body.id), p_label: body.label ?? null, p_enabled: body.enabled ?? null,
        p_slug: body.slug ?? null, p_sort_order: body.sort_order ?? null, p_action: null, p_ids: null,
      });
    }
    if (method === 'DELETE') return rpc('newsroom_section_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // -------------------------------------------------------------- articles
  if (url.pathname === '/api/articles' && method === 'GET') {
    const id = url.searchParams.get('id');
    if (id !== null && (!/^[1-9][0-9]*$/.test(id) || !Number.isSafeInteger(Number(id)))) return { status: 400, body: { error: 'Invalid story ID.' } };
    const result = await rpc('newsroom_articles_read', { p_id: id === null ? null : Number(id) });
    if (result.status !== 200 || id !== null) return result;
    const all = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
    const counts: Record<string, number> = { total: all.length, draft: 0, review: 0, scheduled: 0, published: 0, hidden: 0 };
    for (const row of all) { const key = String(row.status || ''); if (key in counts) counts[key]++; }
    const status = url.searchParams.get('status');
    const section = url.searchParams.get('section');
    const author = url.searchParams.get('author');
    const search = (url.searchParams.get('q') || '').toLowerCase();
    const items = all.filter((row) => (!status || row.status === status) && (!section || row.section === section) && (!author || String(row.author_id) === author) && (!search || [row.headline, row.summary, row.author_name].some((v) => String(v || '').toLowerCase().includes(search))));
    const limit = Number(url.searchParams.get('limit'));
    return { status: 200, body: { items: limit > 0 ? items.slice(0, limit) : items, counts } };
  }
  if (method === 'POST' && url.pathname === '/api/articles') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400, body: { error: 'Invalid story.' } };
    const patch = { ...(payload as Record<string, unknown>) };
    delete patch.id;
    delete patch.revision;
    return rpc('newsroom_article_save', { p_patch: patch, p_expected_revision: null });
  }
  if (method === 'PUT' && url.pathname === '/api/articles') {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400, body: { error: 'Invalid story.' } };
    const patch = { ...(payload as Record<string, unknown>) };
    const revision = patch.revision;
    delete patch.revision;
    if (!Number.isSafeInteger(patch.id) || Number(patch.id) < 1) return { status: 400, body: { error: 'An existing story ID is required for an update.' } };
    // The desk's editor no longer carries a revision, but the newsroom rejects
    // an update without one — so read the story's current revision first.
    let expected = Number.isSafeInteger(revision) && Number(revision) >= 1 ? Number(revision) : null;
    if (expected === null) {
      const current = await rpc('newsroom_articles_read', { p_id: Number(patch.id) });
      if (current.status !== 200) return current;
      const rev = Number((current.body as Record<string, unknown>).revision);
      if (!Number.isSafeInteger(rev) || rev < 1) return { status: 409, body: { error: 'Reload the story before saving.' } };
      expected = rev;
    }
    return rpc('newsroom_article_save', { p_patch: patch, p_expected_revision: expected });
  }
  if (method === 'DELETE' && url.pathname === '/api/articles') {
    return rpc('newsroom_article_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // --------------------------------------------------------------- comments
  if (url.pathname === '/api/comments') {
    if (url.searchParams.get('counts') === '1') return rpc('newsroom_comments_counts');
    if (method === 'GET') {
      const result = await rpc('newsroom_comments_list');
      if (result.status !== 200) return result;
      const all = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
      const status = url.searchParams.get('status');
      const items = !status || status === 'all' ? all : all.filter((c) => c.status === status);
      return { status: 200, body: { items } };
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_comment_save', { p_id: Number(body.id), p_patch: { status: body.status } });
    }
    if (method === 'DELETE') return rpc('newsroom_comment_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // -------------------------------------------------------------- authors
  if (url.pathname === '/api/team' && (url.searchParams.get('authors') === '1' || url.searchParams.get('resource') === 'authors')) {
    if (method === 'GET') {
      const result = await rpc('newsroom_collection_read', { p_collection: 'authors' });
      if (result.status !== 200) return result;
      const authors = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
      const articles = await rpc('newsroom_articles_read', { p_id: null });
      const tally = tallyByAuthor(articles.body);
      return { status: 200, body: { authors: authors.map((a) => ({ ...a, stories: tally.get(String(a.name).toLowerCase())?.stories || 0, published: tally.get(String(a.name).toLowerCase())?.published || 0 })) } };
    }
    if (method === 'POST') return rpc('newsroom_author_save', { p_id: null, p_patch: (payload || {}) as Record<string, unknown> });
    if (method === 'PUT') return rpc('newsroom_author_save', { p_id: Number((payload as Record<string, unknown>).id), p_patch: (payload as Record<string, unknown>) });
    if (method === 'DELETE') return rpc('newsroom_author_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // ---------------------------------------------------------------- media
  if (url.pathname === '/api/media') {
    if (method === 'GET') {
      const result = await rpc('newsroom_collection_read', { p_collection: 'media' });
      if (result.status !== 200) return result;
      const rows = Array.isArray(result.body) ? result.body as Array<Record<string, unknown>> : [];
      const imageByName = new Map<string, string>();
      for (const r of rows) {
        if (String(r.kind) === 'image' && r.url) {
          imageByName.set(String(r.file_name || ''), String(r.url));
        }
      }
      const enriched = rows.map((r) => {
        if (String(r.kind) === 'video' && r.file_name) {
          const thumb = imageByName.get(`${r.file_name}.jpg`);
          if (thumb) return { ...r, thumbnail: thumb };
        }
        return r;
      });
      return { status: 200, body: enriched };
    }
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      // The desk sends the file itself; the newsroom-media edge function stores
      // it in the shared newsroom's media bucket and registers the row.
      if (body.fileBase64 && body.fileName) {
        try {
          const binary = atob(String(body.fileBase64));
          const bytes = new Uint8Array(binary.length);
          for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
          const file = new File([bytes], String(body.fileName), { type: String(body.contentType || 'application/octet-stream') });
          const asset = await uploadMedia(file);
          return { status: 200, body: asset };
        } catch (e) {
          return { status: 500, body: { error: e instanceof Error ? e.message : 'The upload failed.' } };
        }
      }
      // Otherwise the caller is registering a file that already has a URL.
      // Map camelCase fields from the client to the snake_case RPC expected fields.
      return rpc('newsroom_media_save', {
        p_id: null,
        p_patch: {
          url: (body.url as string) || '',
          file_name: (body.fileName as string) || (body.file_name as string) || '',
          content_type: (body.contentType as string) || (body.content_type as string) || '',
          alt: (body.alt as string) || '',
          kind: (body.kind as string) || 'image',
          size: (body.size as number) ?? null,
        },
      });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_media_save', { p_id: Number(body.id), p_patch: { alt: body.alt ?? '' } });
    }
    if (method === 'DELETE') return rpc('newsroom_media_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // ------------------------------------------------------------------- ads
  if (url.pathname === '/api/ads') {
    if (method === 'GET') return rpc('newsroom_collection_read', { p_collection: 'ads' });
    if (method === 'PUT') {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400, body: { error: 'Invalid advert.' } };
      const { id, revision, ...patch } = payload as Record<string, unknown>;
      if (!Number.isSafeInteger(id) || Number(id) < 1) return { status: 400, body: { error: 'An existing advert ID is required.' } };
      // The desk does not carry a revision; read the advert's current one first.
      let expected = Number.isSafeInteger(revision) && Number(revision) >= 1 ? Number(revision) : null;
      if (expected === null) {
        const current = await rpc('newsroom_collection_read', { p_collection: 'ads' });
        if (current.status !== 200) return current;
        const row = (Array.isArray(current.body) ? current.body : []).find((r) => Number((r as Record<string, unknown>).id) === Number(id)) as Record<string, unknown> | undefined;
        const rev = row ? Number(row.revision) : NaN;
        if (!Number.isSafeInteger(rev) || rev < 1) return { status: 409, body: { error: 'Reload this advert before saving.' } };
        expected = rev;
      }
      return rpc('newsroom_ad_save', { p_id: Number(id), p_patch: patch, p_expected_revision: expected });
    }
    if (method === 'POST') {
      // Every advert in the newsroom is one of the slots on the front page;
      // the desk edits those in place rather than inventing new placements.
      return { status: 501, body: { error: 'Creating adverts is not connected. Use an existing slot.' } };
    }
  }

  // ---------------------------------------------------------------- social
  if (url.pathname === '/api/social/accounts') {
    if (method === 'GET') return rpc('newsroom_social_accounts_read');
    if (method === 'POST') {
      const p = (payload ?? {}) as Record<string, unknown>;
      if (p.action === 'disconnect') return rpc('newsroom_social_account_disconnect', { p_id: Number(p.id) });
      return rpc('newsroom_social_account_save', {
        p_platform: String(p.platform ?? ''),
        p_patch: (p.patch ?? {}) as Record<string, unknown>,
      });
    }
    return { status: 405, body: { error: 'Method not allowed.' } };
  }
  if (url.pathname === '/api/social/posts') {
    if (method === 'GET') return rpc('newsroom_social_posts_read');
    if (method === 'POST') {
      const p = (payload ?? {}) as Record<string, unknown>;
      if (p.action === 'cancel') return rpc('newsroom_social_post_cancel', { p_id: Number(p.id) });
      const ids = Array.isArray(p.account_ids) ? (p.account_ids as unknown[]).map(Number) : [];
      return rpc('newsroom_social_post_create', {
        p_content: String(p.content ?? ''),
        p_link: String(p.link ?? ''),
        p_image_url: String(p.image_url ?? ''),
        p_account_ids: ids,
        p_schedule_at: p.schedule_at ? String(p.schedule_at) : null,
      });
    }
    return { status: 405, body: { error: 'Method not allowed.' } };
  }

  if (url.pathname === '/api/social/autopost') {
    if (method === 'GET') return rpc('newsroom_social_autopost_prefs');
    if (method === 'POST') {
      const p = (payload ?? {}) as Record<string, unknown>;
      return rpc('newsroom_social_autopost_set', { p_enabled: p.enabled === true || p.enabled === 'true' });
    }
    return { status: 405, body: { error: 'Method not allowed.' } };
  }

  // --------------------------------------------------------------- settings
  if (url.pathname === '/api/settings') {
    if (url.searchParams.get('resource') === 'homepage') {
      const [sections, settings, articles] = await Promise.all([
        rpc('newsroom_collection_read', { p_collection: 'sections' }),
        rpc('newsroom_collection_read', { p_collection: 'settings' }),
        rpc('newsroom_articles_read', { p_id: null }),
      ]);
      for (const result of [sections, settings, articles]) if (result.status !== 200) return result;
      if (![sections.body, settings.body, articles.body].every(Array.isArray)) return { status: 502, body: { error: 'Invalid homepage data received.' } };
      const setting = (settings.body as Record<string, unknown>[]).find((row) => row.key === 'homepage');
      const blocks = resolveHomepageBlocks(sections.body as Record<string, unknown>[], settings.body as Record<string, unknown>[], articles.body as Record<string, unknown>[]);
      const revision = setting && Number.isSafeInteger(setting.revision) && Number(setting.revision) >= 1 ? Number(setting.revision) : 1;
      return { status: 200, body: blocks.map((block) => ({ ...block, revision })) };
    }
    if (method === 'GET') {
      const result = await rpc('newsroom_collection_read', { p_collection: 'settings' });
      if (result.status !== 200) return result;
      if (!Array.isArray(result.body)) return { status: 502, body: { error: 'Invalid settings data received.' } };
      const entries = result.body as Array<{ key: string; value: unknown; revision?: number }>;
      return { status: 200, body: { ...Object.fromEntries(entries.map((entry) => [entry.key, entry.value])), _revisions: Object.fromEntries(entries.map((entry) => [entry.key, entry.revision])) } };
    }
    if (method === 'PUT') {
      if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return { status: 400, body: { error: 'Invalid setting.' } };
      const { key, value, revision } = payload as Record<string, unknown>;
      if (!key) return { status: 400, body: { error: 'Missing setting key.' } };
      // Homepage blocks carry a story count for display only; the newsroom
      // accepts just the id and the switch, and recomputes the counts itself.
      let stored = value;
      if (String(key) === 'homepage' && stored && typeof stored === 'object' && !Array.isArray(stored)) {
        const blocks = (stored as Record<string, unknown>).blocks;
        if (Array.isArray(blocks)) {
          stored = {
            blocks: blocks.map((block) =>
              block && typeof block === 'object' && !Array.isArray(block)
                ? { id: (block as Record<string, unknown>).id, enabled: (block as Record<string, unknown>).enabled !== false }
                : block,
            ),
          };
        }
      }
      // The desk does not carry a revision; read the setting's current one first.
      let expected = Number.isSafeInteger(revision) && Number(revision) >= 1 ? Number(revision) : null;
      if (expected === null) {
        const current = await rpc('newsroom_collection_read', { p_collection: 'settings' });
        if (current.status !== 200) return current;
        const row = (Array.isArray(current.body) ? current.body : []).find((r) => (r as Record<string, unknown>).key === String(key)) as Record<string, unknown> | undefined;
        const rev = row ? Number(row.revision) : NaN;
        if (!Number.isSafeInteger(rev) || rev < 1) return { status: 409, body: { error: 'Reload this setting before saving.' } };
        expected = rev;
      }
      const saved = await rpc('newsroom_setting_save', { p_key: String(key), p_value: stored, p_expected_revision: expected });
      if (saved.status !== 200) return saved;
      // The desk expects the whole settings map back, with every revision.
      const all = await rpc('newsroom_collection_read', { p_collection: 'settings' });
      if (all.status !== 200) return all;
      if (!Array.isArray(all.body)) return { status: 502, body: { error: 'Invalid settings data received.' } };
      const entries = all.body as Array<{ key: string; value: unknown; revision?: number }>;
      return {
        status: 200,
        body: {
          ...Object.fromEntries(entries.map((entry) => [entry.key, entry.value])),
          _revisions: Object.fromEntries(entries.map((entry) => [entry.key, entry.revision])),
        },
      };
    }
  }

  // ------------------------------------------------------------- email accts
  if (url.pathname === '/api/email-accounts') {
    if (method === 'GET') return rpc('newsroom_email_accounts_list');
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_email_account_save', {
        p_id: null, p_local_part: String(body.local_part || ''), p_display_name: String(body.display_name || ''),
        p_forward_to_user_id: body.forward_to_user_id ? String(body.forward_to_user_id) : null, p_active: true,
        p_password: body.password ? String(body.password) : null,
      });
    }
    if (method === 'PUT') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_email_account_save', {
        p_id: Number(body.id), p_local_part: body.local_part ?? null, p_display_name: body.display_name ?? null,
        p_forward_to_user_id: body.forward_to_user_id ? String(body.forward_to_user_id) : null,
        p_active: body.active === true ? true : body.active === false ? false : null,
        p_password: body.password ? String(body.password) : null,
      });
    }
    if (method === 'DELETE') return rpc('newsroom_email_account_delete', { p_id: Number((payload as Record<string, unknown>).id) });
  }

  // ------------------------------------------------------------- subscriptions
  if (url.pathname === '/api/subscriptions') {
    if (method === 'GET') return rpc('newsroom_subscriptions_list');
    if (method === 'DELETE') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_subscription_save', {
        p_email: String(body.email || ''), p_status: 'unsubscribe',
      });
    }
  }

  // ----------------------------------------------------------------- reports
  if (url.pathname === '/api/reports') {
    if (method === 'GET') {
      const reportType = url.searchParams.get('type') || 'activity';
      const days = Number(url.searchParams.get('days')) || 7;
      const since = url.searchParams.get('since');
      return rpc('newsroom_report_generate', {
        p_report_type: reportType,
        p_days: days,
        p_since: since || null,
      });
    }
    if (method === 'POST') {
      const body = (payload || {}) as Record<string, unknown>;
      return rpc('newsroom_report_email', {
        p_to_email: String(body.to_email || body.email || ''),
        p_report_type: String(body.report_type || body.type || 'activity'),
        p_days: Number(body.days) || 7,
        p_body: String(body.body || ''),
      });
    }
  }

  // --------------------------------------------------------------- analytics
  if (url.pathname === '/api/dashboard') {
    const days = Number(url.searchParams.get('days')) || 7;
    if (url.searchParams.get('report') === 'analytics') {
      const result = await rpc('newsroom_analytics', { p_days: days });
      if (result.status !== 200) return result;
      const body = (result.body || {}) as Record<string, unknown>;
      const timeline = Array.isArray(body.timeline) ? body.timeline : [];
      // The activity feed renders {title, body, link, created_at}; the RPC
      // returns {summary, actor, kind, at}. Remap to the shape the UI expects.
      return {
        status: 200,
        body: {
          ...body,
          timeline: timeline.map((entry: Record<string, unknown>) => ({
            kind: String(entry.kind || 'update'),
            title: String(entry.summary || ''),
            body: String(entry.actor || ''),
            link: '',
            created_at: String(entry.at || ''),
          })),
        },
      };
    }

    // Main desk summary: assemble the exact shape the dashboard renders —
    // the demo API computed these fields from its local store, so mirror it
    // from the newsroom itself (counts, placements, schedule, crawl, reads).
    const [articlesRes, settingsRes, analyticsRes] = await Promise.all([
      rpc('newsroom_articles_read', { p_id: null }),
      rpc('newsroom_collection_read', { p_collection: 'settings' }),
      rpc('newsroom_analytics', { p_days: 1 }),
    ]);
    if (articlesRes.status !== 200) return articlesRes;
    if (settingsRes.status !== 200) return settingsRes;
    const rows = (Array.isArray(articlesRes.body) ? articlesRes.body : []) as Array<Record<string, unknown>>;
    const entries = (Array.isArray(settingsRes.body) ? settingsRes.body : []) as Array<{ key?: string; value?: unknown }>;
    const analytics = analyticsRes.status === 200 && analyticsRes.body && typeof analyticsRes.body === 'object'
      ? analyticsRes.body as Record<string, unknown>
      : {};
    const daily = (Array.isArray(analytics.daily) ? analytics.daily : []) as Array<Record<string, unknown>>;
    const brief = (a: Record<string, unknown>) => ({
      id: Number(a.id),
      headline: String(a.headline || ''),
      status: String(a.status || 'draft'),
      section: String(a.section || ''),
      placement: String(a.placement || 'none'),
      author_name: String(a.author_name || '180news desk'),
      summary: String(a.summary || ''),
      image_url: String(a.image_url || ''),
      publish_at: a.publish_at == null ? null : String(a.publish_at),
      created_at: a.created_at == null ? null : String(a.created_at),
      updated_at: a.updated_at == null ? null : String(a.updated_at),
    });
    const counts: Record<string, number> = { total: 0, draft: 0, review: 0, scheduled: 0, published: 0, hidden: 0 };
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
    let publishedToday = 0;
    let publishedWeek = 0;
    const published: Array<Record<string, unknown>> = [];
    for (const a of rows) {
      counts.total += 1;
      const status = String(a.status || '');
      if (counts[status] !== undefined) counts[status] += 1;
      if (status !== 'published') continue;
      published.push(a);
      const at = a.publish_at ? Date.parse(String(a.publish_at)) : NaN;
      if (Number.isFinite(at) && at >= startOfToday.getTime()) publishedToday += 1;
      if (Number.isFinite(at) && at >= weekAgo) publishedWeek += 1;
    }
    const byPublishAsc = (x: Record<string, unknown>, y: Record<string, unknown>) =>
      (x.publish_at ? Date.parse(String(x.publish_at)) : 0) - (y.publish_at ? Date.parse(String(y.publish_at)) : 0);
    const lead = published.find((a) => String(a.placement || '') === 'main') || null;
    const headlines = published
      .filter((a) => String(a.placement || '') === 'headline')
      .sort((x, y) => -byPublishAsc(x, y))
      .slice(0, 8);
    const upcoming = rows
      .filter((a) => String(a.status || '') === 'scheduled')
      .sort(byPublishAsc)
      .slice(0, 8);
    const crawlEntry = entries.find((entry) => entry.key === 'crawl');
    const crawlValue = crawlEntry && crawlEntry.value && typeof crawlEntry.value === 'object' && !Array.isArray(crawlEntry.value)
      ? crawlEntry.value as Record<string, unknown>
      : {};
    const crawl = {
      enabled: crawlValue.enabled !== false,
      speed: String(crawlValue.speed || 'normal'),
      message: String(crawlValue.message || ''),
    };
    const todayReads = daily.length ? Number(daily[daily.length - 1].reads) || 0 : 0;
    const yesterdayReads = daily.length > 1 ? Number(daily[daily.length - 2].reads) || 0 : 0;
    return {
      status: 200,
      body: {
        counts,
        publishedToday,
        publishedWeek,
        lead: lead ? brief(lead) : null,
        headlines: headlines.map(brief),
        crawl,
        upcoming: upcoming.map(brief),
        traffic: { today: todayReads, yesterdaySameTime: yesterdayReads },
        recent: rows.slice(0, 10).map(brief),
      },
    };
  }

  // ------------------------------------------------------------------ track
  if (url.pathname === '/api/track' && method === 'POST') {
    const body = (payload || {}) as Record<string, unknown>;
    const articleId = body.article_id ?? body.id;
    return rpc('newsroom_track', {
      p_article_id: articleId ? Number(articleId) : null,
      p_path: String(body.path || body.page_path || ''),
      p_kind: String(body.kind || 'view'),
      p_ad_id: body.ad_id ? Number(body.ad_id) : null,
    });
  }

  // ---------------------------------------------------------------- public
  if (url.pathname === '/api/public') {
    // Public read/write API, answered here from the newsroom with this
    // session — the same resources and shapes the newsroom-public edge
    // function served, but no cross-service hop that dies with the edge
    // runtime (which is how the live-page preview broke). Reads come from
    // the tables (this desk is signed in, so RLS lets it read), writes and
    // the homepage go through the public SECURITY DEFINER RPCs.
    const STORY_KEYS = ['headline', 'summary', 'body', 'section', 'tags', 'image_url', 'image_caption', 'image_credit', 'author_name', 'placement', 'publish_at', 'created_at', 'updated_at'];
    const CLIP_KEYS = ['type', 'kind', 'url', 'youtube_id', 'youtubeId', 'title', 'caption', 'credit', 'slot', 'position', 'width', 'height', 'content_type', 'contentType', 'thumbnail'];
    type Row = { id?: number; key?: string; value?: unknown; data?: Record<string, unknown> };
    const selectKeys = (source: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> =>
      Object.fromEntries(keys.filter((key) => source[key] !== undefined).map((key) => [key, source[key]]));
    const isVisible = (data: Record<string, unknown>): boolean => {
      if (data.status !== 'published') return false;
      if (!data.publish_at) return true;
      const at = Date.parse(String(data.publish_at));
      return Number.isFinite(at) && at <= Date.now();
    };
    type PublicStory = Record<string, unknown> & { id?: number; publish_at?: unknown; created_at?: unknown };
    const publicStory = (row: { id?: number; data?: Record<string, unknown> }): PublicStory => {
      const data = row.data || {};
      const media = Array.isArray(data.media)
        ? data.media
            .filter((clip) => clip && typeof clip === 'object' && !Array.isArray(clip))
            .map((clip) => selectKeys(clip as Record<string, unknown>, CLIP_KEYS))
        : [];
      return { id: row.id, ...selectKeys(data, STORY_KEYS), media, status: 'published' };
    };
    // One page is enough for every resource the public API serves (the edge
    // function paged in batches of 1000; published stories are far below that).
    const listRows = async (table: string): Promise<Row[]> => {
      const { data, error } = await newsroomClient().from(table).select('*').limit(1000);
      if (error) throw new Error('Database unavailable');
      return (data ?? []) as Row[];
    };

    const rawResource = url.searchParams.get('resource');
    const resource = rawResource || 'articles';
    try {
      if (method === 'POST' && resource === 'comment') {
        const body = (payload || {}) as Record<string, unknown>;
        const id = Number(body.id);
        if (!Number.isInteger(id) || id < 1) return { status: 400, body: { error: 'Invalid story id' } };
        return rpc('newsroom_public_comment', { p_article_id: id, p_name: String(body.name || '').trim(), p_body: String(body.body || '').trim() });
      }
      if (method === 'POST' && resource === 'contact') {
        const body = (payload || {}) as Record<string, unknown>;
        return rpc('newsroom_public_contact', { p_name: String(body.name || ''), p_email: String(body.email || ''), p_message: String(body.message || '') });
      }
      if (method !== 'GET') return { status: 405, body: { error: 'Method not allowed' } };

      if (resource === 'view') {
        const id = Number(url.searchParams.get('id'));
        if (!Number.isInteger(id) || id < 1) return { status: 400, body: { error: 'Invalid story id' } };
        const path = url.searchParams.get('path') || '';
        return rpc('newsroom_track', { p_article_id: id, p_path: path || `/story/${id}`, p_kind: 'view' });
      }

      if (resource === 'homepage' || rawResource === null) return rpc('newsroom_public_homepage');

      if (resource === 'articles' || resource === 'article') {
        const articles = (await listRows('newsroom_articles'))
          .filter((row) => row.data && isVisible(row.data))
          .map((row) => publicStory(row));
        articles.sort((a, b) => (Date.parse(String(b.publish_at || b.created_at || '')) || 0) - (Date.parse(String(a.publish_at || a.created_at || '')) || 0));
        // The edge function capped this at 100 for outside partners; the desk's
        // own preview needs every published story (south-africa alone has 102).
        if (resource === 'articles') return { status: 200, body: articles.slice(0, 500) };
        const id = url.searchParams.get('id') || '';
        if (!/^[1-9][0-9]*$/.test(id)) return { status: 400, body: { error: 'Invalid story id' } };
        const found = articles.find((article) => String(article.id) === id);
        return found ? { status: 200, body: found } : { status: 404, body: { error: 'Story not found' } };
      }

      if (resource === 'homepage-layout') {
        const [settingRows, sectionRows] = await Promise.all([listRows('newsroom_settings'), listRows('newsroom_sections')]);
        const value = settingRows.find((row) => row.key === 'homepage')?.value;
        if (!value || typeof value !== 'object' || Array.isArray(value)) return { status: 503, body: { error: 'Invalid homepage settings' } };
        const saved = (value as Record<string, unknown>).blocks;
        if (!Array.isArray(saved)) return { status: 503, body: { error: 'Invalid homepage blocks' } };
        const order = new Map<number, { index: number; enabled: boolean }>();
        for (const [index, item] of saved.entries()) {
          if (!item || typeof item !== 'object' || Array.isArray(item)) return { status: 503, body: { error: 'Invalid homepage block' } };
          const block = item as Record<string, unknown>;
          const blockId = Number(block.id);
          if (!Number.isSafeInteger(blockId) || blockId < 1 || (block.enabled != null && typeof block.enabled !== 'boolean') || order.has(blockId)) {
            return { status: 503, body: { error: 'Invalid homepage block' } };
          }
          order.set(blockId, { index, enabled: block.enabled !== false });
        }
        const blocks = sectionRows
          .map((row, index) => {
            const data = row.data || {};
            const savedBlock = order.get(Number(row.id));
            return {
              slug: data.slug,
              visible: data.enabled !== false && savedBlock?.enabled !== false,
              order: savedBlock?.index ?? Number.MAX_SAFE_INTEGER,
              sort: typeof data.sort_order === 'number' ? data.sort_order : index,
              index,
            };
          })
          .filter((block) => block.visible)
          .sort((a, b) => a.order - b.order || a.sort - b.sort || a.index - b.index);
        if (new Set(blocks.map((block) => block.slug)).size !== blocks.length) return { status: 503, body: { error: 'Duplicate section slug' } };
        return { status: 200, body: blocks.map((block) => block.slug) };
      }

      if (resource === 'sections') {
        const sections = (await listRows('newsroom_sections'))
          .filter((row) => row.data?.enabled !== false)
          .map((row) => ({ id: row.id, ...selectKeys(row.data || {}, ['slug', 'label', 'sort_order']) }));
        return { status: 200, body: sections };
      }

      if (resource === 'authors') {
        const authors = (await listRows('newsroom_authors'))
          .filter((row) => row.data?.active !== false)
          .map((row) => ({ id: row.id, ...selectKeys(row.data || {}, ['name', 'title', 'bio', 'email', 'photo_url']) }));
        return { status: 200, body: authors };
      }

      if (resource === 'ads' || resource === 'config' || resource === 'settings') {
        const settings = Object.fromEntries((await listRows('newsroom_settings')).map((row) => [row.key, row.value]));
        const raw = settings.ads_enabled as boolean | { enabled?: boolean } | null;
        const adsEnabled = raw === true || (!!raw && typeof raw === 'object' && raw.enabled === true);
        if (resource === 'ads') {
          if (!adsEnabled) return { status: 200, body: [] };
          const ads = (await listRows('newsroom_ads'))
            .filter((row) => row.data?.enabled === true)
            .map((row) => ({ id: row.id, ...selectKeys(row.data || {}, ['slot', 'slot_name', 'advertiser', 'link_url', 'image_url', 'position', 'enabled', 'width', 'height']) }));
          return { status: 200, body: ads };
        }
        const rawComments = settings.comments;
        const comments = (rawComments && typeof rawComments === 'object' ? rawComments : {}) as { enabled?: unknown; hold?: unknown };
        const asObject = (value: unknown): Record<string, unknown> =>
          value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
        return {
          status: 200,
          body: {
            site: '180news',
            ads_enabled: adsEnabled,
            // Edge parity for comments, plus the fields the /site pages read:
            // SiteLayout's footer needs contact, the banners read crawl/notice.
            comments: { enabled: comments.enabled === true, hold: comments.hold !== false },
            contact: asObject(settings.contact),
            crawl: settings.crawl ?? null,
            notice: settings.notice ?? null,
            elections_update: settings.elections_update ?? null,
            live_updates: settings.live_updates ?? null,
          },
        };
      }

      if (resource === 'comments') {
        const id = url.searchParams.get('id') || '';
        if (!/^[1-9][0-9]*$/.test(id)) return { status: 400, body: { error: 'Invalid story id' } };
        const story = (await listRows('newsroom_articles')).find((row) => String(row.id) === id && row.data && isVisible(row.data));
        if (!story) return { status: 404, body: { error: 'Story not found' } };
        const comments = (await listRows('newsroom_comments'))
          .filter((row) => row.data?.status === 'approved' && String(row.data?.article_id) === id)
          .map((row) => ({ id: row.id, ...selectKeys(row.data || {}, ['name', 'body', 'created_at']) }));
        return { status: 200, body: comments };
      }

      return { status: 404, body: { error: 'Unknown resource' } };
    } catch (err) {
      return { status: 503, body: { error: 'Feed temporarily unavailable', detail: err instanceof Error ? err.message : String(err) } };
    }
  }

  if (collection) {
    const result = await rpc('newsroom_collection_read', { p_collection: collection });
    if (result.status !== 200) return result;
    if (collection === 'comments') return { status: 200, body: { items: result.body } };
    return result;
  }

  return { status: 501, body: { error: 'This feature is not yet connected to Supabase.' } };
}

/** Team writes go through the newsroom-team edge function (auth admin ops). */
async function teamEdge(method: string, path: string, payload?: unknown): Promise<{ status: number; body: unknown }> {
  const url = new URL(`${NEWSROOM_URL}/functions/v1/newsroom-team`);
  const token = await newsroomClient().auth.getSession().then((s) => s.data.session?.access_token).catch(() => null);
  const response = await fetch(url, {
    method,
    headers: {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
      apikey: NEWSROOM_PUBLISHABLE_KEY,
    },
    body: payload !== undefined ? JSON.stringify(payload) : undefined,
  });
  return { status: response.status, body: await response.json().catch(() => ({})) };
}

function slugify(s: string): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function tallyByAuthor(articles: unknown): Map<string, { stories: number; published: number }> {
  const tally = new Map<string, { stories: number; published: number }>();
  const rows = Array.isArray(articles) ? articles as Array<Record<string, unknown>> : [];
  for (const a of rows) {
    const name = String(a.author_name || '').trim().toLowerCase();
    if (!name) continue;
    const entry = tally.get(name) || { stories: 0, published: 0 };
    entry.stories += 1;
    if (a.status === 'published') entry.published += 1;
    tally.set(name, entry);
  }
  return tally;
}

function countBySection(articles: unknown): Map<string, number> {
  const counts = new Map<string, number>();
  const rows = Array.isArray(articles) ? articles as Array<Record<string, unknown>> : [];
  for (const a of rows) {
    if (a.status !== 'published' || typeof a.section !== 'string') continue;
    if (a.publish_at) {
      const at = Date.parse(String(a.publish_at));
      if (!Number.isFinite(at) || at > Date.now()) continue;
    }
    counts.set(a.section, (counts.get(a.section) || 0) + 1);
  }
  return counts;
}

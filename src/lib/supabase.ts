// Sign-in for the newsroom desk.
//
// The desk talks to the real Supabase newsroom behind cms.180news.co.za when
// it answers: sessions, team roles and every save then live in the shared
// newsroom, which is what the news app reads. When Supabase cannot be reached
// — offline, or an account that only exists here — the browser-local demo
// accounts keep the desk usable, exactly as before.
//
// AuthContext.tsx and googleAuth.ts talk to this object exactly as they would
// the real `@supabase/supabase-js` client, so neither file needed to change.
import type { Session, User } from '@supabase/supabase-js';
import { newsroomClient } from './newsroomReal';
import { getStore, save } from './localStore';

const SESSION_KEY = 'cms180_demo_session_v1';

type Listener = (event: string, session: Session | null) => void;
const listeners = new Set<Listener>();

/** The demo sessions this browser makes up; real ones are Supabase JWTs. */
function isDemoToken(token: string | null | undefined): boolean {
  return !token || token.startsWith('demo-token-');
}

function buildSession(userId: string, email: string): Session {
  const now = Math.floor(Date.now() / 1000);
  const user: Partial<User> = {
    id: userId,
    email,
    app_metadata: {},
    user_metadata: {},
    aud: 'authenticated',
    created_at: new Date().toISOString(),
  };
  const session: Partial<Session> = {
    access_token: `demo-token-${userId}`,
    refresh_token: `demo-refresh-${userId}`,
    token_type: 'bearer',
    expires_in: 60 * 60 * 24 * 7,
    expires_at: now + 60 * 60 * 24 * 7,
    user: user as User,
  };
  return session as Session;
}

function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const session = raw ? (JSON.parse(raw) as Session) : null;
    // The owner@ demo profile is retired: any device still holding its
    // session is signed out of it on the next read, not just refused at login.
    if (session?.user?.email?.toLowerCase() === 'owner@180news.co.za') {
      localStorage.removeItem(SESSION_KEY);
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

function writeSession(session: Session | null) {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

function notify(event: string, session: Session | null) {
  for (const l of listeners) l(event, session);
}

/** The real newsroom client, or null when it cannot even be constructed. */
function newsroom() {
  try {
    return newsroomClient();
  } catch {
    return null;
  }
}

const auth = {
  async getSession() {
    // A real session (kept fresh by supabase-js) comes first; the demo session
    // is what is left when there is no signed-in newsroom account.
    const client = newsroom();
    if (client) {
      try {
        const { data, error } = await client.auth.getSession();
        if (!error && data.session) return { data: { session: data.session }, error: null as { message: string } | null };
      } catch {
        /* newsroom unreachable — fall through to the demo session */
      }
    }
    return { data: { session: readSession() }, error: null as { message: string } | null };
  },

  onAuthStateChange(cb: Listener) {
    listeners.add(cb);
    let unsubscribeReal = () => {};
    const client = newsroom();
    if (client) {
      try {
        const { data } = client.auth.onAuthStateChange((event, session) => cb(event, session));
        unsubscribeReal = data.subscription.unsubscribe;
      } catch {
        /* demo events only */
      }
    }
    return {
      data: {
        subscription: {
          unsubscribe: () => {
            unsubscribeReal();
            listeners.delete(cb);
          },
        },
      },
    };
  },

  async signInWithPassword({ email, password }: { email: string; password: string }) {
    // The shared newsroom first: a real account signs in there, and every save
    // from then on reaches the desk the news app reads.
    const client = newsroom();
    if (client) {
      try {
        const { data, error } = await client.auth.signInWithPassword({ email, password });
        if (!error && data.session) {
          notify('SIGNED_IN', data.session);
          save();
          return { data: { session: data.session, user: data.user }, error: null as { message: string } | null };
        }
      } catch {
        /* newsroom unreachable — the local accounts still work */
      }
    }
    // Browser-local demo accounts: the desk stays usable offline.
    const store = getStore();
    const cleanEmail = email.trim().toLowerCase();
    // The owner@ demo profile is retired: even browsers that still hold it in
    // local storage must not sign in with it.
    if (cleanEmail === 'owner@180news.co.za') {
      return { data: { session: null, user: null }, error: { message: 'This account has been disabled. Sign in with your newsroom account instead.' } };
    }
    const cred = store.authUsers.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!cred || cred.password !== password) {
      return { data: { session: null, user: null }, error: { message: 'Invalid login credentials' } };
    }
    const session = buildSession(cred.user_id, cred.email);
    writeSession(session);
    notify('SIGNED_IN', session);
    return { data: { session, user: session.user }, error: null };
  },

  async signOut() {
    const client = newsroom();
    if (client) {
      try {
        await client.auth.signOut();
      } catch {
        /* nothing to sign out of */
      }
    }
    writeSession(null);
    notify('SIGNED_OUT', null);
    return { error: null };
  },

  async setSession({ access_token, refresh_token }: { access_token: string; refresh_token: string }) {
    // Google sign-in hands over a real Supabase session.
    if (!isDemoToken(access_token)) {
      const client = newsroom();
      if (client) {
        try {
          const { data, error } = await client.auth.setSession({ access_token, refresh_token });
          if (!error && data.session) {
            notify('SIGNED_IN', data.session);
            save();
            return { data: { session: data.session }, error: null as { message: string } | null };
          }
        } catch {
          /* fall through to the demo interpretation below */
        }
      }
      return { data: { session: null }, error: { message: 'Invalid session token' } };
    }
    const userId = access_token.slice('demo-token-'.length);
    const store = getStore();
    const member = userId ? store.team.find((m) => m.user_id === userId) : null;
    if (!member) return { data: { session: null }, error: { message: 'Invalid session token' } };
    const session = buildSession(member.user_id, member.email);
    writeSession(session);
    notify('SIGNED_IN', session);
    save();
    return { data: { session }, error: null };
  },
};

export default { auth };

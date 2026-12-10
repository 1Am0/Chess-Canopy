/**
 * "Connect Lichess": OAuth2 authorization code flow with PKCE, straight from the browser (Lichess accepts any
 * client id; no registration, no server). The only scope asked for is `study:read`, which lets the importer list and
 * download your private and unlisted studies and those shared with you. The token is kept in localStorage and only
 * ever sent to lichess.org; Disconnect revokes it there.
 */
import { useSyncExternalStore } from "react";

export const LICHESS = "https://lichess.org";
export const CLIENT_ID = "chess-canopy";
export const SCOPE = "study:read";
const AUTH_KEY = "chess-canopy:lichess-auth";
const PENDING_KEY = "chess-canopy:lichess-oauth";
const EVENT = "chess-canopy:lichess-auth";

export interface LichessAuth {
  token: string;
  username: string;
  /** ms timestamp; 0 = unknown */
  expiresAt: number;
}

export interface StudyMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  topics: string[];
  /** false: a study you contribute to, owned by someone else */
  mine: boolean;
}

// ---- storage ----

export function getAuth(): LichessAuth | null {
  try {
    const raw = localStorage.getItem(AUTH_KEY);
    if (!raw) return null;
    const a = JSON.parse(raw) as LichessAuth;
    if (!a?.token || !a.username) return null;
    if (a.expiresAt && a.expiresAt < Date.now()) return null;
    return a;
  } catch {
    return null;
  }
}

function setAuth(a: LichessAuth | null) {
  try {
    if (a) localStorage.setItem(AUTH_KEY, JSON.stringify(a));
    else localStorage.removeItem(AUTH_KEY);
  } catch {
    /* storage unavailable: the session just won't be remembered */
  }
  cached = undefined;
  window.dispatchEvent(new Event(EVENT));
}

let cached: LichessAuth | null | undefined;
function snapshot(): LichessAuth | null {
  if (cached === undefined) cached = getAuth();
  return cached;
}
function subscribe(cb: () => void) {
  const on = (e: Event) => {
    if (e instanceof StorageEvent && e.key !== null && e.key !== AUTH_KEY) return;
    cached = undefined;
    cb();
  };
  window.addEventListener(EVENT, on);
  window.addEventListener("storage", on);
  return () => {
    window.removeEventListener(EVENT, on);
    window.removeEventListener("storage", on);
  };
}

/** The connected Lichess account, if any (re-renders on connect / disconnect, also from other tabs). */
export function useLichessAuth(): LichessAuth | null {
  return useSyncExternalStore(subscribe, snapshot, () => null);
}

// ---- PKCE ----

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function randomString(bytes = 32): string {
  const a = new Uint8Array(bytes);
  crypto.getRandomValues(a);
  return base64url(a);
}

export async function challengeOf(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return base64url(new Uint8Array(digest));
}

/** Where Lichess sends the user back: this page, without query or hash. */
export function redirectUri(): string {
  return `${window.location.origin}${window.location.pathname}`;
}

/** Send the browser to Lichess's approval page. */
export async function startLogin(): Promise<void> {
  const verifier = randomString(48);
  const state = randomString(16);
  const redirect = redirectUri();
  sessionStorage.setItem(PENDING_KEY, JSON.stringify({ verifier, state, redirect }));
  const q = new URLSearchParams({
    response_type: "code",
    client_id: CLIENT_ID,
    redirect_uri: redirect,
    code_challenge_method: "S256",
    code_challenge: await challengeOf(verifier),
    scope: SCOPE,
    state,
  });
  window.location.assign(`${LICHESS}/oauth?${q}`);
}

/**
 * On the way back from Lichess: if the address carries an OAuth answer for a login this tab started, exchange the
 * code for a token, look up the username and remember both. Returns null when there was nothing to finish, else
 * the outcome. Cleans the address either way.
 */
export async function finishLogin(fetchImpl: typeof fetch = fetch): Promise<{ ok: true; username: string } | { ok: false; error: string } | null> {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const error = params.get("error");
  const state = params.get("state");
  if (!state || (!code && !error)) return null;
  const pendingRaw = sessionStorage.getItem(PENDING_KEY);
  if (!pendingRaw) return null;
  sessionStorage.removeItem(PENDING_KEY);
  // drop ?code=&state= from the address so a reload does not try again
  for (const k of ["code", "state", "error", "error_description"]) params.delete(k);
  const rest = params.toString();
  window.history.replaceState(window.history.state, "", `${window.location.pathname}${rest ? `?${rest}` : ""}${window.location.hash}`);

  const pending = JSON.parse(pendingRaw) as { verifier: string; state: string; redirect: string };
  if (state !== pending.state) return { ok: false, error: "The Lichess sign-in did not match this page. Please try again." };
  if (error) return { ok: false, error: error === "access_denied" ? "Lichess access was not granted." : "Lichess sign-in failed. Please try again." };
  try {
    const res = await fetchImpl(`${LICHESS}/api/token`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ grant_type: "authorization_code", code: code!, code_verifier: pending.verifier, redirect_uri: pending.redirect, client_id: CLIENT_ID }),
    });
    if (!res.ok) return { ok: false, error: "Lichess did not accept the sign-in. Please try again." };
    const body = (await res.json()) as { access_token?: string; expires_in?: number };
    if (!body.access_token) return { ok: false, error: "Lichess did not return an access token." };
    const username = await fetchUsername(body.access_token, fetchImpl);
    setAuth({ token: body.access_token, username, expiresAt: body.expires_in ? Date.now() + body.expires_in * 1000 : 0 });
    return { ok: true, username };
  } catch {
    return { ok: false, error: "Could not reach Lichess to finish signing in." };
  }
}

async function fetchUsername(token: string, fetchImpl: typeof fetch): Promise<string> {
  const res = await fetchImpl(`${LICHESS}/api/account`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`account ${res.status}`);
  const body = (await res.json()) as { username?: string; id?: string };
  const name = body.username ?? body.id;
  if (!name) throw new Error("no username");
  return name;
}

/** Use a personal access token (created on lichess.org with "Read private studies"). Throws when Lichess rejects it. */
export async function connectWithToken(token: string, fetchImpl: typeof fetch = fetch): Promise<string> {
  const t = token.trim();
  if (!t) throw new Error("Paste a token first.");
  let username: string;
  try {
    username = await fetchUsername(t, fetchImpl);
  } catch {
    throw new Error("Lichess did not accept that token.");
  }
  setAuth({ token: t, username, expiresAt: 0 });
  return username;
}

/** Forget the token here and revoke it on Lichess (best effort). */
export async function disconnect(fetchImpl: typeof fetch = fetch): Promise<void> {
  const a = getAuth();
  setAuth(null);
  if (!a) return;
  try {
    await fetchImpl(`${LICHESS}/api/token`, { method: "DELETE", headers: { Authorization: `Bearer ${a.token}` } });
  } catch {
    /* the token stays valid on Lichess until revoked there */
  }
}

// ---- studies ----

export function parseNdjson<T>(text: string): T[] {
  const out: T[] = [];
  for (const line of text.split("\n")) {
    const l = line.trim();
    if (!l) continue;
    try {
      out.push(JSON.parse(l) as T);
    } catch {
      /* skip a broken line */
    }
  }
  return out;
}

/** Your studies (all visibilities) and the ones you contribute to, newest first. A 401 disconnects. */
export async function listStudies(auth: LichessAuth, signal?: AbortSignal, fetchImpl: typeof fetch = fetch): Promise<StudyMeta[]> {
  const headers = { Authorization: `Bearer ${auth.token}`, Accept: "application/x-ndjson" };
  const get = async (url: string) => {
    const res = await fetchImpl(url, { headers, signal });
    if (res.status === 401) {
      setAuth(null);
      throw new Error("Your Lichess connection has expired. Connect again.");
    }
    if (!res.ok) throw new Error(`Lichess answered with an error (${res.status}).`);
    return parseNdjson<Omit<StudyMeta, "mine">>(await res.text());
  };
  const [mine, shared] = await Promise.all([
    get(`${LICHESS}/api/study/by/${encodeURIComponent(auth.username)}?topics=true`),
    get(`${LICHESS}/api/study/member?topics=true`).catch(() => []),
  ]);
  const seen = new Set<string>();
  const out: StudyMeta[] = [];
  for (const [list, own] of [[mine, true], [shared, false]] as const) {
    for (const s of list) {
      if (!s?.id || seen.has(s.id)) continue;
      seen.add(s.id);
      out.push({ id: s.id, name: s.name || "Untitled study", createdAt: s.createdAt ?? 0, updatedAt: s.updatedAt ?? 0, topics: Array.isArray(s.topics) ? s.topics : [], mine: own });
    }
  }
  return out.sort((a, b) => b.updatedAt - a.updatedAt);
}

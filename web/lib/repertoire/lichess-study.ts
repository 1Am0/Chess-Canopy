/**
 * Import from a Lichess study link: https://lichess.org/study/{studyId} (every chapter) or
 * https://lichess.org/study/{studyId}/{chapterId} (one chapter). Uses Lichess's public PGN export, which needs no
 * account for public and unlisted studies; private ones need a `study:read` token (see lichess-auth.ts).
 */
export interface StudyRef {
  studyId: string;
  chapterId: string | null;
}

/** The study (and chapter) a link or bare id points at, or null. */
export function parseStudyUrl(input: string): StudyRef | null {
  const s = input.trim();
  const m = /(?:^|lichess\.org\/study\/)([A-Za-z0-9]{8})(?:\/([A-Za-z0-9]{8}))?(?:[/?#].*)?$/.exec(s);
  if (!m) return null;
  if (!s.includes("lichess.org") && s.length !== 8) return null;
  return { studyId: m[1], chapterId: m[2] ?? null };
}

export function studyPgnUrl(ref: StudyRef): string {
  const path = ref.chapterId ? `${ref.studyId}/${ref.chapterId}` : ref.studyId;
  return `https://lichess.org/api/study/${path}.pgn?comments=true&variations=true&clocks=false&orientation=true`;
}

export class StudyFetchError extends Error {}

/** Download the study's PGN. Throws StudyFetchError with a message for people. */
export async function fetchStudyPgn(ref: StudyRef, signal?: AbortSignal, fetchImpl: typeof fetch = fetch, token?: string | null): Promise<string> {
  let res: Response;
  try {
    const headers: Record<string, string> = { Accept: "application/x-chess-pgn" };
    if (token) headers.Authorization = `Bearer ${token}`;
    res = await fetchImpl(studyPgnUrl(ref), { signal, headers });
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    throw new StudyFetchError("Could not reach Lichess. Check your connection and try again.");
  }
  if (res.status === 404 || res.status === 403 || res.status === 401) {
    throw new StudyFetchError(
      token
        ? "Lichess did not share this study with your account. Check the link, or ask its owner to add you as a member."
        : "This study is private. Connect your Lichess account to import it, or make it unlisted.",
    );
  }
  if (res.status === 429) throw new StudyFetchError("Lichess is rate-limiting requests. Wait a minute and try again.");
  if (!res.ok) throw new StudyFetchError(`Lichess answered with an error (${res.status}). Try again later.`);
  const text = await res.text();
  if (!text.trim()) throw new StudyFetchError("The study is empty.");
  return text;
}

import type { Note, NoteQuery, Project } from '../shared/types.js';

/** Fields searched, in priority order. Title hits outrank body hits. */
const SEARCH_FIELDS: Array<{ field: keyof Note; weight: number }> = [
  { field: 'title', weight: 8 },
  { field: 'nextAction', weight: 4 },
  { field: 'body', weight: 3 },
  { field: 'ticket', weight: 2 },
  { field: 'branch', weight: 2 },
  { field: 'filePath', weight: 2 },
  { field: 'url', weight: 1 },
];

const PHRASE_TITLE_BONUS = 6;

export function tokenizeQuery(q: string | undefined | null): string[] {
  if (!q) return [];
  const tokens = q.toLowerCase().split(/\s+/).filter(Boolean);
  return tokens.slice(0, 16);
}

function normalizePhrase(q: string): string {
  return q.trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Filter notes by project, note type and archived state, then rank matches for
 * a free-text query. Every query term must match at least one searched field
 * (AND semantics); ranking weights title matches above body matches.
 */
export function filterAndRankNotes(
  notes: readonly Note[],
  projects: readonly Project[],
  query: NoteQuery,
): Note[] {
  const archivedProjectIds = new Set(projects.filter((p) => p.archived).map((p) => p.id));
  const terms = tokenizeQuery(query.q);
  const phrase = normalizePhrase(query.q ?? '');
  const wantProject = query.projectId?.trim() || null;
  const wantType = query.type ?? null;

  const scored: Array<{ note: Note; score: number }> = [];

  for (const note of notes) {
    if (!query.includeArchived && archivedProjectIds.has(note.projectId)) continue;
    if (wantProject && note.projectId !== wantProject) continue;
    if (wantType && note.type !== wantType) continue;

    let score = 0;
    let matchedAllTerms = true;

    for (const term of terms) {
      let termScore = 0;
      for (const { field, weight } of SEARCH_FIELDS) {
        const value = note[field];
        if (typeof value === 'string' && value.toLowerCase().includes(term)) {
          termScore += weight;
        }
      }
      if (termScore === 0) {
        matchedAllTerms = false;
        break;
      }
      score += termScore;
    }

    if (!matchedAllTerms) continue;

    if (terms.length > 1 && note.title.toLowerCase().includes(phrase)) {
      score += PHRASE_TITLE_BONUS;
    }

    scored.push({ note, score });
  }

  scored.sort(
    (a, b) =>
      b.score - a.score ||
      b.note.updatedAt.localeCompare(a.note.updatedAt) ||
      a.note.id.localeCompare(b.note.id),
  );

  return scored.map((entry) => entry.note);
}

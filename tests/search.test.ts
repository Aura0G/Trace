import { describe, expect, it } from 'vitest';
import { filterAndRankNotes, tokenizeQuery } from '../server/search.js';
import { emptyData, seedData, TraceStore } from '../server/store.js';
import type { Note, Project } from '../shared/types.js';

function buildFixture() {
  const projects: Project[] = [
    { id: 'p_alpha', name: 'Alpha', description: null, repository: null, archived: false, archivedAt: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'p_beta', name: 'Beta', description: null, repository: null, archived: false, archivedAt: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' },
    { id: 'p_old', name: 'Old', description: null, repository: null, archived: true, archivedAt: '2026-02-01T00:00:00.000Z', createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-02-01T00:00:00.000Z' },
  ];

  let counter = 0;
  const note = (partial: Partial<Note> & Pick<Note, 'projectId' | 'title' | 'body'>): Note => {
    counter += 1;
    const stamp = new Date(Date.UTC(2026, 3, 1, 0, counter)).toISOString();
    return {
      id: `n_${counter}`,
      type: 'decision',
      branch: null,
      ticket: null,
      filePath: null,
      url: null,
      nextAction: null,
      createdAt: stamp,
      updatedAt: stamp,
      ...partial,
    };
  };

  const notes: Note[] = [
    note({ projectId: 'p_alpha', title: 'Streaming export rows', body: 'Peak memory stays flat because rows stream into the writer.', type: 'decision', ticket: 'HARB-482', branch: 'feat/streaming-export' }),
    note({ projectId: 'p_alpha', title: 'Nightly export stalled', body: 'Backpressure: await drain before pushing more rows.', type: 'debugging', filePath: 'src/export/csvWriter.ts' }),
    note({ projectId: 'p_alpha', title: 'Fixture database setup', body: 'Run make fixture-db then the export script.', type: 'setup' }),
    note({ projectId: 'p_beta', title: 'Cache keys carry a version', body: 'Versioned keys avoid blocking deletes on startup.', type: 'decision' }),
    note({ projectId: 'p_beta', title: 'Queue compaction', body: 'Measure queue growth before adding compaction.', type: 'follow-up', nextAction: 'Measure the queue after 48 hours offline.' }),
    note({ projectId: 'p_old', title: 'Retired export decision', body: 'Old export path kept for reference.', type: 'decision' }),
  ];

  return { projects, notes };
}

describe('tokenizeQuery', () => {
  it('lowercases, splits on whitespace and drops empty tokens', () => {
    expect(tokenizeQuery('  Export   STALLED ')).toEqual(['export', 'stalled']);
    expect(tokenizeQuery('')).toEqual([]);
    expect(tokenizeQuery(undefined)).toEqual([]);
    expect(tokenizeQuery(null)).toEqual([]);
  });
});

describe('filterAndRankNotes', () => {
  const { projects, notes } = buildFixture();
  const ids = (result: Note[]) => result.map((n) => n.id);

  it('returns active notes newest-first with no query', () => {
    const result = filterAndRankNotes(notes, projects, {});
    expect(ids(result)).toEqual(['n_5', 'n_4', 'n_3', 'n_2', 'n_1']);
  });

  it('matches query terms in titles', () => {
    const result = filterAndRankNotes(notes, projects, { q: 'stalled' });
    expect(ids(result)).toEqual(['n_2']);
  });

  it('matches query terms in note body content', () => {
    const result = filterAndRankNotes(notes, projects, { q: 'backpressure' });
    expect(ids(result)).toEqual(['n_2']);

    const bodyOnly = filterAndRankNotes(notes, projects, { q: 'blocking deletes' });
    expect(ids(bodyOnly)).toEqual(['n_4']);
  });

  it('is case-insensitive', () => {
    expect(ids(filterAndRankNotes(notes, projects, { q: 'STREAMING' }))).toEqual(['n_1']);
    // Title hits tie on score and fall back to newest-first: n_2 was updated after n_1.
    expect(ids(filterAndRankNotes(notes, projects, { q: 'Export' }))).toEqual(['n_2', 'n_1', 'n_3']);
  });

  it('requires every term to match somewhere (AND semantics)', () => {
    expect(ids(filterAndRankNotes(notes, projects, { q: 'export stalled' }))).toEqual(['n_2']);
    // 'stream' is only in n_1, 'stalled' only in n_2 — no single note has both.
    expect(ids(filterAndRankNotes(notes, projects, { q: 'stream stalled' }))).toEqual([]);
    // n_2 carries 'stalled' in its title and 'rows' in its body.
    expect(ids(filterAndRankNotes(notes, projects, { q: 'rows stalled' }))).toEqual(['n_2']);
    expect(ids(filterAndRankNotes(notes, projects, { q: 'stream compaction' }))).toEqual([]);
    expect(ids(filterAndRankNotes(notes, projects, { q: 'zebra' }))).toEqual([]);
  });

  it('also searches recorded context such as ticket, branch, file path and next action', () => {
    expect(ids(filterAndRankNotes(notes, projects, { q: 'HARB-482' }))).toEqual(['n_1']);
    expect(ids(filterAndRankNotes(notes, projects, { q: 'feat/streaming-export' }))).toEqual(['n_1']);
    expect(ids(filterAndRankNotes(notes, projects, { q: 'csvWriter' }))).toEqual(['n_2']);
    expect(ids(filterAndRankNotes(notes, projects, { q: '48 hours' }))).toEqual(['n_5']);
  });

  it('ranks title hits above body-only hits', () => {
    // "export" appears in n_1's title, n_2's title and n_3's body... n_1 and n_2 tie on title,
    // while n_3 only matches in its body.
    const result = filterAndRankNotes(notes, projects, { q: 'export' });
    expect(ids(result).slice(0, 2).sort()).toEqual(['n_1', 'n_2']);
    expect(ids(result)[2]).toBe('n_3');
  });

  it('filters by project', () => {
    expect(ids(filterAndRankNotes(notes, projects, { projectId: 'p_beta' }))).toEqual(['n_5', 'n_4']);
    expect(ids(filterAndRankNotes(notes, projects, { projectId: 'p_beta', q: 'export' }))).toEqual([]);
    expect(ids(filterAndRankNotes(notes, projects, { projectId: 'p_alpha', q: 'export' }))).toEqual(['n_2', 'n_1', 'n_3']);
  });

  it('filters by note type', () => {
    expect(ids(filterAndRankNotes(notes, projects, { type: 'debugging' }))).toEqual(['n_2']);
    expect(ids(filterAndRankNotes(notes, projects, { type: 'decision' }))).toEqual(['n_4', 'n_1']);
    expect(ids(filterAndRankNotes(notes, projects, { type: 'setup' }))).toEqual(['n_3']);
    expect(ids(filterAndRankNotes(notes, projects, { type: 'follow-up' }))).toEqual(['n_5']);
  });

  it('combines query, project and type filters', () => {
    expect(ids(filterAndRankNotes(notes, projects, { q: 'export', projectId: 'p_alpha', type: 'setup' }))).toEqual(['n_3']);
    expect(ids(filterAndRankNotes(notes, projects, { q: 'export', projectId: 'p_beta', type: 'setup' }))).toEqual([]);
    expect(ids(filterAndRankNotes(notes, projects, { projectId: 'p_alpha', type: 'debugging' }))).toEqual(['n_2']);
  });

  it('hides notes from archived projects unless includeArchived is set', () => {
    expect(ids(filterAndRankNotes(notes, projects, { q: 'retired' }))).toEqual([]);
    expect(ids(filterAndRankNotes(notes, projects, { includeArchived: true, q: 'retired' }))).toEqual(['n_6']);
    expect(ids(filterAndRankNotes(notes, projects, { includeArchived: true, projectId: 'p_old' }))).toEqual(['n_6']);
    expect(ids(filterAndRankNotes(notes, projects, { projectId: 'p_old' }))).toEqual([]);
  });
});

describe('search over the seeded demo data', () => {
  it('finds demo notes by title and body and respects filters', () => {
    const store = new TraceStore({ filePath: null, seed: seedData(Date.parse('2026-06-01T12:00:00.000Z')) });

    const titleHit = store.listNotes({ q: 'stalled' });
    expect(titleHit.notes.map((n) => n.title)).toEqual(['Nightly export stalled after ~12k rows']);

    const phraseHit = store.listNotes({ q: 'backpressure' });
    expect(phraseHit.notes.map((n) => n.id)).toEqual(['nte_harbor_backpressure', 'nte_harbor_fixture']);

    const bodyHit = store.listNotes({ q: 'IndexedDB' });
    expect(bodyHit.notes.map((n) => n.id)).toEqual(['nte_kestrel_keys']);

    const harborOnly = store.listNotes({ q: 'export', projectId: 'prj_harborline' });
    expect(harborOnly.total).toBeGreaterThan(0);
    expect(harborOnly.notes.every((n) => n.projectId === 'prj_harborline')).toBe(true);

    const followUps = store.listNotes({ type: 'follow-up' });
    expect(followUps.total).toBe(2);
    expect(followUps.notes.every((n) => n.type === 'follow-up')).toBe(true);

    // Archived "Tally Legacy" notes stay out of default search.
    expect(store.listNotes({ q: 'invoicing' }).total).toBe(0);
    expect(store.listNotes({ q: 'invoicing', includeArchived: true }).total).toBeGreaterThan(0);

    // Limit slices results but reports the full total.
    const limited = store.listNotes({ limit: 2 });
    expect(limited.notes).toHaveLength(2);
    expect(limited.total).toBe(8);
  });

  it('starts empty when no seed is supplied', () => {
    const store = new TraceStore({ filePath: null, seed: emptyData() });
    expect(store.listNotes().total).toBe(0);
    expect(store.listProjects()).toEqual([]);
    expect(store.resume()).toEqual({ recent: [], followUps: [], projects: [] });
  });
});

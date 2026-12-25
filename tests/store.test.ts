import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { TraceStore, ValidationError, NotFoundError, emptyData, seedData } from '../server/store.js';
import { NOTE_TYPE_LABELS, isOpenFollowUp, type Project, type ProjectSummary } from '../shared/types.js';

function freshStore(): TraceStore {
  return new TraceStore({ filePath: null, seed: emptyData() });
}

function makeProject(store: TraceStore, name = 'Harborline'): Project {
  return store.createProject({ name });
}

describe('projects', () => {
  it('creates a project with only a name', () => {
    const store = freshStore();
    const project = store.createProject({ name: '  Harborline  ' });
    expect(project.name).toBe('Harborline');
    expect(project.description).toBeNull();
    expect(project.repository).toBeNull();
    expect(project.archived).toBe(false);
    expect(project.createdAt).toBe(project.updatedAt);

    const summary = store.getProject(project.id);
    expect(summary.noteCount).toBe(0);
    expect(summary.followUpCount).toBe(0);
  });

  it('normalizes blank optional fields to null and rejects empty names', () => {
    const store = freshStore();
    const project = store.createProject({ name: 'Kestrel', description: '   ', repository: '' });
    expect(project.description).toBeNull();
    expect(project.repository).toBeNull();

    expect(() => store.createProject({ name: '   ' })).toThrow(ValidationError);
    expect(() => store.createProject({})).toThrow(/required/i);
    expect(() => store.createProject({ name: 'x'.repeat(121) })).toThrow(/120 characters/);
    expect(() => store.createProject('nope')).toThrow(ValidationError);
  });

  it('edits name, description and repository and bumps updatedAt', () => {
    const store = freshStore();
    const project = store.createProject({ name: 'Harborline' });
    const updated = store.updateProject(project.id, {
      name: 'Harborline Export',
      description: 'Nightly statement export service.',
      repository: 'harbor-internal/harborline',
    });
    expect(updated.name).toBe('Harborline Export');
    expect(updated.description).toBe('Nightly statement export service.');
    expect(updated.repository).toBe('harbor-internal/harborline');
    expect(updated.updatedAt > project.updatedAt).toBe(true);
    expect(updated.createdAt).toBe(project.createdAt);

    // A no-op patch does not move the timestamp.
    const same = store.updateProject(project.id, { name: 'Harborline Export' });
    expect(same.updatedAt).toBe(updated.updatedAt);

    // Clearing an optional field works.
    const cleared = store.updateProject(project.id, { description: null });
    expect(cleared.description).toBeNull();
  });

  it('archives a project without touching its notes, and restores it', () => {
    const store = freshStore();
    const project = makeProject(store);
    const note = store.createNote({ projectId: project.id, title: 'Streaming decision', body: 'Streams keep memory flat.' });

    const archived = store.archiveProject(project.id);
    expect(archived.archived).toBe(true);
    expect(archived.archivedAt).toBeTruthy();

    // Notes survive archiving and are still readable directly.
    expect(store.getNote(note.id).title).toBe('Streaming decision');
    expect(store.getProject(project.id).noteCount).toBe(1);

    // Default project list hides the archive; archived notes drop out of search and resume.
    expect(store.listProjects().map((p) => p.id)).toEqual([]);
    expect(store.listProjects({ includeArchived: true }).map((p) => p.id)).toEqual([project.id]);
    expect(store.listNotes().total).toBe(0);
    expect(store.listNotes({ includeArchived: true }).total).toBe(1);
    expect(store.resume().recent).toHaveLength(0);
    expect(store.resume().projects).toHaveLength(0);

    // Archiving again is a no-op, not an error.
    expect(store.archiveProject(project.id).updatedAt).toBe(archived.updatedAt);

    const restored = store.restoreProject(project.id);
    expect(restored.archived).toBe(false);
    expect(restored.archivedAt).toBeNull();
    expect(store.listNotes().total).toBe(1);
    expect(store.resume().recent).toHaveLength(1);
  });

  it('refuses to attach notes to an archived project', () => {
    const store = freshStore();
    const project = makeProject(store);
    store.archiveProject(project.id);
    expect(() => store.createNote({ projectId: project.id, title: 'Late note', body: 'Body' })).toThrow(/archived/i);
  });

  it('throws NotFoundError for unknown projects', () => {
    const store = freshStore();
    expect(() => store.getProject('prj_missing')).toThrow(NotFoundError);
    expect(() => store.updateProject('prj_missing', { name: 'x' })).toThrow(NotFoundError);
    expect(() => store.archiveProject('prj_missing')).toThrow(NotFoundError);
  });
});

describe('notes', () => {
  it('saves a note with only project, title and body', () => {
    const store = freshStore();
    const project = makeProject(store);
    const note = store.createNote({ projectId: project.id, title: 'Memory ceiling', body: 'Why rows stream.' });

    expect(note.projectId).toBe(project.id);
    expect(note.title).toBe('Memory ceiling');
    expect(note.body).toBe('Why rows stream.');
    expect(note.type).toBe('decision');
    expect(note.branch).toBeNull();
    expect(note.ticket).toBeNull();
    expect(note.filePath).toBeNull();
    expect(note.url).toBeNull();
    expect(note.nextAction).toBeNull();
    expect(note.createdAt).toBe(note.updatedAt);
    expect(store.getNote(note.id)).toEqual(note);
  });

  it('keeps optional context when supplied and validates values', () => {
    const store = freshStore();
    const project = makeProject(store);
    const note = store.createNote({
      projectId: project.id,
      title: 'Backpressure stall',
      body: 'Await drain.',
      type: 'debugging',
      branch: 'fix/backpressure',
      ticket: 'HARB-497',
      filePath: 'src/export/csvWriter.ts',
      url: 'https://docs.example.com/harborline/fixtures',
      nextAction: 'Re-run the 25k row fixture.',
    });
    expect(note.type).toBe('debugging');
    expect(NOTE_TYPE_LABELS[note.type]).toBe('Debugging');
    expect(note.branch).toBe('fix/backpressure');
    expect(note.ticket).toBe('HARB-497');
    expect(note.filePath).toBe('src/export/csvWriter.ts');
    expect(note.url).toBe('https://docs.example.com/harborline/fixtures');
    expect(note.nextAction).toBe('Re-run the 25k row fixture.');

    const base = { projectId: project.id, title: 'T', body: 'B' };
    expect(() => store.createNote({ ...base, title: '  ' })).toThrow(/Title is required/);
    expect(() => store.createNote({ ...base, body: '' })).toThrow(/Note content is required/);
    expect(() => store.createNote({ projectId: 'nope', title: 'T', body: 'B' })).toThrow(/does not exist/i);
    expect(() => store.createNote({ ...base, type: 'random' })).toThrow(/Note type/);
    expect(() => store.createNote({ ...base, url: 'javascript:alert(1)' })).toThrow(/http/i);
    expect(() => store.createNote({ ...base, url: 'not a url' })).toThrow(/http/i);
    expect(() => store.createNote({ ...base, title: 'x'.repeat(161) })).toThrow(/160 characters/);
    expect(() => store.createNote({ ...base, branch: 'b'.repeat(121) })).toThrow(/120 characters/);
    expect(() => store.createNote({ ...base, body: 'b'.repeat(20_001) })).toThrow(/20,000 characters/);
  });

  it('updates content and moves updatedAt forward, keeping createdAt', () => {
    const store = freshStore();
    const project = makeProject(store);
    const note = store.createNote({ projectId: project.id, title: 'First draft', body: 'Original body.' });

    const edited = store.updateNote(note.id, { title: 'Reworked title', body: 'Corrected body.', type: 'setup' });
    expect(edited.title).toBe('Reworked title');
    expect(edited.body).toBe('Corrected body.');
    expect(edited.type).toBe('setup');
    expect(edited.createdAt).toBe(note.createdAt);
    expect(edited.updatedAt > note.updatedAt).toBe(true);
    expect(store.getNote(note.id).updatedAt).toBe(edited.updatedAt);

    // Repeated quick edits still produce a strictly newer timestamp.
    const second = store.updateNote(note.id, { body: 'Third body.' });
    expect(second.updatedAt > edited.updatedAt).toBe(true);

    // Optional fields can be added and cleared through the same patch path.
    const withContext = store.updateNote(note.id, { ticket: 'HARB-500', url: 'https://tracker.example.com/HARB-500' });
    expect(withContext.ticket).toBe('HARB-500');
    expect(withContext.url).toBe('https://tracker.example.com/HARB-500');
    const cleared = store.updateNote(note.id, { ticket: '', url: null, nextAction: '   ' });
    expect(cleared.ticket).toBeNull();
    expect(cleared.url).toBeNull();
    expect(cleared.nextAction).toBeNull();

    // An unchanged patch keeps the timestamp stable.
    const same = store.updateNote(note.id, { body: 'Third body.' });
    expect(same.updatedAt).toBe(cleared.updatedAt);
  });

  it('moves a note to another project and rejects archived targets', () => {
    const store = freshStore();
    const alpha = makeProject(store, 'Alpha');
    const beta = makeProject(store, 'Beta');
    const note = store.createNote({ projectId: alpha.id, title: 'Move me', body: 'Body' });

    const moved = store.updateNote(note.id, { projectId: beta.id });
    expect(moved.projectId).toBe(beta.id);
    expect(store.getProject(alpha.id).noteCount).toBe(0);
    expect(store.getProject(beta.id).noteCount).toBe(1);

    store.archiveProject(alpha.id);
    expect(() => store.updateNote(note.id, { projectId: alpha.id })).toThrow(/archived/i);
  });

  it('deletes a note permanently', () => {
    const store = freshStore();
    const project = makeProject(store);
    const note = store.createNote({ projectId: project.id, title: 'Temporary', body: 'Will be deleted.' });
    const removed = store.deleteNote(note.id);
    expect(removed.id).toBe(note.id);
    expect(store.listNotes().total).toBe(0);
    expect(() => store.getNote(note.id)).toThrow(NotFoundError);
    expect(() => store.deleteNote(note.id)).toThrow(NotFoundError);
  });

  it('tracks note counts and recorded follow-ups per project', () => {
    const store = freshStore();
    const project = makeProject(store);
    store.createNote({ projectId: project.id, title: 'Plain decision', body: 'Body', type: 'decision' });
    store.createNote({ projectId: project.id, title: 'Typed follow-up', body: 'Body', type: 'follow-up' });
    store.createNote({ projectId: project.id, title: 'Has next action', body: 'Body', type: 'debugging', nextAction: 'Check the queue size.' });
    const plain = store.createNote({ projectId: project.id, title: 'No follow-up', body: 'Body', type: 'setup' });

    const summary: ProjectSummary = store.getProject(project.id);
    expect(summary.noteCount).toBe(4);
    expect(summary.followUpCount).toBe(2);
    expect(isOpenFollowUp(plain)).toBe(false);
    expect(isOpenFollowUp({ type: 'follow-up', nextAction: null })).toBe(true);
    expect(isOpenFollowUp({ type: 'decision', nextAction: 'Do the thing' })).toBe(true);
  });
});

describe('resume view data', () => {
  it('returns recent notes and recorded follow-ups from active projects only', () => {
    const store = freshStore();
    const active = makeProject(store, 'Active');
    const archived = makeProject(store, 'Archived');

    const older = store.createNote({ projectId: active.id, title: 'Older note', body: 'Body' });
    const followUp = store.createNote({
      projectId: active.id,
      title: 'Decide retry ceiling',
      body: 'Body',
      type: 'follow-up',
      nextAction: 'Write the rule into the delivery README.',
    });
    const newest = store.createNote({ projectId: active.id, title: 'Newest note', body: 'Body' });
    store.createNote({ projectId: archived.id, title: 'Hidden note', body: 'Body', type: 'follow-up' });
    store.archiveProject(archived.id);

    const payload = store.resume();
    expect(payload.recent.map((n) => n.id)).toEqual([newest.id, followUp.id, older.id]);
    expect(payload.followUps.map((n) => n.id)).toEqual([followUp.id]);
    expect(payload.followUps[0]?.nextAction).toBe('Write the rule into the delivery README.');
    expect(payload.projects.map((p) => p.id)).toEqual([active.id]);

    expect(store.resume({ limit: 1 }).recent.map((n) => n.id)).toEqual([newest.id]);
  });
});

describe('persistence', () => {
  it('writes changes to the data file and reloads them in a new store', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trace-store-'));
    const filePath = path.join(dir, 'nested', 'trace.json');
    try {
      const store = new TraceStore({ filePath });
      const seededCount = store.listNotes({ includeArchived: true }).total;
      expect(seededCount).toBeGreaterThan(0);

      const project = store.createProject({ name: 'Harborline Reloaded', description: 'Persistence check' });
      const note = store.createNote({
        projectId: project.id,
        title: 'Survives a restart',
        body: 'Stored on disk.',
        ticket: 'HARB-900',
        nextAction: 'Confirm after restart.',
      });

      expect(fs.existsSync(filePath)).toBe(true);
      expect(fs.readdirSync(path.dirname(filePath)).filter((f) => f.endsWith('.tmp'))).toEqual([]);

      const reloaded = new TraceStore({ filePath });
      expect(reloaded.getNote(note.id)).toEqual(note);
      expect(reloaded.getProject(project.id).name).toBe('Harborline Reloaded');
      expect(reloaded.listNotes({ includeArchived: true }).total).toBe(seededCount + 1);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('exposes believable fictional demo data', () => {
    const data = seedData(Date.parse('2026-06-01T12:00:00.000Z'));
    expect(data.projects.length).toBe(3);
    expect(data.notes.length).toBeGreaterThanOrEqual(8);

    const projectIds = new Set(data.projects.map((p) => p.id));
    for (const note of data.notes) {
      expect(projectIds.has(note.projectId)).toBe(true);
      expect(note.title.length).toBeGreaterThan(4);
      expect(note.body.length).toBeGreaterThan(40);
      // No machine-specific absolute paths or credential-looking strings in demo notes.
      expect(note.body).not.toMatch(/\/Users\/|\/home\/|C:\\\\/);
      expect(`${note.title} ${note.body}`).not.toMatch(/api[_-]?key|secret|password|token/i);
    }
    const archived = data.projects.filter((p) => p.archived);
    expect(archived).toHaveLength(1);
    expect(data.notes.some((n) => isOpenFollowUp(n))).toBe(true);
    const timestamps = data.notes.map((n) => n.updatedAt);
    expect(new Set(timestamps).size).toBe(timestamps.length);
  });
});

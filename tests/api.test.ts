import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../server/app.js';
import { TraceStore, emptyData } from '../server/store.js';
import type { Note, ProjectSummary, ResumePayload } from '../shared/types.js';

let baseUrl = '';
let server: ReturnType<ReturnType<typeof createApp>['listen']>;

beforeAll(async () => {
  const store = new TraceStore({ filePath: null, seed: emptyData() });
  const app = createApp({ store, staticDir: null });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const address = server.address() as AddressInfo;
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function call(path: string, init?: RequestInit): Promise<{ status: number; body: any }> {
  const response = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
  });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null };
}

describe('Trace API', () => {
  it('reports health and sets defensive headers', async () => {
    const response = await fetch(`${baseUrl}/api/health`);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true, app: 'trace' });
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'");
    expect(response.headers.get('x-content-type-options')).toBe('nosniff');
  });

  it('creates projects, saves notes, edits them and reads them back', async () => {
    const created = await call('/api/projects', {
      method: 'POST',
      body: JSON.stringify({ name: 'Harborline', description: 'Statement exports', repository: 'harbor-internal/harborline' }),
    });
    expect(created.status).toBe(201);
    const project: ProjectSummary = created.body.project;
    expect(project.name).toBe('Harborline');
    expect(project.noteCount).toBe(0);

    // Note with no optional metadata saves fine.
    const minimal = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, title: 'Streams keep memory flat', body: 'Rows are piped straight to the writer.' }),
    });
    expect(minimal.status).toBe(201);
    const note: Note = minimal.body.note;
    expect(note.branch).toBeNull();
    expect(note.ticket).toBeNull();

    // Note with full context.
    const detailed = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({
        projectId: project.id,
        title: 'Export stalled after 12k rows',
        body: 'Await drain when write() returns false.',
        type: 'debugging',
        branch: 'fix/export-backpressure',
        ticket: 'HARB-497',
        filePath: 'src/export/csvWriter.ts',
        url: 'https://docs.example.com/harborline/fixtures',
      }),
    });
    expect(detailed.status).toBe(201);
    expect(detailed.body.note.type).toBe('debugging');

    const fetched = await call(`/api/notes/${note.id}`);
    expect(fetched.status).toBe(200);
    expect(fetched.body.note.title).toBe('Streams keep memory flat');

    const patched = await call(`/api/notes/${note.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: 'Streams keep memory flat', body: 'Updated body with drain note.', nextAction: 'Confirm the 25k fixture passes.' }),
    });
    expect(patched.status).toBe(200);
    expect(patched.body.note.body).toBe('Updated body with drain note.');
    expect(patched.body.note.updatedAt > note.updatedAt).toBe(true);
    expect(patched.body.note.createdAt).toBe(note.createdAt);
  });

  it('searches real notes and filters by project and type', async () => {
    const projects = await call('/api/projects');
    const harborline = projects.body.projects.find((p: ProjectSummary) => p.name === 'Harborline');
    const other = await call('/api/projects', { method: 'POST', body: JSON.stringify({ name: 'Kestrel Cache' }) });
    const kestrel = other.body.project as ProjectSummary;
    await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId: kestrel.id, title: 'Queue compaction plan', body: 'Measure the offline queue first.', type: 'follow-up' }),
    });

    const byTitle = await call('/api/notes?q=stalled');
    expect(byTitle.status).toBe(200);
    expect(byTitle.body.total).toBe(1);
    expect(byTitle.body.notes[0].title).toBe('Export stalled after 12k rows');

    const byBody = await call('/api/notes?q=drain');
    expect(byBody.body.notes.some((n: Note) => n.title === 'Streams keep memory flat')).toBe(true);
    expect(byBody.body.notes.some((n: Note) => n.title === 'Export stalled after 12k rows')).toBe(true);

    const byProject = await call(`/api/notes?projectId=${kestrel.id}`);
    expect(byProject.body.notes.map((n: Note) => n.title)).toEqual(['Queue compaction plan']);

    const byType = await call('/api/notes?type=debugging');
    expect(byType.body.notes.every((n: Note) => n.type === 'debugging')).toBe(true);
    expect(byType.body.total).toBe(1);

    const combined = await call(`/api/notes?q=drain&projectId=${harborline.id}&type=setup`);
    expect(combined.body.total).toBe(0);

    const badType = await call('/api/notes?type=unknown');
    expect(badType.status).toBe(400);
  });

  it('returns the resume payload with follow-ups and projects', async () => {
    const resume = await call('/api/resume');
    expect(resume.status).toBe(200);
    const payload = resume.body as ResumePayload;
    expect(payload.projects.length).toBeGreaterThanOrEqual(2);
    expect(payload.recent.length).toBeGreaterThan(0);
    expect(payload.followUps.length).toBeGreaterThan(0);
    expect(payload.followUps.every((n) => n.type === 'follow-up' || n.nextAction)).toBe(true);
    expect(payload.recent.map((n) => n.updatedAt)).toEqual([...payload.recent.map((n) => n.updatedAt)].sort().reverse());
  });

  it('archives a project, keeps its notes, and restores it', async () => {
    const created = await call('/api/projects', { method: 'POST', body: JSON.stringify({ name: 'Tally Legacy' }) });
    const project: ProjectSummary = created.body.project;
    await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, title: 'Old numbering scheme', body: 'Sequence restarted after migration.', type: 'decision' }),
    });

    const archived = await call(`/api/projects/${project.id}/archive`, { method: 'POST' });
    expect(archived.status).toBe(200);
    expect(archived.body.project.archived).toBe(true);
    expect(archived.body.project.noteCount).toBe(1);

    const defaultList = await call('/api/projects');
    expect(defaultList.body.projects.some((p: ProjectSummary) => p.id === project.id)).toBe(false);
    const archivedList = await call('/api/projects?includeArchived=1');
    expect(archivedList.body.projects.some((p: ProjectSummary) => p.id === project.id)).toBe(true);

    const searchDefault = await call('/api/notes?q=sequence');
    expect(searchDefault.body.total).toBe(0);
    const searchArchived = await call('/api/notes?q=sequence&includeArchived=1');
    expect(searchArchived.body.total).toBe(1);

    const blockedNote = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId: project.id, title: 'Blocked', body: 'Should not save.' }),
    });
    expect(blockedNote.status).toBe(400);
    expect(blockedNote.body.error.field).toBe('projectId');

    const projectDetail = await call(`/api/projects/${project.id}`);
    expect(projectDetail.body.project.noteCount).toBe(1);

    const restored = await call(`/api/projects/${project.id}/restore`, { method: 'POST' });
    expect(restored.body.project.archived).toBe(false);
  });

  it('deletes a note and reports missing records with 404', async () => {
    const projects = await call('/api/projects');
    const projectId = projects.body.projects[0].id;
    const created = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId, title: 'Delete me', body: 'Short lived.', url: 'https://example.com/delete-me' }),
    });
    const noteId = created.body.note.id;

    const removed = await fetch(`${baseUrl}/api/notes/${noteId}`, { method: 'DELETE' });
    expect(removed.status).toBe(204);

    const gone = await call(`/api/notes/${noteId}`);
    expect(gone.status).toBe(404);
    expect(gone.body.error.message).toMatch(/not found/i);

    expect((await call(`/api/projects/prj_missing`)).status).toBe(404);
    expect((await call('/api/unknown')).status).toBe(404);
  });

  it('returns structured validation errors and preserves nothing on failure', async () => {
    const projects = await call('/api/projects');
    const projectId = projects.body.projects[0].id;

    const missingTitle = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId, title: '   ', body: 'Has content.' }),
    });
    expect(missingTitle.status).toBe(400);
    expect(missingTitle.body.error).toEqual({ message: 'Title is required.', field: 'title' });

    const badUrl = await call('/api/notes', {
      method: 'POST',
      body: JSON.stringify({ projectId, title: 'Bad link', body: 'Body', url: 'ftp://example.com/x' }),
    });
    expect(badUrl.status).toBe(400);
    expect(badUrl.body.error.field).toBe('url');

    const badJson = await fetch(`${baseUrl}/api/notes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"title": ',
    });
    expect(badJson.status).toBe(400);
    expect((await badJson.json()).error.message).toMatch(/valid JSON/i);

    const notObject = await call('/api/notes', { method: 'POST', body: JSON.stringify(['nope']) });
    expect(notObject.status).toBe(400);

    const afterFailures = await call('/api/notes');
    expect(afterFailures.body.notes.every((n: Note) => n.title !== 'Bad link')).toBe(true);
  });
});

import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  isNoteType,
  isOpenFollowUp,
  type Note,
  type NoteQuery,
  type NoteType,
  type Project,
  type ProjectSummary,
  type ResumePayload,
} from '../shared/types.js';
import { filterAndRankNotes } from './search.js';
import { emptyData, seedData, type TraceData } from './seed.js';

export class ValidationError extends Error {
  readonly field?: string;
  constructor(message: string, field?: string) {
    super(message);
    this.name = 'ValidationError';
    this.field = field;
  }
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

const LIMITS = {
  projectName: 120,
  projectDescription: 600,
  repository: 300,
  title: 160,
  body: 20_000,
  branch: 120,
  ticket: 120,
  filePath: 300,
  url: 500,
  nextAction: 500,
} as const;

export const MAX_NOTES_PER_QUERY = 500;
export const DEFAULT_NOTES_PER_QUERY = 200;

export interface TraceStoreOptions {
  /** Absolute path of the JSON data file. `null` keeps everything in memory only. */
  filePath?: string | null;
  /** Starting data when no file exists yet. Defaults to the fictional demo seed. */
  seed?: TraceData;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function asObject(value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) {
    throw new ValidationError('Request body must be a JSON object.');
  }
  return value;
}

function has(object: Record<string, unknown>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function requiredText(value: unknown, field: string, label: string, max: number): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${label} is required.`, field);
  }
  const text = value.trim();
  if (text.length > max) {
    throw new ValidationError(`${label} must be ${max.toLocaleString('en-US')} characters or fewer.`, field);
  }
  return text;
}

function singleLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function optionalText(value: unknown, field: string, label: string, max: number): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') {
    throw new ValidationError(`${label} must be text.`, field);
  }
  const text = value.trim();
  if (text.length === 0) return null;
  if (text.length > max) {
    throw new ValidationError(`${label} must be ${max.toLocaleString('en-US')} characters or fewer.`, field);
  }
  return text;
}

function optionalUrl(value: unknown): string | null {
  const text = optionalText(value, 'url', 'Link', LIMITS.url);
  if (!text) return null;
  let parsed: URL;
  try {
    parsed = new URL(text);
  } catch {
    throw new ValidationError('Link must be a full URL starting with http:// or https://.', 'url');
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new ValidationError('Link must be a full URL starting with http:// or https://.', 'url');
  }
  return text;
}

function parseNoteType(value: unknown): NoteType {
  if (isNoteType(value)) return value;
  throw new ValidationError('Note type must be one of: decision, debugging, setup, follow-up.', 'type');
}

function newId(prefix: string): string {
  return `${prefix}_${randomBytes(6).toString('hex')}`;
}

/** Highest parseable timestamp anywhere in the data set; 0 when none exist. */
function latestTimestamp(data: TraceData): number {
  let latest = 0;
  for (const record of [...data.projects, ...data.notes]) {
    for (const stamp of [record.createdAt, record.updatedAt]) {
      const parsed = Date.parse(stamp);
      if (Number.isFinite(parsed) && parsed > latest) latest = parsed;
    }
  }
  return latest;
}

function noteContentEquals(a: Note, b: Note): boolean {
  return (
    a.projectId === b.projectId &&
    a.title === b.title &&
    a.body === b.body &&
    a.type === b.type &&
    a.branch === b.branch &&
    a.ticket === b.ticket &&
    a.filePath === b.filePath &&
    a.url === b.url &&
    a.nextAction === b.nextAction
  );
}

function projectContentEquals(a: Project, b: Project): boolean {
  return (
    a.name === b.name &&
    a.description === b.description &&
    a.repository === b.repository &&
    a.archived === b.archived &&
    a.archivedAt === b.archivedAt
  );
}

export interface NoteListResult {
  notes: Note[];
  total: number;
}

/**
 * Trace's persistence layer: a single JSON document held in memory and written
 * atomically to disk after every change. One writer, no network sync, no
 * third-party calls — suitable for a single-user developer tool.
 */
export class TraceStore {
  private data: TraceData;
  private lastTimestamp: number;
  readonly filePath: string | null;

  constructor(options: TraceStoreOptions = {}) {
    this.filePath = options.filePath ?? null;
    let loaded: TraceData | null = null;

    if (this.filePath && fs.existsSync(this.filePath)) {
      loaded = this.readFromDisk();
    }

    if (loaded) {
      this.data = loaded;
    } else {
      this.data = options.seed ?? seedData();
      if (this.filePath) this.persist(this.data);
    }
    this.lastTimestamp = latestTimestamp(this.data);
  }

  /**
   * Timestamps are strictly increasing across the whole store, so records
   * created in the same millisecond still keep a deterministic order and an
   * edit always shows a newer time than the value it replaces.
   */
  private nextTimestamp(previous?: string | null): string {
    const now = Date.now();
    const prev = previous ? Date.parse(previous) : Number.NaN;
    const floor = Number.isFinite(prev) ? prev + 1 : 0;
    const next = Math.max(now, floor, this.lastTimestamp + 1);
    this.lastTimestamp = next;
    return new Date(next).toISOString();
  }

  // ---------------------------------------------------------------- projects

  listProjects(options: { includeArchived?: boolean } = {}): ProjectSummary[] {
    const notesPerProject = new Map<string, { total: number; followUps: number }>();
    for (const note of this.data.notes) {
      const counts = notesPerProject.get(note.projectId) ?? { total: 0, followUps: 0 };
      counts.total += 1;
      if (isOpenFollowUp(note)) counts.followUps += 1;
      notesPerProject.set(note.projectId, counts);
    }

    return this.data.projects
      .filter((project) => options.includeArchived || !project.archived)
      .map((project) => this.summarizeProject(project))
      .sort((a, b) => {
        if (a.archived !== b.archived) return a.archived ? 1 : -1;
        return a.name.localeCompare(b.name, 'en', { sensitivity: 'base' });
      });
  }

  getProject(id: string): ProjectSummary {
    const project = this.findProject(id);
    if (!project) throw new NotFoundError('Project not found.');
    return this.summarizeProject(project);
  }

  createProject(rawInput: unknown): Project {
    const input = asObject(rawInput);
    const timestamp = this.nextTimestamp();
    const project: Project = {
      id: newId('prj'),
      name: singleLine(requiredText(input.name, 'name', 'Project name', LIMITS.projectName)),
      description: optionalText(input.description, 'description', 'Description', LIMITS.projectDescription),
      repository: optionalText(input.repository, 'repository', 'Repository reference', LIMITS.repository),
      archived: false,
      archivedAt: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    };
    this.data.projects.push(project);
    this.persist(this.data);
    return project;
  }

  updateProject(id: string, rawPatch: unknown): Project {
    const patch = asObject(rawPatch);
    const current = this.findProject(id);
    if (!current) throw new NotFoundError('Project not found.');

    const candidate: Project = {
      ...current,
      name: has(patch, 'name')
        ? singleLine(requiredText(patch.name, 'name', 'Project name', LIMITS.projectName))
        : current.name,
      description: has(patch, 'description')
        ? optionalText(patch.description, 'description', 'Description', LIMITS.projectDescription)
        : current.description,
      repository: has(patch, 'repository')
        ? optionalText(patch.repository, 'repository', 'Repository reference', LIMITS.repository)
        : current.repository,
    };

    if (projectContentEquals(current, candidate)) return current;

    const updated: Project = { ...candidate, updatedAt: this.nextTimestamp(current.updatedAt) };
    this.replaceProject(updated);
    this.persist(this.data);
    return updated;
  }

  archiveProject(id: string): Project {
    const current = this.findProject(id);
    if (!current) throw new NotFoundError('Project not found.');
    if (current.archived) return current;

    const timestamp = this.nextTimestamp(current.updatedAt);
    const updated: Project = { ...current, archived: true, archivedAt: timestamp, updatedAt: timestamp };
    this.replaceProject(updated);
    this.persist(this.data);
    return updated;
  }

  restoreProject(id: string): Project {
    const current = this.findProject(id);
    if (!current) throw new NotFoundError('Project not found.');
    if (!current.archived) return current;

    const updated: Project = {
      ...current,
      archived: false,
      archivedAt: null,
      updatedAt: this.nextTimestamp(current.updatedAt),
    };
    this.replaceProject(updated);
    this.persist(this.data);
    return updated;
  }

  // ------------------------------------------------------------------- notes

  listNotes(query: NoteQuery = {}): NoteListResult {
    const matched = filterAndRankNotes(this.data.notes, this.data.projects, query);
    const requested = query.limit && Number.isFinite(query.limit) ? Math.trunc(query.limit) : DEFAULT_NOTES_PER_QUERY;
    const limit = Math.min(Math.max(requested, 1), MAX_NOTES_PER_QUERY);
    return { notes: matched.slice(0, limit), total: matched.length };
  }

  getNote(id: string): Note {
    const note = this.findNote(id);
    if (!note) throw new NotFoundError('Note not found.');
    return note;
  }

  createNote(rawInput: unknown): Note {
    const input = asObject(rawInput);
    const projectId = requiredText(input.projectId, 'projectId', 'Project', 64);
    this.assertWritableProject(projectId);

    const timestamp = this.nextTimestamp();
    const note: Note = {
      id: newId('nte'),
      projectId,
      title: singleLine(requiredText(input.title, 'title', 'Title', LIMITS.title)),
      body: requiredText(input.body, 'body', 'Note content', LIMITS.body),
      type: has(input, 'type') && input.type !== undefined ? parseNoteType(input.type) : 'decision',
      branch: optionalText(input.branch, 'branch', 'Branch', LIMITS.branch),
      ticket: optionalText(input.ticket, 'ticket', 'Ticket or issue', LIMITS.ticket),
      filePath: optionalText(input.filePath, 'file path', 'File path', LIMITS.filePath),
      url: optionalUrl(input.url),
      nextAction: optionalText(input.nextAction, 'nextAction', 'Next action', LIMITS.nextAction),
      createdAt: timestamp,
      updatedAt: timestamp,
    };

    this.data.notes.push(note);
    this.touchProject(note.projectId, timestamp);
    this.persist(this.data);
    return note;
  }

  updateNote(id: string, rawPatch: unknown): Note {
    const patch = asObject(rawPatch);
    const current = this.findNote(id);
    if (!current) throw new NotFoundError('Note not found.');

    let projectId = current.projectId;
    if (has(patch, 'projectId') && patch.projectId !== current.projectId) {
      projectId = requiredText(patch.projectId, 'projectId', 'Project', 64);
      this.assertWritableProject(projectId);
    }

    const candidate: Note = {
      ...current,
      projectId,
      title: has(patch, 'title')
        ? singleLine(requiredText(patch.title, 'title', 'Title', LIMITS.title))
        : current.title,
      body: has(patch, 'body')
        ? requiredText(patch.body, 'body', 'Note content', LIMITS.body)
        : current.body,
      type: has(patch, 'type') ? parseNoteType(patch.type) : current.type,
      branch: has(patch, 'branch') ? optionalText(patch.branch, 'branch', 'Branch', LIMITS.branch) : current.branch,
      ticket: has(patch, 'ticket')
        ? optionalText(patch.ticket, 'ticket', 'Ticket or issue', LIMITS.ticket)
        : current.ticket,
      filePath: has(patch, 'filePath')
        ? optionalText(patch.filePath, 'file path', 'File path', LIMITS.filePath)
        : current.filePath,
      url: has(patch, 'url') ? optionalUrl(patch.url) : current.url,
      nextAction: has(patch, 'nextAction')
        ? optionalText(patch.nextAction, 'nextAction', 'Next action', LIMITS.nextAction)
        : current.nextAction,
    };

    if (noteContentEquals(current, candidate)) return current;

    const timestamp = this.nextTimestamp(current.updatedAt);
    const updated: Note = { ...candidate, updatedAt: timestamp };
    this.replaceNote(updated);
    this.touchProject(updated.projectId, timestamp);
    this.persist(this.data);
    return updated;
  }

  deleteNote(id: string): Note {
    const note = this.findNote(id);
    if (!note) throw new NotFoundError('Note not found.');
    this.data.notes = this.data.notes.filter((candidate) => candidate.id !== id);
    this.persist(this.data);
    return note;
  }

  // ------------------------------------------------------------------ resume

  resume(options: { limit?: number; followUpLimit?: number } = {}): ResumePayload {
    const recentLimit = Math.min(Math.max(Math.trunc(options.limit ?? 6), 1), 50);
    const followUpLimit = Math.min(Math.max(Math.trunc(options.followUpLimit ?? 20), 1), 100);
    const activeProjectIds = new Set(this.data.projects.filter((p) => !p.archived).map((p) => p.id));

    const activeNotes = this.data.notes
      .filter((note) => activeProjectIds.has(note.projectId))
      .sort(byUpdatedDesc);

    const recent = activeNotes.slice(0, recentLimit);
    const followUps = activeNotes.filter(isOpenFollowUp).slice(0, followUpLimit);

    return { recent, followUps, projects: this.listProjects() };
  }

  // ---------------------------------------------------------------- internals

  private summarizeProject(project: Project): ProjectSummary {
    let noteCount = 0;
    let followUpCount = 0;
    for (const note of this.data.notes) {
      if (note.projectId !== project.id) continue;
      noteCount += 1;
      if (isOpenFollowUp(note)) followUpCount += 1;
    }
    return { ...project, noteCount, followUpCount };
  }

  private findProject(id: string): Project | undefined {
    return this.data.projects.find((project) => project.id === id);
  }

  private findNote(id: string): Note | undefined {
    return this.data.notes.find((note) => note.id === id);
  }

  private assertWritableProject(projectId: string): Project {
    const project = this.findProject(projectId);
    if (!project) {
      throw new ValidationError('That project does not exist. Pick another project.', 'projectId');
    }
    if (project.archived) {
      throw new ValidationError('That project is archived. Restore it or pick another project.', 'projectId');
    }
    return project;
  }

  private replaceProject(updated: Project): void {
    this.data.projects = this.data.projects.map((project) => (project.id === updated.id ? updated : project));
  }

  private replaceNote(updated: Note): void {
    this.data.notes = this.data.notes.map((note) => (note.id === updated.id ? updated : note));
  }

  private touchProject(projectId: string, timestamp: string): void {
    const project = this.findProject(projectId);
    if (project) {
      this.replaceProject({ ...project, updatedAt: timestamp });
    }
  }

  private readFromDisk(): TraceData {
    const filePath = this.filePath as string;
    let parsed: unknown;
    try {
      parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch (error) {
      throw new Error(
        `Trace could not read its data file at ${filePath}. Move or fix the file and restart. (${(error as Error).message})`,
      );
    }
    if (!isPlainObject(parsed) || !Array.isArray(parsed.projects) || !Array.isArray(parsed.notes)) {
      throw new Error(`Trace data file at ${filePath} is not in the expected format. Move or fix the file and restart.`);
    }
    return {
      version: 1,
      projects: parsed.projects as Project[],
      notes: parsed.notes as Note[],
    };
  }

  private persist(data: TraceData): void {
    if (!this.filePath) return;
    const directory = path.dirname(this.filePath);
    fs.mkdirSync(directory, { recursive: true });
    const tempPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tempPath, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
    fs.renameSync(tempPath, this.filePath);
  }
}

function byUpdatedDesc(a: Note, b: Note): number {
  return b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id);
}

export { emptyData, seedData };

/**
 * Shared domain types and constants for Trace (used by server and client).
 * Keep this file free of Node or browser APIs.
 */

export const NOTE_TYPES = ['decision', 'debugging', 'setup', 'follow-up'] as const;
export type NoteType = (typeof NOTE_TYPES)[number];

export const NOTE_TYPE_LABELS: Record<NoteType, string> = {
  decision: 'Decision',
  debugging: 'Debugging',
  setup: 'Setup',
  'follow-up': 'Follow-up',
};

export const NOTE_TYPE_HINTS: Record<NoteType, string> = {
  decision: 'Why the implementation is the way it is',
  debugging: 'What broke, what was tried, what fixed it',
  setup: 'Commands, config and environment notes',
  'follow-up': 'What to pick up next time',
};

export interface Project {
  id: string;
  name: string;
  description: string | null;
  repository: string | null;
  archived: boolean;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ProjectSummary extends Project {
  noteCount: number;
  followUpCount: number;
}

export interface Note {
  id: string;
  projectId: string;
  title: string;
  body: string;
  type: NoteType;
  branch: string | null;
  ticket: string | null;
  filePath: string | null;
  url: string | null;
  nextAction: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface NoteQuery {
  q?: string;
  projectId?: string;
  type?: NoteType;
  includeArchived?: boolean;
  limit?: number;
}

export interface ResumePayload {
  recent: Note[];
  followUps: Note[];
  projects: ProjectSummary[];
}

export type ApiErrorBody = {
  error: {
    message: string;
    field?: string;
  };
};

/**
 * A note counts as an open follow-up only when the user recorded one:
 * either they picked the Follow-up type, or they wrote a next action.
 */
export function isOpenFollowUp(note: Pick<Note, 'type' | 'nextAction'>): boolean {
  return note.type === 'follow-up' || (note.nextAction ?? '').trim().length > 0;
}

export function isNoteType(value: unknown): value is NoteType {
  return typeof value === 'string' && (NOTE_TYPES as readonly string[]).includes(value);
}

import type {
  ApiErrorBody,
  Note,
  NoteQuery,
  NoteType,
  Project,
  ProjectSummary,
  ResumePayload,
} from '../shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly field?: string;

  constructor(message: string, status: number, field?: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.field = field;
  }
}

export interface ProjectInput {
  name: string;
  description: string;
  repository: string;
}

export interface NoteInput {
  projectId: string;
  title: string;
  body: string;
  type: NoteType;
  branch: string;
  ticket: string;
  filePath: string;
  url: string;
  nextAction: string;
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers: {
        accept: 'application/json',
        ...(init.body ? { 'content-type': 'application/json' } : {}),
        ...(init.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError('Trace could not reach its local server. Check that the app is still running.', 0);
  }

  if (response.status === 204) return undefined as T;

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = null;
    }
  }

  if (!response.ok) {
    const body = payload as ApiErrorBody | null;
    const message = body?.error?.message ?? `Request failed with status ${response.status}.`;
    throw new ApiError(message, response.status, body?.error?.field);
  }

  return payload as T;
}

function withQuery(path: string, params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === '' || value === false) continue;
    search.set(key, String(value));
  }
  const qs = search.toString();
  return qs ? `${path}?${qs}` : path;
}

export function noteQueryString(query: NoteQuery): string {
  return withQuery('/api/notes', {
    q: query.q,
    projectId: query.projectId,
    type: query.type,
    includeArchived: query.includeArchived,
    limit: query.limit,
  });
}

const api = {
  async health(): Promise<{ ok: boolean; app: string }> {
    return request('/api/health');
  },

  async listProjects(includeArchived = false): Promise<ProjectSummary[]> {
    const data = await request<{ projects: ProjectSummary[] }>(
      withQuery('/api/projects', { includeArchived }),
    );
    return data.projects;
  },

  async getProject(id: string): Promise<ProjectSummary> {
    const data = await request<{ project: ProjectSummary }>(`/api/projects/${encodeURIComponent(id)}`);
    return data.project;
  },

  async createProject(input: ProjectInput): Promise<ProjectSummary> {
    const data = await request<{ project: ProjectSummary }>('/api/projects', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.project;
  },

  async updateProject(id: string, input: ProjectInput): Promise<ProjectSummary> {
    const data = await request<{ project: ProjectSummary }>(`/api/projects/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.project;
  },

  async archiveProject(id: string): Promise<ProjectSummary> {
    const data = await request<{ project: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(id)}/archive`,
      { method: 'POST' },
    );
    return data.project;
  },

  async restoreProject(id: string): Promise<ProjectSummary> {
    const data = await request<{ project: ProjectSummary }>(
      `/api/projects/${encodeURIComponent(id)}/restore`,
      { method: 'POST' },
    );
    return data.project;
  },

  async listNotes(query: NoteQuery = {}): Promise<{ notes: Note[]; total: number }> {
    return request(noteQueryString(query));
  },

  async getNote(id: string): Promise<Note> {
    const data = await request<{ note: Note }>(`/api/notes/${encodeURIComponent(id)}`);
    return data.note;
  },

  async createNote(input: NoteInput): Promise<Note> {
    const data = await request<{ note: Note }>('/api/notes', {
      method: 'POST',
      body: JSON.stringify(input),
    });
    return data.note;
  },

  async updateNote(id: string, input: Partial<NoteInput>): Promise<Note> {
    const data = await request<{ note: Note }>(`/api/notes/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: JSON.stringify(input),
    });
    return data.note;
  },

  async deleteNote(id: string): Promise<void> {
    await request<void>(`/api/notes/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },

  async getResume(limit = 6): Promise<ResumePayload> {
    return request(withQuery('/api/resume', { limit }));
  },
};

export type { Note, NoteType, Project, ProjectSummary, ResumePayload };
export default api;

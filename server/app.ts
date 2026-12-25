import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { isNoteType, type NoteQuery } from '../shared/types.js';
import { NotFoundError, TraceStore, ValidationError, asObject } from './store.js';

export interface CreateAppOptions {
  store: TraceStore;
  /** Built client directory to serve, or `null` for API-only (tests, dev proxy). */
  staticDir?: string | null;
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

function firstQueryValue(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
  return undefined;
}

function parseBooleanFlag(value: unknown): boolean {
  const flag = firstQueryValue(value);
  return flag === '1' || flag === 'true';
}

function parseInteger(value: unknown, fallback: number): number {
  const raw = firstQueryValue(value);
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseNoteQuery(req: Request): NoteQuery {
  const q = firstQueryValue(req.query.q)?.trim() || undefined;
  const projectId = firstQueryValue(req.query.projectId)?.trim() || undefined;
  const typeRaw = firstQueryValue(req.query.type)?.trim();
  let type = undefined as NoteQuery['type'];
  if (typeRaw) {
    if (!isNoteType(typeRaw)) {
      throw new ValidationError('Unknown note type filter.');
    }
    type = typeRaw;
  }
  return {
    q,
    projectId,
    type,
    includeArchived: parseBooleanFlag(req.query.includeArchived),
    limit: parseInteger(req.query.limit, 200),
  };
}

export function createApp(options: CreateAppOptions): express.Express {
  const { store } = options;
  const app = express();

  app.disable('x-powered-by');

  app.use((req: Request, res: Response, next: NextFunction) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Content-Security-Policy', CONTENT_SECURITY_POLICY);
    next();
  });

  const api = express.Router();
  api.use(express.json({ limit: '256kb' }));

  api.get('/health', (_req, res) => {
    res.json({ ok: true, app: 'trace' });
  });

  // ---- projects ----------------------------------------------------------

  api.get('/projects', (req, res) => {
    res.json({ projects: store.listProjects({ includeArchived: parseBooleanFlag(req.query.includeArchived) }) });
  });

  api.post('/projects', (req, res) => {
    const project = store.createProject(req.body);
    res.status(201).json({ project: store.getProject(project.id) });
  });

  api.get('/projects/:id', (req, res) => {
    res.json({ project: store.getProject(req.params.id) });
  });

  api.patch('/projects/:id', (req, res) => {
    const updated = store.updateProject(req.params.id, asObject(req.body));
    res.json({ project: store.getProject(updated.id) });
  });

  api.post('/projects/:id/archive', (req, res) => {
    store.archiveProject(req.params.id);
    res.json({ project: store.getProject(req.params.id) });
  });

  api.post('/projects/:id/restore', (req, res) => {
    store.restoreProject(req.params.id);
    res.json({ project: store.getProject(req.params.id) });
  });

  // ---- notes -------------------------------------------------------------

  api.get('/notes', (req, res) => {
    res.json(store.listNotes(parseNoteQuery(req)));
  });

  api.post('/notes', (req, res) => {
    const note = store.createNote(req.body);
    res.status(201).json({ note });
  });

  api.get('/notes/:id', (req, res) => {
    res.json({ note: store.getNote(req.params.id) });
  });

  api.patch('/notes/:id', (req, res) => {
    const note = store.updateNote(req.params.id, asObject(req.body));
    res.json({ note });
  });

  api.delete('/notes/:id', (req, res) => {
    store.deleteNote(req.params.id);
    res.status(204).end();
  });

  // ---- resume ------------------------------------------------------------

  api.get('/resume', (req, res) => {
    res.json(store.resume({ limit: parseInteger(req.query.limit, 6), followUpLimit: parseInteger(req.query.followUpLimit, 20) }));
  });

  api.use((_req, res) => {
    res.status(404).json({ error: { message: 'Not found.' } });
  });

  app.use('/api', api);

  // ---- static client -----------------------------------------------------

  const staticDir = options.staticDir;
  const indexHtml = staticDir ? path.join(staticDir, 'index.html') : null;
  if (staticDir && indexHtml && fs.existsSync(indexHtml)) {
    app.use(
      express.static(staticDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          }
        },
      }),
    );

    // Client-side routes such as /projects/abc render the same document.
    app.get(/^(?!\/api\/).*/, (req, res) => {
      if (path.extname(req.path)) {
        res.status(404).type('text/plain').send('Not found');
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.sendFile(indexHtml);
    });
  }

  // ---- errors ------------------------------------------------------------

  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    if (err instanceof ValidationError) {
      res.status(400).json({ error: { message: err.message, ...(err.field ? { field: err.field } : {}) } });
      return;
    }
    if (err instanceof NotFoundError) {
      res.status(404).json({ error: { message: err.message } });
      return;
    }
    const typed = err as { type?: string; status?: number } | null;
    if (typed && typed.type === 'entity.parse.failed') {
      res.status(400).json({ error: { message: 'Request body was not valid JSON.' } });
      return;
    }
    if (typed && typed.type === 'entity.too.large') {
      res.status(413).json({ error: { message: 'That note is too large to save.' } });
      return;
    }
    console.error('Unexpected Trace server error:', err);
    res.status(500).json({ error: { message: 'Something went wrong on the server.' } });
  });

  return app;
}

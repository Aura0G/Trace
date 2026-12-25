import { useState } from 'react';
import { NOTE_TYPE_LABELS, type Note } from '../../shared/types';
import api from '../api';
import { Dialog } from '../components/Dialog';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteBody } from '../components/NoteBody';
import { useApp } from '../lib/app-context';
import { formatDateTime, relativeTime } from '../lib/format';
import { Link, navigate } from '../lib/router';
import { useAsync } from '../lib/useAsync';

function hasContext(note: Note): boolean {
  return Boolean(note.branch || note.ticket || note.filePath || note.url);
}

function ContextRow({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="context-list__row">
      <dt>{label}</dt>
      <dd className={mono ? 'mono' : undefined}>{value}</dd>
    </div>
  );
}

export function NoteDetailView({ noteId }: { noteId: string }) {
  const { version, refresh, notify } = useApp();
  const { data: note, loading, error, status, reload } = useAsync(() => api.getNote(noteId), [noteId, version]);
  const projectsState = useAsync(() => api.listProjects(true), [version]);
  const project = note ? projectsState.data?.find((item) => item.id === note.projectId) : undefined;

  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function handleDelete() {
    if (!note) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await api.deleteNote(note.id);
      setConfirmingDelete(false);
      refresh();
      notify('Note deleted.');
      navigate(project ? `/projects/${encodeURIComponent(project.id)}` : '/notes', { replace: true });
    } catch (caught) {
      setDeleteError(caught instanceof Error ? caught.message : 'Trace could not delete this note. Try again.');
      setDeleting(false);
    }
  }

  if (error && status === 404) {
    return (
      <div className="view">
        <Link to="/notes" className="back-link">
          ← Back to search
        </Link>
        <EmptyState title="Note not found">
          <p>This note may have been deleted, or the link is incomplete.</p>
          <div className="empty-actions">
            <Link to="/notes" className="btn btn--primary">
              Search notes
            </Link>
            <Link to="/" className="btn">
              Resume work
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="view">
      <Link to="/notes" className="back-link">
        ← Back to search
      </Link>

      {loading && !note && !error ? <LoadingLine>Loading note…</LoadingLine> : null}
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {note ? (
        <article className="note-detail">
          <header className="note-detail__head">
            <div className="note-detail__chips">
              <span className={`type-chip type-chip--${note.type}`}>{NOTE_TYPE_LABELS[note.type]}</span>
              {project ? (
                <Link to={`/projects/${encodeURIComponent(project.id)}`} className="note-detail__project">
                  {project.name}
                  {project.archived ? ' (archived)' : ''}
                </Link>
              ) : null}
            </div>

            <h1 className="note-detail__title">{note.title}</h1>

            <dl className="note-detail__times">
              <div>
                <dt>Created</dt>
                <dd>
                  <time dateTime={note.createdAt}>{formatDateTime(note.createdAt)}</time>
                </dd>
              </div>
              <div>
                <dt>Updated</dt>
                <dd>
                  <time dateTime={note.updatedAt}>{formatDateTime(note.updatedAt)}</time>{' '}
                  <span className="quiet">({relativeTime(note.updatedAt)})</span>
                </dd>
              </div>
            </dl>

            <div className="note-detail__actions">
              <Link to={`/notes/${encodeURIComponent(note.id)}/edit`} className="btn btn--primary">
                Edit note
              </Link>
              <button
                type="button"
                className="btn btn--quiet-danger"
                onClick={() => {
                  setDeleteError(null);
                  setConfirmingDelete(true);
                }}
              >
                Delete
              </button>
            </div>
          </header>

          {note.nextAction ? (
            <section className="next-action" aria-labelledby="next-action-title">
              <h2 id="next-action-title" className="next-action__label">
                Next action
              </h2>
              <p className="next-action__text">{note.nextAction}</p>
              <p className="next-action__note">Recorded as an open follow-up on Resume work.</p>
            </section>
          ) : null}

          <section className="note-detail__body" aria-label="Note content">
            <NoteBody body={note.body} />
          </section>

          {hasContext(note) ? (
            <section className="context-list" aria-labelledby="context-title">
              <h2 id="context-title" className="context-list__title">
                Context
              </h2>
              <dl className="context-list__items">
                {note.branch ? <ContextRow label="Branch" value={note.branch} mono /> : null}
                {note.ticket ? <ContextRow label="Ticket or issue" value={note.ticket} mono /> : null}
                {note.filePath ? <ContextRow label="File path" value={note.filePath} mono /> : null}
                {note.url ? (
                  <div className="context-list__row">
                    <dt>Link</dt>
                    <dd>
                      <a href={note.url} target="_blank" rel="noopener noreferrer" className="link">
                        {note.url}
                      </a>
                    </dd>
                  </div>
                ) : null}
              </dl>
            </section>
          ) : (
            <p className="quiet context-empty">
              No branch, ticket, file path, or link was recorded for this note. Edit the note to add context later.
            </p>
          )}
        </article>
      ) : null}

      <Dialog
        open={confirmingDelete}
        title="Delete this note?"
        description="Deleting removes the note from Trace for good. This cannot be undone."
        onClose={() => {
          if (!deleting) setConfirmingDelete(false);
        }}
      >
        {confirmingDelete && note ? (
          <div className="confirm-body">
            <p>
              “{note.title}” and any context it carries will be removed from{' '}
              {project ? project.name : 'its project'}. Archiving a project keeps notes; deleting a note does not.
            </p>
            {deleteError ? (
              <p className="form-error" role="alert">
                {deleteError}
              </p>
            ) : null}
            <div className="form-actions">
              <button type="button" className="btn btn--danger" onClick={handleDelete} disabled={deleting}>
                {deleting ? 'Deleting…' : 'Delete note'}
              </button>
              <button
                type="button"
                className="btn"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
                autoFocus
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

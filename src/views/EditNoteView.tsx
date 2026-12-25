import type { Note } from '../../shared/types';
import api from '../api';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteForm } from '../components/NoteForm';
import { useApp } from '../lib/app-context';
import { Link, navigate } from '../lib/router';
import { useAsync } from '../lib/useAsync';

export function EditNoteView({ noteId }: { noteId: string }) {
  const { version, refresh, notify } = useApp();
  const noteState = useAsync(() => api.getNote(noteId), [noteId, version]);
  const projectsState = useAsync(() => api.listProjects(true), [version]);
  const note = noteState.data;

  function handleSaved(saved: Note) {
    refresh();
    notify('Changes saved.');
    navigate(`/notes/${encodeURIComponent(saved.id)}`, { replace: true });
  }

  if (noteState.error && noteState.status === 404) {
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
          </div>
        </EmptyState>
      </div>
    );
  }

  const loading = (noteState.loading && !note) || (projectsState.loading && !projectsState.data);

  return (
    <div className="view">
      <Link to={`/notes/${encodeURIComponent(noteId)}`} className="back-link">
        ← Back to note
      </Link>
      <header className="view__head">
        <p className="eyebrow">Edit</p>
        <h1 className="view__title">Edit note</h1>
        <p className="view__sub">
          Saving updates the note and its “updated” time. Clearing a context field removes it from the note.
        </p>
      </header>

      {noteState.error ? <ErrorBox message={noteState.error} onRetry={noteState.reload} /> : null}
      {projectsState.error ? <ErrorBox message={projectsState.error} onRetry={projectsState.reload} /> : null}
      {loading && !noteState.error && !projectsState.error ? <LoadingLine>Loading note…</LoadingLine> : null}

      {note && projectsState.data && !noteState.error ? (
        <div className="panel">
          <NoteForm
            mode="edit"
            projects={projectsState.data}
            initial={note}
            onSaved={handleSaved}
            onCancel={() => navigate(`/notes/${encodeURIComponent(noteId)}`)}
          />
        </div>
      ) : null}
    </div>
  );
}

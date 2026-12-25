import type { Note } from '../../shared/types';
import api from '../api';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteForm } from '../components/NoteForm';
import { useApp } from '../lib/app-context';
import { Link, navigate, useLocation } from '../lib/router';
import { useAsync } from '../lib/useAsync';

export function NewNoteView() {
  const location = useLocation();
  const presetProjectId = new URLSearchParams(location.search).get('project') ?? undefined;
  const { version, refresh, notify } = useApp();
  const { data: projects, loading, error, reload } = useAsync(() => api.listProjects(), [version]);

  function handleSaved(note: Note) {
    refresh();
    notify('Note saved.');
    navigate(`/notes/${encodeURIComponent(note.id)}`, { replace: true });
  }

  const cancelPath = presetProjectId ? `/projects/${encodeURIComponent(presetProjectId)}` : '/';

  return (
    <div className="view">
      <header className="view__head">
        <p className="eyebrow">Capture</p>
        <h1 className="view__title">New note</h1>
        <p className="view__sub">
          A project, title, and content are all you need. Context fields are optional — fill in only what will help you
          trust the note later.
        </p>
      </header>

      {loading && !projects && !error ? <LoadingLine>Preparing note capture…</LoadingLine> : null}
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {projects && projects.length === 0 ? (
        <EmptyState title="Create a project first">
          <p>
            Every note belongs to a project so it stays organised when you come back to it. A project can be just a
            name.
          </p>
          <div className="empty-actions">
            <Link to="/projects" className="btn btn--primary">
              Go to projects
            </Link>
          </div>
        </EmptyState>
      ) : null}

      {projects && projects.length > 0 ? (
        <div className="panel">
          <NoteForm
            mode="create"
            projects={projects}
            presetProjectId={presetProjectId}
            onSaved={handleSaved}
            onCancel={() => navigate(cancelPath)}
          />
        </div>
      ) : null}

      <p className="view-foot">
        Saved notes stay on this Trace server in its local data file. Nothing is sent to third parties.
      </p>
    </div>
  );
}

import { useState } from 'react';
import api from '../api';
import { Dialog } from '../components/Dialog';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteCard } from '../components/NoteCard';
import { ProjectForm } from '../components/ProjectForm';
import { useApp } from '../lib/app-context';
import { formatDate, pluralize } from '../lib/format';
import { Link } from '../lib/router';
import { useAsync } from '../lib/useAsync';
import { NotFoundView } from './NotFoundView';

export function ProjectDetailView({ projectId }: { projectId: string }) {
  const { refresh, notify, version } = useApp();
  const {
    data: project,
    loading,
    error,
    status,
    reload,
  } = useAsync(() => api.getProject(projectId), [projectId, version]);
  const notesState = useAsync(
    () => api.listNotes({ projectId, includeArchived: true, limit: 500 }),
    [projectId, version],
  );
  const [dialog, setDialog] = useState<'edit' | 'archive' | null>(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function handleArchive() {
    if (!project) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.archiveProject(project.id);
      setDialog(null);
      refresh();
      notify(`“${project.name}” archived. Its notes are kept.`);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Trace could not archive this project. Try again.');
    } finally {
      setBusy(false);
    }
  }

  async function handleRestore() {
    if (!project) return;
    setBusy(true);
    setActionError(null);
    try {
      await api.restoreProject(project.id);
      refresh();
      notify(`“${project.name}” restored.`);
    } catch (caught) {
      setActionError(caught instanceof Error ? caught.message : 'Trace could not restore this project. Try again.');
    } finally {
      setBusy(false);
    }
  }

  if (error && status === 404) {
    return (
      <NotFoundView title="Project not found">
        <p>This project may have been removed, or the link is incomplete.</p>
        <div className="empty-actions">
          <Link to="/projects" className="btn btn--primary">
            All projects
          </Link>
        </div>
      </NotFoundView>
    );
  }

  if (loading && !project && !error) {
    return (
      <div className="view">
        <LoadingLine>Loading project…</LoadingLine>
      </div>
    );
  }

  if (error || !project) {
    return (
      <div className="view">
        <Link to="/projects" className="back-link">
          ← All projects
        </Link>
        <ErrorBox message={error ?? 'This project could not be loaded.'} onRetry={reload} />
      </div>
    );
  }

  const newNotePath = `/notes/new?project=${encodeURIComponent(project.id)}`;
  const notes = notesState.data?.notes ?? [];

  return (
    <div className="view">
      <Link to="/projects" className="back-link">
        ← All projects
      </Link>

      <header className="project-head">
        <div>
          <p className="eyebrow">Project</p>
          <h1 className="view__title">
            {project.name}
            {project.archived ? <span className="pill pill--muted">Archived</span> : null}
          </h1>
          {project.description ? <p className="view__sub">{project.description}</p> : null}
          <dl className="meta-row">
            {project.repository ? (
              <div>
                <dt>Repository reference</dt>
                <dd className="mono">{project.repository}</dd>
              </div>
            ) : null}
            <div>
              <dt>Notes</dt>
              <dd>{project.noteCount}</dd>
            </div>
            <div>
              <dt>Open follow-ups</dt>
              <dd>{project.followUpCount}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatDate(project.createdAt)}</dd>
            </div>
            <div>
              <dt>Updated</dt>
              <dd>{formatDate(project.updatedAt)}</dd>
            </div>
          </dl>
        </div>

        <div className="project-head__actions">
          {project.archived ? (
            <button type="button" className="btn btn--primary" onClick={handleRestore} disabled={busy}>
              {busy ? 'Restoring…' : 'Restore project'}
            </button>
          ) : (
            <>
              <Link to={newNotePath} className="btn btn--primary">
                New note
              </Link>
              <button type="button" className="btn" onClick={() => setDialog('edit')}>
                Edit
              </button>
              <button type="button" className="btn btn--quiet-danger" onClick={() => setDialog('archive')}>
                Archive
              </button>
            </>
          )}
        </div>
      </header>

      {project.archived ? (
        <p className="notice">
          Archiving hides a project from the active list and default search, but nothing is deleted. Its{' '}
          {pluralize(project.noteCount, 'note')} are still here and still searchable when you include archived projects.
          Restore the project to capture or edit notes in it.
        </p>
      ) : null}

      {actionError && dialog === null ? <ErrorBox message={actionError} /> : null}

      <section className="section" aria-labelledby="project-notes-title">
        <div className="section__head">
          <h2 id="project-notes-title">Notes</h2>
          <span className="count-badge">{project.noteCount}</span>
        </div>

        {notesState.error ? <ErrorBox message={notesState.error} onRetry={notesState.reload} /> : null}
        {notesState.loading && !notesState.data ? <LoadingLine>Loading notes…</LoadingLine> : null}

        {notesState.data && notes.length === 0 ? (
          <EmptyState title="No notes in this project yet" level="h3">
            <p>
              {project.archived
                ? 'Nothing was recorded in this project before it was archived.'
                : 'Capture the first decision, setup step, or follow-up so it is here when you come back.'}
            </p>
            {!project.archived ? (
              <div className="empty-actions">
                <Link to={newNotePath} className="btn btn--primary">
                  New note
                </Link>
              </div>
            ) : null}
          </EmptyState>
        ) : null}

        {notes.length > 0 ? (
          <div className="note-list">
            {notes.map((note) => (
              <NoteCard key={note.id} note={note} project={project} showProject={false} />
            ))}
          </div>
        ) : null}
      </section>

      <Dialog open={dialog === 'edit'} title="Edit project" onClose={() => setDialog(null)}>
        {dialog === 'edit' ? (
          <ProjectForm
            mode="edit"
            projectId={project.id}
            initial={{ name: project.name, description: project.description, repository: project.repository }}
            onSaved={(saved) => {
              setDialog(null);
              refresh();
              notify(`Project “${saved.name}” updated.`);
            }}
            onCancel={() => setDialog(null)}
          />
        ) : null}
      </Dialog>

      <Dialog
        open={dialog === 'archive'}
        title={`Archive “${project.name}”?`}
        description="Archiving keeps every note. The project leaves the active list, and its notes stop appearing in default search unless you choose to include archived projects."
        onClose={() => setDialog(null)}
      >
        {dialog === 'archive' ? (
          <div className="confirm-body">
            <p>
              You can restore the project at any time from the Archived projects section. No notes are deleted or
              changed by archiving.
            </p>
            {actionError ? (
              <p className="form-error" role="alert">
                {actionError}
              </p>
            ) : null}
            <div className="form-actions">
              <button type="button" className="btn btn--danger" onClick={handleArchive} disabled={busy}>
                {busy ? 'Archiving…' : 'Archive project'}
              </button>
              <button type="button" className="btn" onClick={() => setDialog(null)} disabled={busy}>
                Cancel
              </button>
            </div>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}

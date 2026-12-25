import { useState } from 'react';
import type { ProjectSummary } from '../../shared/types';
import api from '../api';
import { Dialog } from '../components/Dialog';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { ProjectForm } from '../components/ProjectForm';
import { useApp } from '../lib/app-context';
import { formatDate, pluralize } from '../lib/format';
import { Link } from '../lib/router';
import { useAsync } from '../lib/useAsync';

function ProjectRow({ project }: { project: ProjectSummary }) {
  return (
    <li className="project-row">
      <div className="project-row__main">
        <h3 className="project-row__name">
          <Link to={`/projects/${encodeURIComponent(project.id)}`}>{project.name}</Link>
        </h3>
        {project.description ? <p className="project-row__desc">{project.description}</p> : null}
        <p className="project-row__meta">
          <span>
            {pluralize(project.noteCount, 'note')} · {pluralize(project.followUpCount, 'follow-up')}
          </span>
          {project.repository ? <span className="mono">{project.repository}</span> : null}
          <span>
            {project.archived
              ? `Archived ${formatDate(project.archivedAt ?? project.updatedAt)}`
              : `Updated ${formatDate(project.updatedAt)}`}
          </span>
        </p>
      </div>
      <div className="project-row__actions">
        <Link to={`/projects/${encodeURIComponent(project.id)}`} className="btn btn--small">
          Open project
        </Link>
      </div>
    </li>
  );
}

export function ProjectsView() {
  const { refresh, notify, version } = useApp();
  const { data, loading, error, reload } = useAsync(() => api.listProjects(true), [version]);
  const [creating, setCreating] = useState(false);

  const projects = data ?? [];
  const active = projects.filter((project) => !project.archived);
  const archived = projects.filter((project) => project.archived);

  function handleCreated(project: ProjectSummary) {
    setCreating(false);
    refresh();
    notify(`Project “${project.name}” created.`);
  }

  return (
    <div className="view">
      <header className="view__head view__head--row">
        <div>
          <p className="eyebrow">Organise</p>
          <h1 className="view__title">Projects</h1>
          <p className="view__sub">A project groups the notes for one codebase, service, or piece of work.</p>
        </div>
        <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
          New project
        </button>
      </header>

      {loading && !data ? <LoadingLine>Loading projects…</LoadingLine> : null}
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {data ? (
        projects.length === 0 ? (
          <EmptyState title="No projects yet">
            <p>
              Start with a name for a codebase or piece of work. Only the name is required — a description and repository
              reference can come later.
            </p>
            <div className="empty-actions">
              <button type="button" className="btn btn--primary" onClick={() => setCreating(true)}>
                Create your first project
              </button>
            </div>
          </EmptyState>
        ) : (
          <>
            <section className="section" aria-labelledby="active-projects-title">
              <div className="section__head">
                <h2 id="active-projects-title">Active projects</h2>
                <span className="count-badge">{active.length}</span>
              </div>
              {active.length === 0 ? (
                <p className="quiet">Every project is archived. Restore one from the archived list below to capture notes in it again.</p>
              ) : (
                <ul className="project-list">
                  {active.map((project) => (
                    <ProjectRow key={project.id} project={project} />
                  ))}
                </ul>
              )}
            </section>

            {archived.length > 0 ? (
              <section className="section" aria-labelledby="archived-projects-title">
                <div className="section__head">
                  <h2 id="archived-projects-title">Archived projects</h2>
                  <span className="count-badge">{archived.length}</span>
                </div>
                <p className="quiet">Archived projects keep their notes. Open one to restore it.</p>
                <ul className="project-list">
                  {archived.map((project) => (
                    <ProjectRow key={project.id} project={project} />
                  ))}
                </ul>
              </section>
            ) : null}
          </>
        )
      ) : null}

      <Dialog
        open={creating}
        title="New project"
        description="Projects keep notes organised. Only the name is required."
        onClose={() => setCreating(false)}
      >
        {creating ? (
          <ProjectForm mode="create" onSaved={handleCreated} onCancel={() => setCreating(false)} />
        ) : null}
      </Dialog>
    </div>
  );
}

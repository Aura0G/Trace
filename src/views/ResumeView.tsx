import { useMemo } from 'react';
import type { ProjectSummary } from '../../shared/types';
import api from '../api';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteCard } from '../components/NoteCard';
import { useApp } from '../lib/app-context';
import { pluralize } from '../lib/format';
import { Link } from '../lib/router';
import { useAsync } from '../lib/useAsync';

const EMPTY_PROJECTS: ProjectSummary[] = [];
const RECENT_LIMIT = 6;
const FOLLOW_UP_PREVIEW = 4;

export function ResumeView() {
  const { version } = useApp();
  const { data, loading, error, reload } = useAsync(
    () => Promise.all([api.getResume(RECENT_LIMIT), api.listProjects(true)]),
    [version],
  );

  const resume = data ? data[0] : null;
  const allProjects = data ? data[1] : EMPTY_PROJECTS;

  const projectsById = useMemo(() => {
    const map = new Map<string, ProjectSummary>();
    for (const project of allProjects) map.set(project.id, project);
    return map;
  }, [allProjects]);

  return (
    <div className="view">
      <header className="hero">
        <p className="eyebrow">Resume work</p>
        <h1 className="hero-title">Pick up where your thinking left off.</h1>
        <p className="hero-sub">
          Recent notes, follow-ups you recorded, and the projects they belong to — stored on this Trace server.
        </p>
        <div className="hero-actions">
          <Link to="/notes/new" className="btn btn--primary">
            New note
          </Link>
          <Link to="/notes" className="btn">
            Search notes
          </Link>
        </div>
      </header>

      {loading && !resume ? <LoadingLine>Loading your notes…</LoadingLine> : null}
      {error ? <ErrorBox message={error} onRetry={reload} /> : null}

      {resume ? (
        resume.projects.length === 0 && resume.recent.length === 0 ? (
          <EmptyState title="Nothing to resume yet">
            <p>
              Create a project for a codebase, service, or piece of work, then capture your first note. Trace keeps
              recently updated notes and recorded follow-ups here.
            </p>
            <div className="empty-actions">
              <Link to="/projects" className="btn btn--primary">
                Create a project
              </Link>
              <Link to="/notes/new" className="btn">
                New note
              </Link>
            </div>
          </EmptyState>
        ) : (
          <>
            <section className="section" aria-labelledby="followups-title">
              <div className="section__head">
                <h2 id="followups-title">Open follow-ups</h2>
                <span className="count-badge">{resume.followUps.length}</span>
                {resume.followUps.length > FOLLOW_UP_PREVIEW ? (
                  <Link className="section__link" to="/notes?type=follow-up">
                    View all follow-ups
                  </Link>
                ) : null}
              </div>
              {resume.followUps.length === 0 ? (
                <p className="quiet">
                  No open follow-ups recorded. Add a next action to any note — or use the Follow-up type — when there is
                  something to pick up later.
                </p>
              ) : (
                <div className="note-list">
                  {resume.followUps.slice(0, FOLLOW_UP_PREVIEW).map((note) => (
                    <NoteCard key={note.id} note={note} project={projectsById.get(note.projectId)} />
                  ))}
                </div>
              )}
            </section>

            <section className="section" aria-labelledby="recent-title">
              <div className="section__head">
                <h2 id="recent-title">Recently updated</h2>
                <Link className="section__link" to="/notes">
                  Search all notes
                </Link>
              </div>
              {resume.recent.length === 0 ? (
                <p className="quiet">
                  No notes yet. <Link to="/notes/new">Capture your first note.</Link>
                </p>
              ) : (
                <div className="note-list">
                  {resume.recent.map((note) => (
                    <NoteCard key={note.id} note={note} project={projectsById.get(note.projectId)} />
                  ))}
                </div>
              )}
            </section>

            <section className="section" aria-labelledby="projects-title">
              <div className="section__head">
                <h2 id="projects-title">Projects</h2>
                <Link className="section__link" to="/projects">
                  All projects
                </Link>
              </div>
              {resume.projects.length === 0 ? (
                <p className="quiet">
                  No active projects. <Link to="/projects">Create or restore a project.</Link>
                </p>
              ) : (
                <div className="project-grid">
                  {resume.projects.map((project) => (
                    <Link
                      key={project.id}
                      to={`/projects/${encodeURIComponent(project.id)}`}
                      className="project-tile"
                    >
                      <span className="project-tile__name">{project.name}</span>
                      <span className="project-tile__meta">
                        {pluralize(project.noteCount, 'note')} · {pluralize(project.followUpCount, 'follow-up')}
                      </span>
                      {project.repository ? <span className="project-tile__repo mono">{project.repository}</span> : null}
                    </Link>
                  ))}
                </div>
              )}
            </section>
          </>
        )
      ) : null}
    </div>
  );
}

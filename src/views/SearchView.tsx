import { useEffect, useMemo, useRef, useState } from 'react';
import { isNoteType, NOTE_TYPE_LABELS, NOTE_TYPES, type NoteType, type ProjectSummary } from '../../shared/types';
import api from '../api';
import { EmptyState, ErrorBox, LoadingLine } from '../components/Feedback';
import { NoteCard } from '../components/NoteCard';
import { useApp } from '../lib/app-context';
import { pluralize } from '../lib/format';
import { Link, useSearchParamsState } from '../lib/router';
import { useAsync } from '../lib/useAsync';

const EMPTY_PROJECTS: ProjectSummary[] = [];

export function SearchView() {
  const { params, update } = useSearchParamsState();
  const { version } = useApp();
  const inputRef = useRef<HTMLInputElement>(null);

  const [queryInput, setQueryInput] = useState(params.q);
  const [debouncedQ, setDebouncedQ] = useState(params.q);

  // Keep the input in sync when the URL changes from outside typing (Clear, Back/Forward, shortcuts).
  useEffect(() => {
    setQueryInput(params.q);
  }, [params.q]);

  // Let typing settle briefly before querying, while the input itself stays instant.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQ(params.q), 160);
    return () => window.clearTimeout(timer);
  }, [params.q]);

  useEffect(() => {
    if (params.focusSearch) inputRef.current?.focus();
  }, [params.focusSearch]);

  const { data: projectsData } = useAsync(() => api.listProjects(true), [version]);
  const projects = projectsData ?? EMPTY_PROJECTS;
  const projectsById = useMemo(() => {
    const map = new Map<string, ProjectSummary>();
    for (const project of projects) map.set(project.id, project);
    return map;
  }, [projects]);

  const selectedProject = projects.find((project) => project.id === params.project);
  const effectiveType: NoteType | '' = isNoteType(params.type) ? params.type : '';
  const includeArchived = params.archived || selectedProject?.archived === true;

  const {
    data,
    loading,
    error,
    reload,
  } = useAsync(
    () =>
      api.listNotes({
        q: debouncedQ.trim() || undefined,
        projectId: params.project || undefined,
        type: effectiveType || undefined,
        includeArchived,
      }),
    [debouncedQ, params.project, effectiveType, includeArchived, version],
  );

  const isFiltered = Boolean(params.q.trim() || params.project || effectiveType || params.archived);

  const clearFilters = () => {
    update({ q: '', project: '', type: '', archived: false }, { replace: false });
    setQueryInput('');
    setDebouncedQ('');
    inputRef.current?.focus();
  };

  const searchTerms: string[] = [];
  if (params.q.trim()) searchTerms.push(`matching “${params.q.trim()}”`);
  if (effectiveType) searchTerms.push(`of type ${NOTE_TYPE_LABELS[effectiveType]}`);
  if (selectedProject) searchTerms.push(`in ${selectedProject.name}`);
  const summary = data ? `${pluralize(data.total, 'note')}${searchTerms.length ? ` ${searchTerms.join(' ')}` : ''}` : '';

  return (
    <div className="view">
      <header className="view__head">
        <p className="eyebrow">Search</p>
        <h1 className="view__title">Search notes</h1>
        <p className="view__sub">Search titles and note content, then narrow by project or note type.</p>
      </header>

      <section className="search-panel" aria-label="Search and filters">
        <div className="field">
          <label htmlFor="note-search">Search notes</label>
          <div className="search-input">
            <svg
              className="search-input__icon"
              viewBox="0 0 20 20"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              aria-hidden="true"
            >
              <circle cx="9" cy="9" r="5.5" />
              <path d="M13.5 13.5L17 17" />
            </svg>
            <input
              id="note-search"
              ref={inputRef}
              type="search"
              value={queryInput}
              onChange={(event) => {
                const value = event.target.value;
                setQueryInput(value);
                update({ q: value }, { replace: true });
              }}
              onKeyDown={(event) => {
                if (event.key === 'Escape' && queryInput) {
                  event.preventDefault();
                  setQueryInput('');
                  update({ q: '' }, { replace: true });
                }
              }}
              placeholder="Titles and content — e.g. retry backoff"
              autoComplete="off"
              spellCheck={false}
              aria-describedby="note-search-hint"
            />
          </div>
          <p className="field-hint" id="note-search-hint">
            Press <kbd>/</kbd> from anywhere to jump here. Press Esc to clear the query.
          </p>
        </div>

        <div className="filters">
          <div className="field filters__project">
            <label htmlFor="filter-project">Project</label>
            <select
              id="filter-project"
              value={params.project}
              onChange={(event) => update({ project: event.target.value }, { replace: false })}
            >
              <option value="">All projects</option>
              {projects.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.name}
                  {project.archived ? ' (archived)' : ''}
                </option>
              ))}
            </select>
          </div>

          <fieldset className="field filters__type">
            <legend>Note type</legend>
            <div className="chip-row">
              <label className={`filter-chip${effectiveType === '' ? ' is-selected' : ''}`}>
                <input
                  type="radio"
                  name="type-filter"
                  value=""
                  checked={effectiveType === ''}
                  onChange={() => update({ type: '' }, { replace: false })}
                />
                <span>All types</span>
              </label>
              {NOTE_TYPES.map((type) => (
                <label key={type} className={`filter-chip${effectiveType === type ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="type-filter"
                    value={type}
                    checked={effectiveType === type}
                    onChange={() => update({ type }, { replace: false })}
                  />
                  <span>{NOTE_TYPE_LABELS[type]}</span>
                </label>
              ))}
            </div>
          </fieldset>

          <label className="checkbox filters__archived">
            <input
              type="checkbox"
              checked={includeArchived}
              disabled={selectedProject?.archived === true}
              onChange={(event) => update({ archived: event.target.checked }, { replace: false })}
            />
            <span>Include notes from archived projects</span>
          </label>
        </div>

        <div className="search-panel__foot">
          <p className="results-summary" role="status" aria-live="polite">
            {loading ? 'Searching notes…' : summary}
          </p>
          {isFiltered ? (
            <button type="button" className="btn btn--small" onClick={clearFilters}>
              Clear search and filters
            </button>
          ) : null}
        </div>
      </section>

      {error ? <ErrorBox message={error} onRetry={reload} /> : null}
      {loading && !data && !error ? <LoadingLine>Searching notes…</LoadingLine> : null}

      {!error && data && data.notes.length === 0 ? (
        isFiltered ? (
          <EmptyState title="No matching notes">
            <p>Nothing matches the current search and filters. Try fewer words, a different project, or another type.</p>
            <div className="empty-actions">
              <button type="button" className="btn" onClick={clearFilters}>
                Clear search and filters
              </button>
            </div>
          </EmptyState>
        ) : (
          <EmptyState title="No notes yet">
            <p>Capture your first note and it will show up in search right away.</p>
            <div className="empty-actions">
              <Link to="/notes/new" className="btn btn--primary">
                New note
              </Link>
            </div>
          </EmptyState>
        )
      ) : null}

      {data && data.notes.length > 0 ? (
        <div className="note-list">
          {data.notes.map((note) => (
            <NoteCard key={note.id} note={note} project={projectsById.get(note.projectId)} />
          ))}
        </div>
      ) : null}

      <p className="view-foot">
        Results read from the notes saved on this Trace server. Opening a note and returning keeps your search and
        filters.
      </p>
    </div>
  );
}

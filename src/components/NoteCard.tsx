import { NOTE_TYPE_LABELS, type Note, type ProjectSummary } from '../../shared/types';
import { excerpt, formatDateTime, relativeTime } from '../lib/format';
import { Link } from '../lib/router';

export interface NoteCardProps {
  note: Note;
  project?: ProjectSummary;
  showProject?: boolean;
}

export function NoteCard({ note, project, showProject = true }: NoteCardProps) {
  return (
    <article className="note-card">
      <Link to={`/notes/${encodeURIComponent(note.id)}`} className="note-card__link">
        <div className="note-card__meta">
          <span className={`type-chip type-chip--${note.type}`}>{NOTE_TYPE_LABELS[note.type]}</span>
          {showProject && project ? <span className="note-card__project">{project.name}</span> : null}
          {project?.archived ? <span className="note-card__archived">Archived</span> : null}
          <time className="note-card__time" dateTime={note.updatedAt} title={`Updated ${formatDateTime(note.updatedAt)}`}>
            {relativeTime(note.updatedAt)}
          </time>
        </div>
        <h3 className="note-card__title">{note.title}</h3>
        <p className="note-card__excerpt">{excerpt(note.body)}</p>
        {note.nextAction ? (
          <p className="note-card__next">
            <span className="note-card__next-arrow" aria-hidden="true">
              →
            </span>
            <span>
              <span className="sr-only">Next action: </span>
              {note.nextAction}
            </span>
          </p>
        ) : null}
      </Link>
    </article>
  );
}

import { useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
  NOTE_TYPE_HINTS,
  NOTE_TYPE_LABELS,
  NOTE_TYPES,
  type Note,
  type NoteType,
  type ProjectSummary,
} from '../../shared/types';
import api, { ApiError, type NoteInput } from '../api';

export interface NoteFormProps {
  mode: 'create' | 'edit';
  projects: ProjectSummary[];
  initial?: Note;
  presetProjectId?: string;
  onSaved: (note: Note) => void;
  onCancel: () => void;
}

interface FormErrors {
  message: string;
  field?: string;
}

type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const INLINE_ERROR_FIELDS = new Set(['projectId', 'title', 'body', 'url']);
const FIELD_LABELS: Record<string, string> = {
  projectId: 'Project',
  title: 'Title',
  body: 'Note content',
  type: 'Note type',
  branch: 'Branch',
  ticket: 'Ticket or issue',
  filePath: 'File path',
  url: 'Link',
  nextAction: 'Next action',
};

function pickInitialProject(initial: Note | undefined, presetProjectId: string | undefined, options: ProjectSummary[]): string {
  const existingIds = new Set(options.map((project) => project.id));
  if (initial && existingIds.has(initial.projectId)) return initial.projectId;
  if (presetProjectId && existingIds.has(presetProjectId)) return presetProjectId;
  return options.find((project) => !project.archived)?.id ?? options[0]?.id ?? '';
}

export function NoteForm({ mode, projects, initial, presetProjectId, onSaved, onCancel }: NoteFormProps) {
  const idPrefix = useId();
  const selectableProjects = projects.filter((project) => !project.archived || project.id === initial?.projectId);

  const [projectId, setProjectId] = useState(() => pickInitialProject(initial, presetProjectId, selectableProjects));
  const [noteType, setNoteType] = useState<NoteType>(initial?.type ?? 'decision');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [body, setBody] = useState(initial?.body ?? '');
  const [branch, setBranch] = useState(initial?.branch ?? '');
  const [ticket, setTicket] = useState(initial?.ticket ?? '');
  const [filePath, setFilePath] = useState(initial?.filePath ?? '');
  const [url, setUrl] = useState(initial?.url ?? '');
  const [nextAction, setNextAction] = useState(initial?.nextAction ?? '');
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const [saving, setSaving] = useState(false);

  const refs = useRef<Record<string, FieldElement | null>>({});
  const fieldRef = (field: string) => (element: FieldElement | null) => {
    refs.current[field] = element;
  };
  function focusField(field?: string) {
    if (!field) return;
    const element = refs.current[field];
    if (element && !('disabled' in element && element.disabled)) element.focus();
  }

  function validate(): FormErrors | null {
    if (!projectId) return { message: 'Choose a project for this note.', field: 'projectId' };
    if (!title.trim()) return { message: 'Add a title so the note is easy to find later.', field: 'title' };
    if (!body.trim()) return { message: 'Write the note content before saving.', field: 'body' };
    const trimmedUrl = url.trim();
    if (trimmedUrl && !/^https?:\/\/\S+$/i.test(trimmedUrl)) {
      return { message: 'Link must be a full URL starting with http:// or https://.', field: 'url' };
    }
    return null;
  }

  function applyServerError(error: unknown) {
    if (error instanceof ApiError) {
      setErrors({ message: error.message, field: error.field });
      if (error.field) focusField(error.field);
    } else {
      setErrors({ message: 'Trace could not save this note. Your text is still here — try again.' });
    }
    setSaving(false);
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const problem = validate();
    if (problem) {
      setErrors(problem);
      focusField(problem.field);
      return;
    }

    setSaving(true);
    setErrors(null);
    const input: NoteInput = { projectId, title, body, type: noteType, branch, ticket, filePath, url, nextAction };

    try {
      const saved = mode === 'edit' && initial ? await api.updateNote(initial.id, input) : await api.createNote(input);
      onSaved(saved);
    } catch (error) {
      applyServerError(error);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      event.currentTarget.requestSubmit();
    }
  }

  const showSummaryError = errors && !(errors.field && INLINE_ERROR_FIELDS.has(errors.field));
  const fieldMessage = (field: string): string | null => (errors?.field === field ? errors.message : null);

  return (
    <form className="form note-form" onSubmit={handleSubmit} onKeyDown={handleKeyDown} noValidate>
      {showSummaryError ? (
        <p className="form-error" role="alert">
          {errors.message}
        </p>
      ) : null}

      <div className="note-form__top">
        <div className="field">
          <label htmlFor={`${idPrefix}-project`}>
            Project <span className="req" aria-hidden="true">*</span>
          </label>
          <select
            id={`${idPrefix}-project`}
            ref={fieldRef('projectId')}
            value={projectId}
            onChange={(event) => setProjectId(event.target.value)}
            required
            aria-invalid={errors?.field === 'projectId' || undefined}
            aria-describedby={fieldMessage('projectId') ? `${idPrefix}-project-error` : undefined}
          >
            {selectableProjects.length === 0 ? <option value="">No projects yet</option> : null}
            {selectableProjects.map((project) => (
              <option key={project.id} value={project.id}>
                {project.name}
                {project.archived ? ' (archived)' : ''}
              </option>
            ))}
          </select>
          {fieldMessage('projectId') ? (
            <p className="field-error" id={`${idPrefix}-project-error`} role="alert">
              {errors?.message}
            </p>
          ) : null}
        </div>

        <fieldset className="field type-field">
          <legend className="field__legend">
            Note type <span className="req" aria-hidden="true">*</span>
          </legend>
          <div className="type-options">
            {NOTE_TYPES.map((type) => (
              <label key={type} className={`type-option${noteType === type ? ' is-selected' : ''}`}>
                <input
                  type="radio"
                  name="note-type"
                  value={type}
                  checked={noteType === type}
                  onChange={() => setNoteType(type)}
                />
                <span>{NOTE_TYPE_LABELS[type]}</span>
              </label>
            ))}
          </div>
          <p className="field-hint">{NOTE_TYPE_HINTS[noteType]}</p>
        </fieldset>
      </div>

      <div className="field">
        <label htmlFor={`${idPrefix}-title`}>
          Title <span className="req" aria-hidden="true">*</span>
        </label>
        <input
          id={`${idPrefix}-title`}
          ref={fieldRef('title')}
          type="text"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={160}
          required
          autoFocus={mode === 'create'}
          aria-invalid={errors?.field === 'title' || undefined}
          aria-describedby={fieldMessage('title') ? `${idPrefix}-title-error` : `${idPrefix}-title-hint`}
          placeholder="e.g. Retry queue drains slowly after the 14:20 deploy"
        />
        {fieldMessage('title') ? (
          <p className="field-error" id={`${idPrefix}-title-error`} role="alert">
            {errors?.message}
          </p>
        ) : (
          <p className="field-hint" id={`${idPrefix}-title-hint`}>
            Short and specific — search weighs titles first.
          </p>
        )}
      </div>

      <div className="field">
        <label htmlFor={`${idPrefix}-body`}>
          Note content <span className="req" aria-hidden="true">*</span>
        </label>
        <textarea
          id={`${idPrefix}-body`}
          ref={fieldRef('body')}
          rows={9}
          value={body}
          onChange={(event) => setBody(event.target.value)}
          required
          aria-invalid={errors?.field === 'body' || undefined}
          aria-describedby={fieldMessage('body') ? `${idPrefix}-body-error` : `${idPrefix}-body-hint`}
          placeholder="What happened, what you tried, or what you decided — and why."
        />
        {fieldMessage('body') ? (
          <p className="field-error" id={`${idPrefix}-body-error`} role="alert">
            {errors?.message}
          </p>
        ) : (
          <p className="field-hint" id={`${idPrefix}-body-hint`}>
            Plain text. Wrap commands or paths in backticks to show them in monospace.
          </p>
        )}
      </div>

      <fieldset className="context-fields">
        <legend>
          Context <span className="optional">optional</span>
        </legend>
        <p className="field-hint">
          Only fill in what you would want to see when you return to this note. Saving works without any of it.
        </p>

        <div className="field-grid">
          <div className="field">
            <label htmlFor={`${idPrefix}-branch`}>Branch</label>
            <input
              id={`${idPrefix}-branch`}
              ref={fieldRef('branch')}
              type="text"
              value={branch}
              onChange={(event) => setBranch(event.target.value)}
              maxLength={120}
              aria-invalid={errors?.field === 'branch' || undefined}
              className="mono-input"
              placeholder="e.g. fix/retry-backoff"
            />
          </div>
          <div className="field">
            <label htmlFor={`${idPrefix}-ticket`}>Ticket or issue</label>
            <input
              id={`${idPrefix}-ticket`}
              ref={fieldRef('ticket')}
              type="text"
              value={ticket}
              onChange={(event) => setTicket(event.target.value)}
              maxLength={120}
              aria-invalid={errors?.field === 'ticket' || undefined}
              className="mono-input"
              placeholder="e.g. TRI-204"
            />
          </div>
          <div className="field">
            <label htmlFor={`${idPrefix}-file`}>File path</label>
            <input
              id={`${idPrefix}-file`}
              ref={fieldRef('filePath')}
              type="text"
              value={filePath}
              onChange={(event) => setFilePath(event.target.value)}
              maxLength={300}
              aria-invalid={errors?.field === 'filePath' || undefined}
              className="mono-input"
              placeholder="e.g. workers/retry-queue.ts"
            />
          </div>
          <div className="field">
            <label htmlFor={`${idPrefix}-url`}>Link</label>
            <input
              id={`${idPrefix}-url`}
              ref={fieldRef('url')}
              type="url"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              maxLength={500}
              aria-invalid={errors?.field === 'url' || undefined}
              aria-describedby={fieldMessage('url') ? `${idPrefix}-url-error` : undefined}
              className="mono-input"
              placeholder="https://…"
            />
            {fieldMessage('url') ? (
              <p className="field-error" id={`${idPrefix}-url-error`} role="alert">
                {errors?.message}
              </p>
            ) : null}
          </div>
        </div>

        <div className="field">
          <label htmlFor={`${idPrefix}-next`}>Next action</label>
          <input
            id={`${idPrefix}-next`}
            ref={fieldRef('nextAction')}
            type="text"
            value={nextAction}
            onChange={(event) => setNextAction(event.target.value)}
            maxLength={500}
            aria-invalid={errors?.field === 'nextAction' || undefined}
            aria-describedby={`${idPrefix}-next-hint`}
            placeholder="e.g. Measure queue drain time after the backoff change"
          />
          <p className="field-hint" id={`${idPrefix}-next-hint`}>
            Something you actually recorded to do next. Notes with one appear under Open follow-ups on Resume work.
          </p>
        </div>
      </fieldset>

      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : mode === 'create' ? 'Save note' : 'Save changes'}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <span className="form-actions__hint">Ctrl/⌘ + Enter saves</span>
      </div>
    </form>
  );
}

import { useId, useRef, useState, type FormEvent } from 'react';
import type { ProjectSummary } from '../../shared/types';
import api, { ApiError, type ProjectInput } from '../api';

export interface ProjectFormProps {
  mode: 'create' | 'edit';
  projectId?: string;
  initial?: { name: string; description: string | null; repository: string | null };
  onSaved: (project: ProjectSummary) => void;
  onCancel: () => void;
}

interface FormErrors {
  message: string;
  field?: string;
}

export function ProjectForm({ mode, projectId, initial, onSaved, onCancel }: ProjectFormProps) {
  const idPrefix = useId();
  const [name, setName] = useState(initial?.name ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [repository, setRepository] = useState(initial?.repository ?? '');
  const [errors, setErrors] = useState<FormErrors | null>(null);
  const [saving, setSaving] = useState(false);

  const nameRef = useRef<HTMLInputElement>(null);
  const descriptionRef = useRef<HTMLTextAreaElement>(null);
  const repositoryRef = useRef<HTMLInputElement>(null);

  function focusField(field?: string) {
    if (field === 'name') nameRef.current?.focus();
    else if (field === 'description') descriptionRef.current?.focus();
    else if (field === 'repository') repositoryRef.current?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    if (!name.trim()) {
      setErrors({ message: 'Project name is required.', field: 'name' });
      nameRef.current?.focus();
      return;
    }

    setSaving(true);
    setErrors(null);
    const input: ProjectInput = { name, description, repository };

    try {
      const saved =
        mode === 'create' || !projectId ? await api.createProject(input) : await api.updateProject(projectId, input);
      onSaved(saved);
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors({ message: error.message, field: error.field });
        focusField(error.field);
      } else {
        setErrors({ message: 'Trace could not save this project. Your text is still here — try again.' });
      }
      setSaving(false);
    }
  }

  return (
    <form className="form" onSubmit={handleSubmit} noValidate>
      {errors ? (
        <p className="form-error" role="alert">
          {errors.message}
        </p>
      ) : null}

      <div className="field">
        <label htmlFor={`${idPrefix}-name`}>
          Name <span className="req" aria-hidden="true">*</span>
        </label>
        <input
          id={`${idPrefix}-name`}
          ref={nameRef}
          type="text"
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={120}
          required
          aria-invalid={errors?.field === 'name' || undefined}
          placeholder="e.g. Harborline API or Ticket TRI-204"
        />
        <p className="field-hint">A codebase, service, or piece of work you keep notes for.</p>
      </div>

      <div className="field">
        <label htmlFor={`${idPrefix}-description`}>Description</label>
        <textarea
          id={`${idPrefix}-description`}
          ref={descriptionRef}
          rows={3}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          maxLength={600}
          aria-invalid={errors?.field === 'description' || undefined}
          placeholder="What this project is and what notes about it tend to cover."
        />
      </div>

      <div className="field">
        <label htmlFor={`${idPrefix}-repository`}>Repository reference</label>
        <input
          id={`${idPrefix}-repository`}
          ref={repositoryRef}
          type="text"
          value={repository}
          onChange={(event) => setRepository(event.target.value)}
          maxLength={300}
          aria-invalid={errors?.field === 'repository' || undefined}
          placeholder="e.g. harborline/api — a name you recognise, not a clone URL"
        />
        <p className="field-hint">Optional label. Trace does not connect to or scan repositories.</p>
      </div>

      <div className="form-actions">
        <button type="submit" className="btn btn--primary" disabled={saving}>
          {saving ? 'Saving…' : mode === 'create' ? 'Create project' : 'Save changes'}
        </button>
        <button type="button" className="btn" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
      </div>
    </form>
  );
}

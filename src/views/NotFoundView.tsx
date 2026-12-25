import type { ReactNode } from 'react';
import { EmptyState } from '../components/Feedback';
import { Link } from '../lib/router';

export function NotFoundView({ title = 'Page not found', children }: { title?: string; children?: ReactNode }) {
  return (
    <div className="view">
      <EmptyState title={title}>
        {children ?? (
          <p>The page you tried to open does not exist. It may have moved, or the link may be incomplete.</p>
        )}
        <div className="empty-actions">
          <Link to="/" className="btn btn--primary">
            Resume work
          </Link>
          <Link to="/notes" className="btn">
            Search notes
          </Link>
        </div>
      </EmptyState>
    </div>
  );
}

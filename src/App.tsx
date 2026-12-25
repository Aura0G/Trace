import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppContext } from './lib/app-context';
import { Link, navigate, useLocation } from './lib/router';
import { EditNoteView } from './views/EditNoteView';
import { NewNoteView } from './views/NewNoteView';
import { NotFoundView } from './views/NotFoundView';
import { NoteDetailView } from './views/NoteDetailView';
import { ProjectDetailView } from './views/ProjectDetailView';
import { ProjectsView } from './views/ProjectsView';
import { ResumeView } from './views/ResumeView';
import { SearchView } from './views/SearchView';

interface Route {
  name: 'resume' | 'search' | 'new-note' | 'edit-note' | 'note' | 'projects' | 'project' | 'not-found';
  id?: string;
}

function matchRoute(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/';
  if (path === '/') return { name: 'resume' };
  if (path === '/notes') return { name: 'search' };
  if (path === '/notes/new') return { name: 'new-note' };
  if (path === '/projects') return { name: 'projects' };
  let match = /^\/projects\/([^/]+)$/.exec(path);
  if (match?.[1]) return { name: 'project', id: decodeURIComponent(match[1]) };
  match = /^\/notes\/([^/]+)\/edit$/.exec(path);
  if (match?.[1]) return { name: 'edit-note', id: decodeURIComponent(match[1]) };
  match = /^\/notes\/([^/]+)$/.exec(path);
  if (match?.[1]) return { name: 'note', id: decodeURIComponent(match[1]) };
  return { name: 'not-found' };
}

interface Toast {
  id: number;
  message: string;
}

function Wordmark() {
  return (
    <span className="wordmark" aria-label="Trace">
      <svg className="wordmark__mark" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
        <path d="M4 5h16" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <path d="M12 5v14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
        <circle cx="12" cy="19" r="1.6" fill="currentColor" />
      </svg>
      <span className="wordmark__text">Trace</span>
    </span>
  );
}

export function App() {
  const location = useLocation();
  const route = useMemo(() => matchRoute(location.pathname), [location.pathname]);
  const [version, setVersion] = useState(0);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const toastId = useRef(0);
  const toastTimers = useRef<number[]>([]);

  const refresh = useCallback(() => setVersion((value) => value + 1), []);
  const notify = useCallback((message: string) => {
    const id = ++toastId.current;
    setToasts((current) => [...current, { id, message }]);
    const timer = window.setTimeout(() => {
      setToasts((current) => current.filter((toast) => toast.id !== id));
    }, 4000);
    toastTimers.current.push(timer);
  }, []);

  useEffect(() => {
    return () => {
      toastTimers.current.forEach((timer) => window.clearTimeout(timer));
    };
  }, []);

  useEffect(() => {
    const title =
      route.name === 'resume'
        ? 'Trace — Pick up where your thinking left off'
        : route.name === 'search'
          ? 'Search notes · Trace'
          : route.name === 'new-note'
            ? 'New note · Trace'
            : route.name === 'edit-note'
              ? 'Edit note · Trace'
              : route.name === 'note'
                ? 'Note · Trace'
                : route.name === 'projects'
                  ? 'Projects · Trace'
                  : route.name === 'project'
                    ? 'Project · Trace'
                    : 'Page not found · Trace';
    document.title = title;
  }, [route.name]);

  // Move focus to the main region after route changes so keyboard and screen
  // reader users land on the new content instead of the navigation.
  const mainRef = useRef<HTMLElement>(null);
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    mainRef.current?.focus({ preventScroll: false });
  }, [location.pathname]);

  let content;
  switch (route.name) {
    case 'resume':
      content = <ResumeView />;
      break;
    case 'search':
      content = <SearchView />;
      break;
    case 'new-note':
      content = <NewNoteView />;
      break;
    case 'note':
      content = <NoteDetailView noteId={route.id!} />;
      break;
    case 'edit-note':
      content = <EditNoteView noteId={route.id!} />;
      break;
    case 'projects':
      content = <ProjectsView />;
      break;
    case 'project':
      content = <ProjectDetailView projectId={route.id!} />;
      break;
    default:
      content = <NotFoundView />;
  }

  const navClass = (active: boolean) => (active ? 'topnav__link is-active' : 'topnav__link');

  return (
    <AppContext.Provider value={{ refresh, version, notify }}>
      <div className="app">
        <a className="skip-link" href="#main">
          Skip to main content
        </a>

        <header className="topbar">
          <div className="topbar__inner">
            <Link to="/" className="brand" replace={false}>
              <Wordmark />
            </Link>
            <nav className="topnav" aria-label="Primary">
              <Link to="/" className={navClass(route.name === 'resume')}>
                Resume
              </Link>
              <Link to="/notes" className={navClass(route.name === 'search')}>
                Search
              </Link>
              <Link to="/projects" className={navClass(route.name === 'projects' || route.name === 'project')}>
                Projects
              </Link>
            </nav>
            <button
              type="button"
              className="btn btn--primary topbar__new"
              onClick={() => navigate('/notes/new')}
            >
              New note
            </button>
          </div>
        </header>

        <main id="main" className="main" ref={mainRef} tabIndex={-1}>
          {content}
        </main>

        <footer className="footer">
          <div className="footer__inner">
            <span className="wordmark wordmark--small">
              <span className="wordmark__text">Trace</span>
            </span>
            <p>Pick up where your thinking left off. Notes are stored locally on this Trace server — no accounts or sync.</p>
          </div>
        </footer>

        <div className="toasts" role="status" aria-live="polite">
          {toasts.map((toast) => (
            <div key={toast.id} className="toast">
              {toast.message}
            </div>
          ))}
        </div>
      </div>
    </AppContext.Provider>
  );
}

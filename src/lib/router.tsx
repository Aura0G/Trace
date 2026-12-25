import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type AnchorHTMLAttributes,
  type MouseEvent,
} from 'react';

export interface LocationState {
  pathname: string;
  search: string;
}

const NAVIGATE_EVENT = 'trace:navigate';

function readLocation(): LocationState {
  return { pathname: window.location.pathname, search: window.location.search };
}

export function navigate(to: string, options: { replace?: boolean } = {}): void {
  if (options.replace) {
    window.history.replaceState(null, '', to);
  } else {
    window.history.pushState(null, '', to);
  }
  window.dispatchEvent(new Event(NAVIGATE_EVENT));
}

export function useLocation(): LocationState {
  const [location, setLocation] = useState<LocationState>(readLocation);

  useEffect(() => {
    const sync = () => setLocation(readLocation());
    window.addEventListener('popstate', sync);
    window.addEventListener(NAVIGATE_EVENT, sync);
    return () => {
      window.removeEventListener('popstate', sync);
      window.removeEventListener(NAVIGATE_EVENT, sync);
    };
  }, []);

  return location;
}

type LinkProps = Omit<AnchorHTMLAttributes<HTMLAnchorElement>, 'href'> & {
  to: string;
  replace?: boolean;
};

/** Anchor that keeps normal browser affordances (new tab, copy link) but routes in-app. */
export function Link({ to, replace, onClick, children, ...rest }: LinkProps) {
  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    onClick?.(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(to, { replace });
  };

  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

export interface SearchParams {
  q: string;
  project: string;
  type: string;
  archived: boolean;
  focusSearch: boolean;
}

/** Reads the search view's filters from the URL so results survive opening a note and coming back. */
export function useSearchParamsState(): {
  params: SearchParams;
  update: (patch: Partial<Omit<SearchParams, 'focusSearch'>>, options?: { replace?: boolean }) => void;
} {
  const location = useLocation();
  const raw = useMemo(() => new URLSearchParams(location.search), [location.search]);

  const params: SearchParams = useMemo(
    () => ({
      q: raw.get('q') ?? '',
      project: raw.get('project') ?? '',
      type: raw.get('type') ?? '',
      archived: raw.get('archived') === '1',
      focusSearch: raw.get('focus') === 'search',
    }),
    [raw],
  );

  const update = useCallback(
    (patch: Partial<Omit<SearchParams, 'focusSearch'>>, options: { replace?: boolean } = {}) => {
      const next = new URLSearchParams(window.location.search);
      next.delete('focus');
      const merged: SearchParams = { ...params, ...patch };
      if (merged.q.trim()) next.set('q', merged.q);
      else next.delete('q');
      if (merged.project) next.set('project', merged.project);
      else next.delete('project');
      if (merged.type) next.set('type', merged.type);
      else next.delete('type');
      if (merged.archived) next.set('archived', '1');
      else next.delete('archived');
      const qs = next.toString();
      navigate(`/notes${qs ? `?${qs}` : ''}`, { replace: options.replace ?? true });
    },
    [params],
  );

  return { params, update };
}

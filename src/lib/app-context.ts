import { createContext, useContext } from 'react';

export interface AppContextValue {
  /** Increment after a mutation so sidebars and views refetch. */
  refresh: () => void;
  version: number;
  notify: (message: string) => void;
}

export const AppContext = createContext<AppContextValue>({
  refresh: () => undefined,
  version: 0,
  notify: () => undefined,
});

export function useApp(): AppContextValue {
  return useContext(AppContext);
}

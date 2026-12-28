import { createContext, useContext, useMemo, useState, type ReactNode } from "react";

export interface ShellState {
  /** What the search field holds; the mail page shows its results. */
  query: string;
  setQuery: (q: string) => void;
  /** The search field is open (the page's bars step away). */
  searching: boolean;
  setSearching: (searching: boolean) => void;
}

const ShellContext = createContext<ShellState | null>(null);

/** The shell's shared state: the search, kept while a result is open over it. */
export function MenuProvider({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const value = useMemo(() => ({ query, setQuery, searching, setSearching }), [query, searching]);
  return <ShellContext.Provider value={value}>{children}</ShellContext.Provider>;
}

/** The shell's state, for its bars and the page between them. */
export function useMenu() {
  const shell = useContext(ShellContext);
  if (!shell) throw new Error("useMenu needs a MenuProvider above it");
  return shell;
}

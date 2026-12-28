import { FloatingBar } from "./floating-bar.tsx";
import { useMenu } from "./menu-context.tsx";

/**
 * The open search field on the mail page, above the keyboard. The top bar's Search opens
 * it; it reopens with its query when the user comes back from one of its results.
 */
export function SearchBar() {
  const { query, setQuery, searching, setSearching } = useMenu();
  if (!searching) return null;
  return (
    <FloatingBar
      placeholder="Search mail"
      initial={{ query, focus: !query }}
      query={query}
      onSearch={setQuery}
      onStop={() => setSearching(false)}
    />
  );
}

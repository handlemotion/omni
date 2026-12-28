import { useNavigate, useSearch } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { SearchField, SearchInput } from "@/components/ui/search-field";
import { useShortcut } from "@/hooks/use-shortcuts.ts";
import { useWorkspaceSlug } from "@/hooks/use-workspaces.ts";
import { ariaKeyShortcuts } from "@/lib/shortcuts.ts";

/** Searches all mail on Enter; `/` focuses it. It holds the words of the search on screen. */
export function MailSearch() {
  const searched = (useSearch({ strict: false }) as { q?: string }).q ?? "";
  const [q, setQ] = useState(searched);
  const [last, setLast] = useState(searched);
  if (last !== searched) {
    setLast(searched);
    setQ(searched);
  }
  const input = useRef<HTMLInputElement>(null);
  const navigate = useNavigate();
  const workspace = useWorkspaceSlug();
  useShortcut("search", () => input.current?.select());
  return (
    <form
      role="search"
      className="w-52 min-w-0 max-lg:w-36 max-md:w-auto max-md:flex-1"
      onSubmit={(event) => {
        event.preventDefault();
        const words = q.trim();
        if (!words) return;
        input.current?.blur();
        void navigate({
          to: "/$workspace/mail/search",
          params: { workspace },
          search: { q: words },
        });
      }}
    >
      <SearchField aria-label="Search mail" value={q} onChange={setQ}>
        <SearchInput
          ref={input}
          placeholder="Search"
          aria-keyshortcuts={ariaKeyShortcuts("search")}
          className="rounded-full border-transparent bg-accent ps-8.5"
          onKeyDown={(event) => {
            if (event.key === "Escape") event.currentTarget.blur();
          }}
        />
      </SearchField>
    </form>
  );
}

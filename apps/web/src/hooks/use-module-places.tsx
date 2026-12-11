import { useRouter } from "@tanstack/react-router";
import { createContext, use, useEffect, useState, type ReactNode } from "react";
import { follow, loadPlaces, savePlaces, type ModulePlaces } from "@/lib/module-places.ts";
import { useWorkspaceSlug } from "./use-workspaces.ts";

const PlacesContext = createContext<ModulePlaces | null>(null);

/**
 * Keeps the page this window last showed in each module of the workspace, so the module
 * switcher (and `g` shortcuts) take you back there. Every page the shell settles on (a link,
 * Back, a redirect) becomes its module's place. Mount once around the shell.
 */
export function ModulePlacesProvider({ children }: { children: ReactNode }) {
  const workspace = useWorkspaceSlug();
  const router = useRouter();
  const [state, setState] = useState(() => ({ workspace, places: loadPlaces(workspace) }));
  if (state.workspace !== workspace) setState({ workspace, places: loadPlaces(workspace) });
  useEffect(() => {
    let asked: string | undefined;
    const offAsked = router.subscribe("onBeforeNavigate", (event) => {
      asked ??= event.toLocation.href;
    });
    const settle = () => {
      const href = router.state.location.href;
      const from = asked ?? href;
      asked = undefined;
      setState((now) => {
        const places = follow(now.places, href, from);
        return places === now.places ? now : { ...now, places };
      });
    };
    settle();
    const offResolved = router.subscribe("onResolved", settle);
    return () => {
      offAsked();
      offResolved();
    };
  }, [router]);
  useEffect(() => savePlaces(state.workspace, state.places), [state]);
  return <PlacesContext value={state.places}>{children}</PlacesContext>;
}

export function useModulePlaces() {
  const places = use(PlacesContext);
  if (!places) throw new Error("useModulePlaces outside ModulePlacesProvider");
  return places;
}

import { SearchRow } from "@/components/search/search-trigger";
import { SidebarSection } from "@/components/ui/sidebar";
import { MiniMonth } from "./mini-month.tsx";
import { TodoList } from "./todo-list.tsx";

/** The calendar's sidebar: the month, Search and the member's to-dos. */
export function CalendarNav() {
  return (
    <>
      <MiniMonth />
      <SidebarSection>
        <SearchRow />
      </SidebarSection>
      <TodoList />
    </>
  );
}

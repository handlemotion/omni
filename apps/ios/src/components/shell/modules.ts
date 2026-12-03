import type { ComponentType } from "react";
import {
  IconCalendarMark,
  IconDriveMark,
  IconMailMark,
  IconMeetingsMark,
  type ModuleMarkProps,
} from "@/components/brand/module-marks.tsx";
import type { ColorToken } from "@/theme/tokens.ts";
import type { Module } from "./menu-nav.ts";

export interface ModuleEntry {
  id: Module;
  label: string;
  mark: ComponentType<ModuleMarkProps>;
  color: ColorToken;
}

const MODULES: readonly ModuleEntry[] = [
  { id: "mail", label: "Mail", mark: IconMailMark, color: "moduleMail" },
  { id: "drive", label: "Drive", mark: IconDriveMark, color: "moduleDrive" },
  { id: "calendar", label: "Calendar", mark: IconCalendarMark, color: "moduleCalendar" },
  { id: "meetings", label: "Meetings", mark: IconMeetingsMark, color: "moduleMeetings" },
];

/** The modules in desktop rail order. */
export function useModules() {
  return MODULES;
}

import type { ComponentType } from "react";
import {
  IconCalendarFlat,
  IconDocumentFlat,
  IconEnvelopeFlat,
  IconFolderFlat,
  IconMicrophoneFlat,
} from "@/components/icons/modules";
import type { ModuleId } from "@/lib/modules.ts";

/** Each module's flat glyph, as the workspace switcher lists it. */
export const MODULE_MARKS: Record<ModuleId, ComponentType<{ className?: string }>> = {
  mail: IconEnvelopeFlat,
  files: IconFolderFlat,
  pages: IconDocumentFlat,
  calendar: IconCalendarFlat,
  meetings: IconMicrophoneFlat,
};

import type { ComponentType } from "react";
import {
  IconCalendarFlat,
  IconDocumentFlat,
  IconEnvelopeFlat,
  IconFolderFlat,
  IconMicrophoneFlat,
} from "@/components/icons/modules";
import type { ModuleId } from "@/lib/modules.ts";

/** Each module's flat glyph, as the module strip and the tabs draw it. */
export const MODULE_MARKS: Record<ModuleId, ComponentType<{ className?: string }>> = {
  mail: IconEnvelopeFlat,
  files: IconFolderFlat,
  pages: IconDocumentFlat,
  calendar: IconCalendarFlat,
  meetings: IconMicrophoneFlat,
};

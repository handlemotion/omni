/**
 * A Wok doc's type. Its body is Markdown, so search, agents, history and sync read it as text,
 * but it is a doc of its own: named without an extension, shown and opened as a page.
 */
export {
  opensAsDoc as isDocFile,
  isStoragePage as isOmniDoc,
  STORAGE_DOC_TYPE as DOC_TYPE,
} from "@omni/contracts/storage-types";

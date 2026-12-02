# Wok Pages

Wok Pages is the web workspace for writing. The module opens on the first space the member
can reach. A space lists its native pages in the main pane and under its name in the sidebar.
New Page creates a native page at the top of the selected space, or in private Drafts when
there is no selected space. Older root-level folders, uploads and files are available under
the space’s Files row, and their existing links keep working.

A page opens in the existing editor, with its draggable attachment cards directly below the
page text in the same scroll area. The header’s Attachments button opens a compact right
sidebar listing those same items. Opening an attachment preview keeps the editor on screen.
The cards retain the usual upload, folder, download and move controls. Files, folders and
subpages can be moved into a page, including by dropping them on a page title. An existing Wok doc is already a page
and keeps its ID, body, history and shares. Uploaded Markdown can still be edited and gains
attachment storage when converted to a Wok Page.

## Storage

- A page is an existing `text/vnd.omni.doc` file node that can also be the parent of storage
  nodes. Attachments follow the same workspace, name, cycle, access, trash and restore rules
  as other children. The page retains its native type when its content changes.
- `GET /api/storage/nodes?teamspace=<id>&type=page` filters before pagination. The unfiltered
  root listing and existing `/files` URLs remain supported.
- An upload directly into a page sets `pageAttachment: true` to create a visible child.
  Existing editor image uploads still use the inline path. Their nodes stay out of attachment
  listings and remain readable where an editor needs them. A shared page lists its attachments
  through its existing sharing door and download policy.
- Finder sync and ZIP exports still represent a page as a file. Page attachments are available
  in Wok, and moving a folder across the page boundary updates Finder visibility for its
  descendants. A folder selected directly for ZIP export still includes its regular files.
- The storage API, MIME type and MCP tool names remain compatible with existing clients.

The Pages navigation in this spec supersedes the Drive navigation in
[Teamspaces](teamspaces.md). [Docs](docs.md) still specifies the editor, exports and history.

# Wok design

Read this before you design or build any UI. It says where the design system lives and how to use
it. It holds no values: colors, sizes, and radii live in code, so they cannot drift from here.

## Sources of truth

| What               | Where                                                                                                                                                               |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The designs        | Figma, file [Wok](https://www.figma.com/design/TdBkazABvzieUn4TYp5wQk/Wok). Implement from it; when code and Figma disagree, ask.                                   |
| Tokens             | `apps/web/src/styles.css`. Raw values in `:root` (dark ones in its `prefers-color-scheme: dark` block), exposed to Tailwind as semantic classes in `@theme inline`. |
| Primitives         | `apps/web/src/components/ui/`: Intent UI components (React Aria + Tailwind), adapted to our tokens. Added with the shadcn CLI.                                      |
| Icons              | `apps/web/src/components/icons/`: the app's own marks (sign-in arrow, dashed log out, the modules' marks in `modules.tsx`, drawn to `ICONS.md`), nothing else.      |
| Icon set           | Central Icons (round outlined, radius 3, stroke 1.5), minimal glyphs: `@/components/icons/central`, `Icon<Name>`.                                                   |
| Feature components | `apps/web/src/components/<feature>/` (for example `auth/`): compositions of primitives. Routes render these and stay thin.                                          |
| Registry config    | `apps/web/components.json`. Add a primitive with `npx shadcn@latest add @intentui/<name>` from `apps/web`.                                                          |

## Rules

- **Never invent.** Build only what the Figma frame shows: no added text, borders, rings,
  shadows, opacity, offsets or sizes. Take every value from the frame (`get_design_context`) and
  check the result against Figma's own render, pixel for pixel. A state the frame doesn't show
  (error, sent, loading) is a question for the designer, not something to fill in.
- **Always use components.** Build from `components/ui` primitives. No raw `<button>`, `<input>`
  or hand-styled boxes in feature code. If a primitive can't express the design, change the
  primitive (a new variant or size) so every screen gets it, rather than overriding it in place.
- **Only semantic classes.** Use the token classes (`bg-background`, `bg-surface`,
  `text-foreground`, `text-muted-foreground`, `border-border`, `bg-primary`, `size-icon`, ...).
  Never hex values, arbitrary colors, or Tailwind palette colors (`gray-200`) in components.
- **Add a token only when a design uses it.** A new value goes into `styles.css` first, named for
  its role, not its look. Keep the file short.
- **Two themes, one set of tokens.** The app follows the system's appearance. Every raw value in
  `:root` that would read wrong on a dark ground gets its dark value in the dark block; a token
  built from others (`color-mix` of `foreground`, `background`) follows by itself, so mix with
  `background`, never `white`. In dark, raised things get lighter (material, then the card, then
  overlays), not shadowed. Text on an inverted fill takes that fill's own foreground
  (`tooltip-foreground`, `primary-foreground`, `media-foreground`), never `text-background`.
  What senders or files draw for a light page (an email's HTML, a logo) sits on `paper`, white
  in both themes. Check a change in both themes.
- **Background vs. surface.** `background` is the app canvas. `surface` is anything raised on it:
  cards, sidebars. Menus and popovers are solid `overlay` (white in light, a step above the card in dark).
- **The shell is flat.** The window is one rectangle: the sidebar, the page and a page's right
  panel sit edge to edge, square, with no gaps, margins or shadows, parted only by 1px hairlines
  in `border`. The sidebar and the bars sit on the window's material (`shell`: a light grey in a
  browser, the system's see-through sidebar material in the macOS app); the page and a panel's
  content are plain `background`. A page's own title row (the mail list's, Drive's, Calendar's,
  Settings') is plain `background` too, with no line under it, so the page reads as one surface
  from its title down. The sidebar's title row sits on `shell` with no line under it. Only a right
  panel's header (an open email's, a file's, an event's) is `BAR`: the opaque `bar` grey with a
  hairline under it (opaque so it stays grey even when the macOS window is translucent).
  The current nav row on the material is `shell-current` (white in light, a lighter warm step in
  dark), hovers use `shell-hover`, never a solid grey. A page's right panel goes in `ShellPanel`
  (`components/shell/shell-panel.tsx`). A column's resize grip (`ResizeGrip`) is a small pill
  floating just left of the hairline beside it, shown on hover, focus and drag; the hairline never changes.
  Rows, cards, pills, buttons and inputs inside a surface keep their rounding.
- **Tabs over the card, in the desktop app.** The desktop app has real tabs, as a browser does
  (`ShellTabs`, `components/shell/shell-tabs.tsx`): each tab is a place in the workspace, named
  and marked for the page it shows (a mail folder by its name, a module by its own), its close
  button shown only on hover, then a smaller + opening a new tab on the page in front, and the
  teammates at the row's far end. In a browser, which has tabs of its own, there is no tab row:
  the card runs from the window's top, inset as at its foot, and the teammates sit in each page's
  header before its actions (`PagePresence`). Notifications are a drawer from the window's right
  edge, opened by the inbox button at the sidebar's foot. The sidebar's first row is the module strip
  (`ModuleStrip`, `components/shell/module-strip.tsx`): a filled glyph per module on one track,
  the shown one a white island, as the Pages sidebar draws its views; under it, the shown
  module's nav. The tab in front is the card's white with its hairline, top corners rounded as
  the card's, and flares at its foot curving into the card's edge; the first tab sits flush with
  the card, whose corner goes square under it.
- **One top row.** The sidebar's title row, the page's header and a right panel's header are 44px
  bars at the window's top (`bar`), level.
- **Buttons in a page.** A page's own bars (a module's header, a panel's header) use bordered
  buttons (`outline`) or `primary`, icon-only ones included. A bare icon (`plain`, `ghost`) is
  for the outer shell and the rails only.
- **Brand.** The brand is orange (`brand`): sign-in, onboarding and its toasts. A primary
  button is light blue (`primary-button`). `primary` is the accent color: selected and active components, with
  `primary-foreground` text on it. Use it sparingly; most controls are neutral.
- **Inputs stay calm.** Focus shows as a `ring`-colored border only: no glow, no tint.
- **Control sizes.** Buttons and inputs share a size scale: `md` is the default, `lg` the larger
  one. Pick the size the frame shows; don't resize a control with classes.
- **Destructive actions.** `<Button intent="danger">`: filled red with a darker edge. Use it only
  for actions that delete or can't be undone, and say what happens on the button itself.
- **Icons come from Central Icons.** Except the module marks above, every icon is a Central glyph exported from
  `@/components/icons/central` under our own `Icon<Name>` (add one there if it's missing). Never
  draw an icon inline, paste SVG paths, or add a one-off icon file; when a glyph looks wrong, pick
  another Central glyph. Where a glyph comes in sizes (`Small`, `Medium`, `Large`), use `Medium`,
  always: it matches the rest of the set. The glyphs come from Central's npm packages, never from
  this repository: copying a glyph's SVG into the repo would publish it, which Central's licence
  forbids.
- **Module marks.** A module itself (its tile in the module strip, a tab showing one of its pages)
  is drawn with its mark: the app's own flat two-tone icon in the module's colours
  (`components/icons/modules.tsx`, the `mark-*` tokens), at `size-icon`, in colour whatever the
  state. Draw a new module's mark to `ICONS.md`. They are for modules only; every other icon is
  Central.
- **Filled glyphs in the sidebar.** Sidebar rows (each module's places, lists and trees, Drive's
  folders and Favorites included), a tab of a page no module owns (Settings), the
  - menu's rows and the rows of the menu the sidebar's New opens use Central's filled glyphs (`central-icons-filled`, exported as `Icon<Name>Filled`), at
    `size-icon`, in the row's text colour. Everywhere else icons are outlined.
- **File types a brand owns show its mark.** PDF, Word, Excel and PowerPoint files show their
  brand's icon from svgl (`@ridemountainpig/svgl-react`), in its own colours, wherever a file's
  type is drawn: `FileGlyph` and `FileTile` for files, `AttachmentGlyph` for attachment chips
  (`components/storage/file-glyph.tsx`). Every other type stays a Central glyph. Add a brand mark
  there, never at the call site. The one exception is the sidebar: its file and folder rows take
  the type's filled glyph (`SidebarGlyph`), no brand marks.
- **Keys.** A shortcut is printed with `Keys` (`components/ui/keys.tsx`, from dorks): one `Kbd`
  chip per key, ⌘ ⇧ ⌥ as glyphs. Never a bare letter or a hand-styled key.
- **Menus.** Every menu item leads with an icon (14px, muted, the label after it); a menu
  without icons is not allowed. A person, workspace or mailbox leads with its avatar instead.
  `SettingsRowMenu` requires an `icon` per item, so a missing one fails the type check.
- **DNS records.** `DnsRecordsTable` (`components/domain/dns-records-table.tsx`), everywhere
  records are shown: one row per record with its Type, Name and Value labelled, a status badge,
  and a copy button on each value. Never a value without its record type.
- **Inset actions.** An action inside a field (submit arrow, clear, reveal) is
  `<Button size="inset">` placed in an `InputGroup`; the group handles position and padding.
- **Balance, measured in ink.** Every UI change follows the `design-balance` skill
  (`.claude/skills/design-balance`): plan each mark's distance from the edges of its own box,
  measure the rendered pixels with its scripts (not element boxes), fix tightness by adding room,
  and keep detail minimal (no restating subtitles, no status lines under fields). Report the
  numbers.
- **Balanced padding.** Equal padding on opposite sides of a container, and the same gap between
  siblings of the same kind. Take spacing from the Tailwind scale.
- **Optical alignment.** Center things where they look centered, not where the math puts them
  (a card sits slightly above the true middle; an icon aligns to the text's cap height). When you
  nudge for optics, leave a short comment saying so.
- **Surfaces.** Lists, card grids, sections, sidebar trees, detail panels and page headers follow
  the `surface-patterns` skill (`.claude/skills/surface-patterns`): two type sizes per surface,
  the gap scale, floating rows, one card, and the layout traps it lists.
- **Tactility.** Depth, press and motion follow the `tactile-design` skill
  (`.claude/skills/tactile-design`), layered on the Figma look without restyling it: cards keep
  their subtle border and never take a drop shadow; a primary button is flat (its fill,
  `primary-button`, edge to edge, no highlight); other buttons get their depth from a darker
  edge and an inset top highlight (`--shadow-button`), with no outer drop; overlays use
  `--shadow-overlay`, never a big soft blur; buttons squeeze to `scale(.97)` on native `:active`
  (not React Aria's `pressed`), except menu triggers; menus
  grow from their trigger; motion uses the `ease-out` curve and has a reduced-motion path. The
  skill's colours, wells and grounds don't apply: Figma and the tokens decide the look.
- **Loading.** Data that's on its way renders with `skullet` (`import { Skeleton } from "skullet/react"`),
  never a spinner or a skeleton div. An action in progress is `<Button isPending>`: it dims like a
  disabled button, a spinner takes the icon's place, and a text-only button shimmers its text.
- **Hover and current.** Icons are muted by default and turn `foreground` on hover. The item for the page you're on is _current_ (`isCurrent`,
  which sets `aria-current="page"`): foreground icon and the `accent` fill. "Selected" is for picking items in a list, not for navigation.
- **Weight.** Text is regular weight unless the design shows otherwise.
- **Numbers.** Counts, times and anything that lines up in a column use `tabular-nums`, so digits
  don't shift as values change.

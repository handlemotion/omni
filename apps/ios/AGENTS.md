# @omni/ios rules

Extends the root `AGENTS.md` and `DESIGN.md`. How to run it: `README.md`.

- Expo (SDK 58) with Expo Router. Screens live in `src/app/` and stay thin: they compose
  `src/components/` and call `src/lib/`. Visual decisions belong to Rodrigo, as on the web.
- Data comes only through `@omni/client` (`src/lib/api.ts`): the same typed routes and auth
  client as the web app. Never redefine a response shape; never call `fetch` on `/api` directly.
- TanStack Query for every read, keyed in one place. Every call names the app's workspace
  (`omni-workspace`, `src/lib/workspace.ts`), as a web tab names the one in its URL; switching
  workspace drops every cached answer but the workspace list.
- **Navigation.** The app is mail only (`docs/spec/modules.md`). The root page (`RootPage`,
  `src/components/shell/`) has one line at the top: the menu, every page and view as words with the
  shown one centred (`ViewLine`: two pages before the Inbox, the rest after), and Search. New message
  floats at the bottom right; there is no tab bar. The views sit side by side (`TabPager`, listed
  by `useRootViews`): a sideways swipe changes view, so no row or conversation has swipe actions.
  It is one route: the page, view and mailbox are its params (`useMenuPlace`). The menu
  (`RootMenu`) slides in from the left over the blurred page with large links to the same
  pages, the member's own under Views, and the workspace at its foot. Archive and All mail have no link, as in the web's sidebar.
  Mail is a native stack; a conversation and the settings draw their own top bar. The composer is
  a full page that slides up (`fullScreenModal`). Other menus open as native drawers
  (`formSheet`), which need a `ScrollView` first and at most one overlay after it, or their
  content disappears.
- **Surfaces.** Every page is white; a row is rounded and slightly inset, which shows while it is pressed.
  Buttons at the top of a page or drawer are bare muted icons (`HeaderButton`).
- **Tokens** live in `src/theme/tokens.ts` and mirror `apps/web/src/styles.css` under the same
  role names. Change the web value first. Screens use token names only: no hex values, no raw
  font sizes.
- **Components only.** Primitives are in `src/components/ui/` (`Text`, `Button`, `TextField`,
  `Screen`, `Skeleton`, ...). Feature code never styles a raw `Text` or `Pressable`; when a
  primitive can't express a design, add a variant to it.
- **Icons** are Central Icons' React Native build (the web's filled set: round, radius 3,
  stroke 1.5), re-exported from `src/components/icons.ts` under our own names. Its licence forbids
  publishing the glyphs, so this app stays closed source like the web app.
- **Loading**: `Skeleton` from `components/ui` (the web's `skullet` has no React Native build).
  An action in progress is `<Button isPending>`.
- **No inline context text** (root rule): titles, labels and controls only.
- Sign-in happens in the browser, as on the desktop: Continue opens the server's
  `/login?callback=<scheme>:///?state=…` in an `ASWebAuthenticationSession`, and every method
  there ends on the app's scheme with the session as `cookie`. `src/lib/session.ts` keeps it only
  for a state it issued (`apps/worker/e2e/ios-sign-in.e2e.test.ts` proves the server side).
- No unit tests here (`scripts/check-tests.mjs`). Prove a change by bundling it
  (`pnpm --filter @omni/ios build:check`) and running it against the local stack (`README.md`).
- **OTA updates (EAS Update).** JS/TS/UI changes merged to `main` ship to TestFlight in ~30s via
  `.github/workflows/ios-update.yml` on the `production` channel, gated by native fingerprint
  (`runtimeVersion: { policy: "fingerprint" }` with `fingerprint.config.js`). Native changes
  (new native modules, Expo SDK/plugin changes, Info.plist/entitlements) change the fingerprint and
  still need a full TestFlight build (`iOS release`). Keep `updates` env-gated on
  `OMNI_IOS_EAS_PROJECT_ID` in `app.config.ts` so self-hosters need no Expo account.

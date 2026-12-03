import type { BrowserContext, Page } from "playwright-core";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Tabs" });

/**
 * Makes the context's pages load as the desktop app's window, which alone has the shell's tabs: the
 * page sees a Tauri shell, whose calls all fail (`desktop.ts` logs and carries on).
 */
export async function asDesktopApp(context: BrowserContext) {
  await context.addInitScript(() => {
    Object.assign(window, {
      __TAURI_INTERNALS__: {
        invoke: () => Promise.reject(new Error("no desktop shell in this test")),
        transformCallback: () => 0,
        metadata: {
          currentWindow: { label: "main" },
          currentWebview: { windowLabel: "main", label: "main" },
        },
      },
    });
  });
}

/** Opens a new tab on the page in front, as + does. */
export async function newTab(page: Page) {
  const count = await tabs(page).locator("[data-tab]").count();
  await tabs(page).getByRole("button", { name: "New tab", exact: true }).click();
  await tabs(page).locator("[data-tab]").nth(count).waitFor();
}

/** Opens a module from the sidebar's strip (in the desktop app, in the tab in front). */
export async function openModule(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Modules" })
    .getByRole("link", { name, exact: true })
    .click();
}

/** Opens a module in a new tab: +, then the module in the strip. */
export async function openInNewTab(page: Page, name: string) {
  await newTab(page);
  await openModule(page, name);
}

/** Brings forward the tab named `label` (a mail folder's name, a module's). */
export async function selectTab(page: Page, label: string) {
  await tabs(page).getByRole("link", { name: label, exact: true }).click();
}

/** Waits until the tab in front is named `label`. */
export async function showsTab(page: Page, label: string) {
  await tabs(page).locator('[data-tab] a[aria-current="page"]', { hasText: label }).waitFor();
}

/** Opens the Notifications drawer with the inbox button at the sidebar's foot. */
export async function openNotifications(page: Page) {
  await page.getByRole("button", { name: /^Notifications/ }).click();
  await showsNotifications(page);
}

/** Waits until the Notifications drawer is open. */
export async function showsNotifications(page: Page) {
  await page.locator("#notifications-panel:not([inert])").waitFor();
}

/** The names of the tabs, in order. */
export const tabNames = (page: Page) => tabs(page).locator("[data-tab] a").allTextContents();

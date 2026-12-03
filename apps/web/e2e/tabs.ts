import type { Page } from "playwright-core";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Tabs" });

/** Opens a module (or Notifications) in a new tab, as the shell does from +: its menu, then the row. */
export async function openInNewTab(page: Page, name: string) {
  await tabs(page).getByRole("button", { name: "New tab", exact: true }).click();
  await page
    .getByRole("menu", { name: "New tab" })
    .getByRole("menuitem", { name, exact: true })
    .click();
}

/** Brings forward the tab named `label` (a mail folder's name, a module's, Notifications). */
export async function selectTab(page: Page, label: string) {
  await tabs(page).getByRole("link", { name: label, exact: true }).click();
}

/** Waits until the tab in front is named `label`. */
export async function showsTab(page: Page, label: string) {
  await tabs(page).locator('a[aria-current="page"]', { hasText: label }).waitFor();
}

import type { Page } from "playwright-core";

const tabs = (page: Page) => page.getByRole("navigation", { name: "Tabs" });

/** Opens a new tab on the page in front, as + does. */
export async function newTab(page: Page) {
  const count = await tabs(page).locator("[data-tab]").count();
  await tabs(page).getByRole("button", { name: "New tab", exact: true }).click();
  await tabs(page).locator("[data-tab]").nth(count).waitFor();
}

/** Opens a module from the sidebar's strip, in the tab in front. */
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

/** Brings Notifications, the pinned tab at the row's far end, forward. */
export async function openNotifications(page: Page) {
  await tabs(page)
    .getByRole("link", { name: /^Notifications/ })
    .click();
}

/** Waits until the pinned Notifications tab is in front. */
export async function showsNotifications(page: Page) {
  await tabs(page).locator('a[aria-current="page"][aria-label^="Notifications"]').waitFor();
}

/** The names of the tabs, in order, without the pinned one. */
export const tabNames = (page: Page) => tabs(page).locator("[data-tab] a").allTextContents();

/** Whether any tab but the pinned one is in front. */
export const anyTabInFront = async (page: Page) =>
  (await tabs(page).locator('[data-tab] a[aria-current="page"]').count()) > 0;

import type { Page } from "playwright-core";

/** The workspace switcher's trigger, which is also the module switcher. */
export const moduleSwitcher = (page: Page) =>
  page.getByRole("button", { name: /^Switch workspace, currently/ });

/** Opens a module from the workspace switcher's menu. */
export async function openModule(page: Page, name: string) {
  await moduleSwitcher(page).click();
  await page.getByRole("menuitem", { name, exact: true }).click();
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

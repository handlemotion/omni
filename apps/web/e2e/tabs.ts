import type { Page } from "playwright-core";

/** The workspace switcher's trigger. */
export const moduleSwitcher = (page: Page) =>
  page.getByRole("button", { name: /^Switch workspace, currently/ });

/** Opens a module from the module rail. */
export async function openModule(page: Page, name: string) {
  await page
    .getByRole("navigation", { name: "Modules" })
    .getByRole("link", { name, exact: true })
    .click();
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

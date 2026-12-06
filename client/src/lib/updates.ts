/** Fired to open the Updates dialog from anywhere (the ⋯ menu, the update pill). */
export const OPEN_UPDATES_EVENT = 'freellmapi:open-updates'

export function openUpdates(): void {
  window.dispatchEvent(new Event(OPEN_UPDATES_EVENT))
}

export const RELEASES_URL = 'https://github.com/Seif-Bob/freerouter-ai/releases/latest'

const STORE_PRODUCT_ID = (import.meta.env.VITE_MSSTORE_APP_ID as string | undefined)?.trim() || '9NXLPN85KVTD'

/** The Microsoft Store listing (set VITE_MSSTORE_APP_ID once Partner Center assigns a Product ID). */
export const STORE_URL = STORE_PRODUCT_ID
  ? `https://apps.microsoft.com/detail/${STORE_PRODUCT_ID}`
  : 'https://apps.microsoft.com/search?query=FreeRouter'

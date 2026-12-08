// LT4-Fork: eigenständige Implementierung (AGPL-3.0). Kein Docmost-Enterprise-Code.
import { unsubscribeBrowser } from "./push-browser";
import { unsubscribePush } from "./push-service";

/**
 * Beim Abmelden das Push-Abo dieses Browsers entfernen, damit auf geteilten
 * Geräten (z. B. Schulrechnern) keine Meldungen der vorigen Person ankommen.
 * Wartet höchstens 3 Sekunden, damit das Abmelden nie hängt.
 */
export async function dropBrowserPushOnLogout(): Promise<void> {
  const work = (async () => {
    try {
      const endpoint = await unsubscribeBrowser();
      if (endpoint) await unsubscribePush(endpoint);
    } catch {
      // Abmelden geht trotzdem weiter
    }
  })();
  await Promise.race([work, new Promise((r) => setTimeout(r, 3000))]);
}

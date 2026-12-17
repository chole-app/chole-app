// Chole Rank service worker: push notifications ONLY (PLAN.md §10).
// No fetch handler and no caching, so pages and Server Action responses are never served stale.

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let msg = { title: "Chole Rank", body: "", url: "/" };
  try {
    msg = { ...msg, ...event.data.json() };
  } catch {}
  const c = msg.confirm;
  event.waitUntil(
    self.registration.showNotification(msg.title, {
      body: msg.body || undefined,
      icon: "/icon-192.png",
      badge: "/badge-96.png", // white C on transparent: Android shows only the alpha
      // One notification per match: an edit replaces the "logged" one instead of stacking.
      tag: c ? `match-${c.matchId}` : undefined,
      // Buttons show on Android and desktop; iPhone ignores them and a tap opens the match.
      actions: c
        ? [
            { action: "confirm", title: c.confirmLabel },
            { action: "open", title: c.openLabel },
          ]
        : undefined,
      data: { url: msg.url, confirm: c },
    }),
  );
});

/**
 * Confirm straight from the notification, then open that match's page with a "confirmed" banner.
 * If confirming fails (logged out, already handled, network), open the match page as it stands.
 */
async function confirmFromNotification(c, url) {
  let ok = false;
  try {
    const res = await fetch(`/api/matches/${c.matchId}/confirm`, { method: "POST", credentials: "same-origin" });
    ok = res.ok;
  } catch {}
  const target = ok ? `${url}${url.includes("?") ? "&" : "?"}confirmed=1` : url;
  try {
    await openOrFocus(target);
  } catch {
    // The browser may refuse to open a window this late: at least say it worked.
    if (ok) {
      await self.registration.showNotification(c.doneTitle, {
        icon: "/icon-192.png",
        badge: "/badge-96.png",
        tag: `match-${c.matchId}`,
        data: { url: target },
      });
    }
  }
}

async function openOrFocus(url) {
  const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
  for (const w of windows) {
    if (new URL(w.url).origin === self.location.origin) {
      await w.focus();
      return w.navigate(url);
    }
  }
  return self.clients.openWindow(url);
}

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const data = event.notification.data || {};
  const url = new URL(data.url || "/", self.location.origin).href;
  if (event.action === "confirm" && data.confirm) {
    event.waitUntil(confirmFromNotification(data.confirm, url));
    return;
  }
  event.waitUntil(openOrFocus(url));
});

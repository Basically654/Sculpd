// public/sw.js
// Sculp'd Gym-Floor PWA Service Worker (Web Push & Rest Timer)

const CACHE_VERSION = "sculpd-v2.1.2";

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys.map((key) => {
            if (key !== CACHE_VERSION) {
              return caches.delete(key);
            }
          })
        );
      })
      .then(() => self.clients.claim())
  );
});

/**
 * 1. Web Push Event Handler (iOS 17+ Required Baseline)
 *
 * When the server sends Web Push via Apple APNs / Web Push protocol,
 * iOS wakes this Service Worker in the background and delivers the push event.
 * We extract notification content from the payload and display it immediately.
 */
self.addEventListener("push", (event) => {
  let title = "Rest complete! ⏱️";
  let body = "Your rest window is complete. Ready for next set.";
  let targetUrl = "/";
  let tag = "sculpd-rest-timer";
  let renotify = true;

  if (event.data) {
    try {
      const payload = event.data.json();

      // Support Declarative Web Push format (iOS 18.4+) or standard flat JSON (iOS 17 baseline)
      const notif = payload.notification || payload;

      if (notif.title) title = notif.title;
      if (notif.body) body = notif.body;
      if (notif.navigate) targetUrl = notif.navigate;
      else if (notif.url) targetUrl = notif.url;
      else if (notif.data?.url) targetUrl = notif.data.url;

      if (notif.tag) {
        tag = notif.tag;
      } else if (payload.timerId) {
        tag = `sculpd-rest-${payload.timerId}`;
      }
    } catch {
      const text = event.data.text();
      if (text) body = text;
    }
  }

  const options = {
    body,
    icon: "/icon-192.png",
    badge: "/icon-192.png",
    tag,
    renotify,
    requireInteraction: true,
    vibrate: [300, 100, 300, 100, 300],
    data: {
      url: targetUrl,
      timestamp: Date.now(),
    },
  };

  const showPromise = self.registration
    .showNotification(title, options)
    .catch((err) => {
      // iOS WebKit can reject if vibrate or requireInteraction is unsupported
      return self.registration.showNotification(title, {
        body,
        icon: "/icon-192.png",
        tag,
        data: {
          url: targetUrl,
          timestamp: Date.now(),
        },
      });
    });

  event.waitUntil(showPromise);
});

/**
 * 2. Notification Click Handler
 *
 * Brings the active workout window into focus, or opens the app directly
 * to the active workout screen when the user taps the Lock Screen notification.
 */
self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = event.notification.data?.url || "/";

  event.waitUntil(
    self.clients
      .matchAll({ type: "window", includeUncontrolled: true })
      .then((clientList) => {
        // If an existing Sculp'd window/tab is open, focus it and navigate to active workout
        for (const client of clientList) {
          if ("focus" in client) {
            return client.focus().then(() => {
              if (
                "navigate" in client &&
                targetUrl !== "/" &&
                !client.url.includes(targetUrl)
              ) {
                return client.navigate(targetUrl);
              }
            });
          }
        }
        // If no open client exists, open a new window directly to the workout
        if (self.clients.openWindow) {
          return self.clients.openWindow(targetUrl);
        }
      })
  );
});

let activeLocalTimer = null;

function buildNotificationText(exerciseName, nextSetNumber) {
  const title = exerciseName
    ? `Rest complete — ${exerciseName}`
    : "Rest complete! ⏱️";
  const body = nextSetNumber
    ? `Ready for Set ${nextSetNumber}`
    : "Your rest window is complete. Ready for next set.";
  return { title, body };
}

/**
 * 3. Client Message Handler
 *
 * Receives timer events from the client page:
 * - SCHEDULE_REST_TIMER: Sets local SW timer for background notification if SW stays active
 * - CANCEL_REST_TIMER: Clears timer and dismisses active rest notifications
 */
self.addEventListener("message", (event) => {
  if (!event.data || typeof event.data !== "object") return;

  const { type, id, restEndsAt, exerciseName, nextSetNumber, workoutUrl } = event.data;

  if (type === "SCHEDULE_REST_TIMER") {
    // Clear any previous active local timer
    if (activeLocalTimer) {
      clearTimeout(activeLocalTimer.timeoutId);
      activeLocalTimer = null;
    }

    const targetEndMs = restEndsAt || event.data.endTime || Date.now();
    const delay = Math.max(0, targetEndMs - Date.now());
    const timerTag = id ? `sculpd-rest-${id}` : "sculpd-rest-timer";

    const timeoutId = setTimeout(async () => {
      activeLocalTimer = null;
      try {
        // Check if app window is actively focused and visible
        const clientList = await self.clients.matchAll({
          type: "window",
          includeUncontrolled: true,
        });
        const hasVisibleFocusedClient = clientList.some(
          (c) => c.focused && c.visibilityState === "visible"
        );

        // If app is suspended, tab hidden, or phone locked: display notification
        if (!hasVisibleFocusedClient) {
          const { title, body } = buildNotificationText(exerciseName, nextSetNumber);
          try {
            await self.registration.showNotification(title, {
              body,
              icon: "/icon-192.png",
              badge: "/icon-192.png",
              tag: timerTag,
              renotify: true,
              requireInteraction: true,
              vibrate: [300, 100, 300, 100, 300],
              data: {
                url: workoutUrl || "/",
                timestamp: Date.now(),
              },
            });
          } catch {
            await self.registration.showNotification(title, {
              body,
              icon: "/icon-192.png",
              tag: timerTag,
              data: {
                url: workoutUrl || "/",
                timestamp: Date.now(),
              },
            });
          }
        }
      } catch (err) {
        console.warn("SW local rest notification error:", err);
      }
    }, delay);

    activeLocalTimer = { id, timeoutId, targetEndMs };
  } else if (type === "CANCEL_REST_TIMER") {
    if (activeLocalTimer && (!id || activeLocalTimer.id === id)) {
      clearTimeout(activeLocalTimer.timeoutId);
      activeLocalTimer = null;
    }

    const timerTag = id ? `sculpd-rest-${id}` : null;

    const dismissPromise = self.registration
      .getNotifications()
      .then((notifications) => {
        for (const notif of notifications) {
          if (
            !timerTag ||
            notif.tag === timerTag ||
            notif.tag === "sculpd-rest-timer" ||
            notif.tag === "sculpd-rest-notification"
          ) {
            notif.close();
          }
        }
      })
      .catch(() => {});

    if (event.waitUntil) {
      event.waitUntil(dismissPromise);
    }
  }
});

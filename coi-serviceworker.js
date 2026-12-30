/*! coi-serviceworker v0.1.7 - Guido Zuidhof, licensed under MIT */
let coepCredentialless = false;
if (typeof window === 'undefined') {
  self.addEventListener("install", () => self.skipWaiting());
  self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));
  self.addEventListener("message", (ev) => {
    if (ev.data && ev.data.type === "deregister") {
      self.registration.unregister().then(() => self.clients.matchAll()).then((clients) => {
        clients.forEach((client) => client.navigate(client.url));
      });
    }
  });
  self.addEventListener("fetch", function (e) {
    if (!/^https?:/i.test(e.request.url)) return;
    if (e.request.cache === "only-if-cached" && e.request.mode !== "same-origin") return;
    e.respondWith(
      fetch(e.request).then((res) => {
        if (res.status === 0) return res;
        const newHeaders = new Headers(res.headers);
        newHeaders.set("Cross-Origin-Embedder-Policy", coepCredentialless ? "credentialless" : "require-corp");
        if (!coepCredentialless) {
          newHeaders.set("Cross-Origin-Resource-Policy", "cross-origin");
        }
        newHeaders.set("Cross-Origin-Opener-Policy", "same-origin");
        const body = res.status === 204 || res.status === 205 || res.status === 304 ? null : res.body;
        return new Response(body, { status: res.status, statusText: res.statusText, headers: newHeaders });
      }).catch((err) => {
        console.error("COI service worker fetch failed:", e.request.url, err);
        return Response.error();
      })
    );
  });
} else {
  (() => {
    const reloadedBySelf = window.sessionStorage.getItem("coiReloadedBySelf");
    window.sessionStorage.removeItem("coiReloadedBySelf");
    window.__coiReloaded = Boolean(reloadedBySelf);

    const notifyError = (detail) => {
      window.__coiError = detail;
      window.dispatchEvent(new CustomEvent("coi-error", { detail }));
    };

    if (window.crossOriginIsolated) return;
    if (!window.isSecureContext) {
      notifyError("SharedArrayBuffer requires a secure context (HTTPS or localhost).");
      return;
    }
    if (!navigator.serviceWorker) {
      notifyError("This browser does not support Service Workers required for cross-origin isolation.");
      return;
    }

    const scriptUrl = (window.document.currentScript && window.document.currentScript.src) || "./coi-serviceworker.js";
    const reloadOnce = (reason) => {
      if (reloadedBySelf) {
        notifyError("Cross-origin isolation did not activate after reloading. Ensure coi-serviceworker.js is served at the site root and the page is not in a restricted iframe.");
        return;
      }
      window.sessionStorage.setItem("coiReloadedBySelf", reason);
      window.location.reload();
    };

    navigator.serviceWorker.register(scriptUrl, { updateViaCache: "none" }).then((registration) => {
      registration.addEventListener("updatefound", () => {
        const installing = registration.installing;
        if (!installing) return;
        installing.addEventListener("statechange", () => {
          if (installing.state === "activated" && !window.crossOriginIsolated) {
            reloadOnce("updatefound");
          }
        });
      });

      if (registration.active && !navigator.serviceWorker.controller) {
        reloadOnce("notcontrolled");
      } else if (registration.waiting && !navigator.serviceWorker.controller) {
        reloadOnce("waiting");
      } else if (navigator.serviceWorker.controller && !window.crossOriginIsolated) {
        reloadOnce("controlled-not-isolated");
      }
    }).catch((err) => {
      console.error("COOP/COEP Service Worker registration failed:", err);
      notifyError(err?.message || "Failed to register coi-serviceworker.js.");
    });
  })();
}

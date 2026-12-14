(() => {
  "use strict";

  function showBrandedSplash() {
    const plugin = window.Capacitor?.Plugins?.SplashScreen;
    if (!plugin || typeof plugin.show !== "function") return;

    // Android 12+ only permits the system icon splash at process launch.
    // The programmatic SplashScreen API is not subject to that restriction,
    // so show the full branded artwork over the WebView after the bridge is ready.
    Promise.resolve(plugin.show({
      autoHide: true,
      showDuration: 1600,
      fadeInDuration: 120,
      fadeOutDuration: 180,
    })).catch(() => {});
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", showBrandedSplash, { once: true });
  } else {
    showBrandedSplash();
  }
})();

(function () {
  var KEY = "omni:start-retries";
  var WAITS = [1000, 2000, 4000, 8000, 15000, 30000];
  var waiting = false;

  function tries() {
    try {
      return Number(sessionStorage.getItem(KEY)) || 0;
    } catch {
      return WAITS.length - 1;
    }
  }

  function count(value) {
    try {
      sessionStorage.setItem(KEY, String(value));
    } catch {
      return;
    }
  }

  function retry() {
    var tried = tries();
    setTimeout(
      function () {
        count(tried + 1);
        fetch(location.href, { cache: "no-store" }).then(function (response) {
          if (response.ok) location.reload();
          else retry();
        }, retry);
      },
      WAITS[Math.min(tried, WAITS.length - 1)],
    );
  }

  function onError(event) {
    var element = event.target;
    var needed =
      element instanceof HTMLScriptElement ||
      (element instanceof HTMLLinkElement && element.rel === "stylesheet");
    if (waiting || !needed) return;
    if (!new URL(element.src || element.href).pathname.startsWith("/assets/")) return;
    waiting = true;
    retry();
  }

  addEventListener("error", onError, true);
  addEventListener("load", function () {
    removeEventListener("error", onError, true);
    if (!waiting) count(0);
  });
})();

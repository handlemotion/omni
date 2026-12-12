(function () {
  var saved = null;
  try {
    saved = localStorage.getItem("theme");
  } catch {
    saved = null;
  }
  var dark =
    saved === "dark" || (saved !== "light" && matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
})();

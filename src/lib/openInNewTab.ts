/**
 * Open a URL in a new browser tab.
 *
 * Deliberately not `window.open(url, "_blank", features)`: embedded webviews
 * (e.g. the Universal Profile mobile app) treat scripted window.open calls as
 * a popup window, which they reserve for OAuth flows such as Google login and
 * which isn't a full browser. Clicking a real `<a target="_blank">` is handled
 * as an ordinary new-tab link navigation everywhere.
 */
export function openInNewTab(url: string): void {
  if (!url || typeof document === "undefined") return;
  const a = document.createElement("a");
  a.href = url;
  a.target = "_blank";
  a.rel = "noopener noreferrer";
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

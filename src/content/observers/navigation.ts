/**
 * Detects SPA navigation from an isolated-world content script, where
 * history.pushState cannot be patched. Uses the Navigation API when present
 * plus popstate and a cheap href poll as a safety net.
 */
export function watchNavigation(onChange: (href: string) => void, pollMs = 750): () => void {
  let last = location.href;
  const check = () => {
    if (location.href !== last) {
      last = location.href;
      onChange(last);
    }
  };
  const nav = (window as unknown as { navigation?: EventTarget }).navigation;
  const onNav = () => setTimeout(check, 0);
  nav?.addEventListener('navigatesuccess', onNav);
  window.addEventListener('popstate', onNav);
  const timer = setInterval(check, pollMs);
  return () => {
    nav?.removeEventListener('navigatesuccess', onNav);
    window.removeEventListener('popstate', onNav);
    clearInterval(timer);
  };
}

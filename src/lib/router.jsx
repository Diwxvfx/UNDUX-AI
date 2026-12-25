export function navigate(to) {
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (to !== current) window.history.pushState({}, "", to);
  window.dispatchEvent(new Event("undux:navigate"));
  const path = to.split(/[?#]/)[0];
  if (path === "/" || path === "/console" || path === "/setup") window.scrollTo(0, 0);
}

/** Navigate without adding a history entry (used for auth redirects). */
export function redirect(to) {
  const current = window.location.pathname + window.location.search + window.location.hash;
  if (to !== current) window.history.replaceState({}, "", to);
  window.dispatchEvent(new Event("undux:navigate"));
}

export function Link({ to, children, onClick, ...rest }) {
  function handleClick(event) {
    if (onClick) onClick(event);
    if (event.defaultPrevented) return;
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    if (to.startsWith("#")) return;
    event.preventDefault();
    navigate(to);
  }
  return (
    <a href={to} onClick={handleClick} {...rest}>
      {children}
    </a>
  );
}

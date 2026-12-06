import { $ } from "./dom";

// At <= 880px the question list is a modal drawer: while open, the quiz behind it is inert;
// while closed, the off-screen list itself is inert so Tab never walks into it.
const narrow = matchMedia("(max-width: 880px)");

export const isDrawerOpen = (): boolean => narrow.matches && $("sidebar").classList.contains("open");

function sync(): void {
  const sidebar = $("sidebar");
  const modal = narrow.matches;
  const open = modal && sidebar.classList.contains("open");
  sidebar.inert = modal && !open;
  $("quiz-main").inert = open;
  $("menu-toggle").setAttribute("aria-expanded", String(open));
  if (open) {
    sidebar.setAttribute("role", "dialog");
    sidebar.setAttribute("aria-modal", "true");
  } else {
    sidebar.removeAttribute("role");
    sidebar.removeAttribute("aria-modal");
  }
}

export function openDrawer(): void {
  $("sidebar").classList.add("open");
  sync();
  $("sb-close").focus();
}

/** One close path for Esc, the close button, the scrim and picking a question. */
export function closeDrawer(focusTo: HTMLElement = $("menu-toggle")): void {
  if (!$("sidebar").classList.contains("open")) return;
  $("sidebar").classList.remove("open");
  sync();
  if (narrow.matches) focusTo.focus();
}

export function initDrawer(): void {
  $("menu-toggle").onclick = openDrawer;
  $("sb-close").onclick = $("sb-scrim").onclick = () => closeDrawer();
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && isDrawerOpen()) { e.preventDefault(); closeDrawer(); }
  });
  // Back to desktop width: the list is a plain column again, nothing stays inert.
  narrow.addEventListener("change", () => {
    if (!narrow.matches) $("sidebar").classList.remove("open");
    sync();
  });
  sync();
}

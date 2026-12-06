import { svg } from "./icons";

// The theme button pins light/dark over the OS setting (CSS uses light-dark() + data-theme).
const THEME_KEY = "diagnostic-quiz-theme";
type Theme = "light" | "dark";

const isDark = (): boolean =>
  (document.documentElement.dataset.theme || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light")) === "dark";

function applyTheme(theme: string | null): void {
  if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  document.querySelectorAll<HTMLElement>(".theme-btn").forEach((b) => { b.innerHTML = svg(isDark() ? "light_mode" : "dark_mode"); });
}

export function initTheme(): void {
  try { applyTheme(localStorage.getItem(THEME_KEY)); } catch { applyTheme(null); }
  document.querySelectorAll<HTMLButtonElement>(".theme-btn").forEach((b) => {
    b.onclick = () => {
      const next: Theme = isDark() ? "light" : "dark";
      applyTheme(next);
      try { localStorage.setItem(THEME_KEY, next); } catch { /* storage unavailable */ }
    };
  });
}

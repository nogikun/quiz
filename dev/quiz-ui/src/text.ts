// Keep in sync with normalize_answer() in validate_quiz.py.
export function norm(s: unknown): string {
  return String(s == null ? "" : s).normalize("NFKC").replace(/\s+/g, " ").trim()
    .replace(/[。.]$/, "").trim().toLowerCase();
}

export function escHtml(s: unknown): string {
  return String(s == null ? "" : s)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Escaped text plus `code`, ```lang blocks, $math$, $$math$$ and **bold**. */
export function renderRich(text: string | null | undefined): string {
  if (text == null) return "";
  let src = String(text);
  const tokens: string[] = [];
  const hold = (htmlStr: string): string => {
    tokens.push(htmlStr);
    return "\u0000TOK" + (tokens.length - 1) + "\u0000";
  };
  src = src.replace(/```([a-zA-Z0-9_+-]*)\n([\s\S]*?)```/g, (_, lang: string, code: string) => {
    const langBar = lang ? `<div class="code-lang">${escHtml(lang)}</div>` : "";
    return hold(`<div class="code-block">${langBar}<pre><code>${escHtml(code.replace(/\n$/, ""))}</code></pre></div>`);
  });
  src = src.replace(/`([^`\n]+)`/g, (_, code: string) => hold(`<code class="inline-code">${escHtml(code)}</code>`));
  src = src.replace(/\$\$([\s\S]+?)\$\$/g, (_, tex: string) =>
    hold(`<div class="math-block" data-tex="${escHtml(tex.trim())}">${escHtml(tex.trim())}</div>`));
  src = src.replace(/\$(?!\s)([^$\n]+?)(?<!\s)\$/g, (_, tex: string) =>
    hold(`<span class="math-inline" data-tex="${escHtml(tex.trim())}">${escHtml(tex.trim())}</span>`));
  let out = escHtml(src);
  out = out.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  out = out.replace(/\n/g, "<br>");
  return out.replace(/\u0000TOK(\d+)\u0000/g, (_, idx: string) => tokens[Number(idx)] ?? "");
}

export const partsHtml = (parts: string[]): string => parts.map((p) => renderRich(p)).join("<br>");

/** Renders every [data-tex] under root with the inlined KaTeX, if the quiz has math. */
export function renderAllMath(root: ParentNode = document): void {
  const katex = window.katex;
  if (!katex) return;
  root.querySelectorAll<HTMLElement>("[data-tex]").forEach((el) => {
    if (el.dataset.katexDone === "1") return;
    try {
      katex.render(el.getAttribute("data-tex") || "", el, {
        displayMode: el.classList.contains("math-block"), throwOnError: false
      });
      el.dataset.katexDone = "1";
    } catch {
      /* keep the raw TeX */
    }
  });
}

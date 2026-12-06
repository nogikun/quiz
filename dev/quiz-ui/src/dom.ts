/** getElementById that fails loudly: every id passed here is part of template.html. */
export function $<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`#${id} が template.html にありません`);
  return el as T;
}

import { iconSvg, type IconName } from '@/shared/ui/icon-paths';

type Attrs = Record<string, string | number | boolean | undefined>;

/** Tiny element factory. User text is only ever set via textContent. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Attrs = {}, ...children: (Node | string | null)[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === undefined || v === false) continue;
    if (k === 'class') el.className = String(v);
    else el.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null) el.append(typeof c === 'string' ? document.createTextNode(c) : c);
  return el;
}

/** Icon element from the static, trusted icon set. */
export function icon(name: IconName, size = 16): HTMLSpanElement {
  const span = document.createElement('span');
  span.style.display = 'inline-flex';
  span.innerHTML = iconSvg(name, size); // static markup, no user data
  return span;
}

export function iconButton(name: IconName, label: string, extra: Attrs = {}): HTMLButtonElement {
  const b = h('button', { class: 'btn', type: 'button', title: label, 'aria-label': label, ...extra });
  b.append(icon(name));
  // Keep the page selection alive while clicking GLYPH controls.
  b.addEventListener('mousedown', (e) => e.preventDefault());
  return b;
}

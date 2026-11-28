// Small DOM helpers for the screens.
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Readonly<Record<string, string>> = {},
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k.startsWith('data-')) el.setAttribute(k, v);
    else el.setAttribute(k, v);
  }
  for (const c of children) el.append(c);
  return el;
}

export function button(
  label: string,
  testid: string,
  onClick: () => void,
  cls = 'btn',
): HTMLButtonElement {
  const b = h('button', { class: cls, type: 'button', 'data-testid': testid }, label);
  b.addEventListener('click', (e) => {
    e.stopPropagation();
    onClick();
  });
  return b;
}

/** "★★☆" with an accessible label. */
export function starRow(stars: number, label: string): HTMLElement {
  const el = h('span', { class: 'stars', 'aria-label': label, 'data-stars': String(stars) });
  for (let i = 1; i <= 3; i++)
    el.append(h('span', { class: i <= stars ? 'star on' : 'star' }, '★'));
  return el;
}

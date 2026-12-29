import { S, set } from './store.js';
export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];
export const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let timer;
export const hideToast = () => { if (!$('#toast button')) $('#toast').classList.remove('show'); };
export function toast(text, action) {
  const t = $('#toast');
  t.textContent = text;
  if (action) { const b = document.createElement('button'); b.type = 'button'; b.textContent = action.label; b.onclick = () => { t.classList.remove('show'); action.run(); }; t.append(b); }
  t.classList.add('show'); clearTimeout(timer);
  timer = setTimeout(() => t.classList.remove('show'), action?.ms ?? (action ? 15000 : 3200));
}

const system = matchMedia('(prefers-color-scheme: dark)');
export const theme = {
  apply() {
    const t = S.settings.theme === 'auto' ? (system.matches ? 'dark' : 'light') : S.settings.theme;
    document.documentElement.dataset.theme = t;
    document.documentElement.dataset.look = S.settings.look;
    $('meta[name=theme-color]').content = getComputedStyle(document.documentElement).getPropertyValue(document.body.dataset.view === 'm' ? '--paper' : '--petrol').trim();
  },
  toggle() { set('theme', document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); this.apply(); },
};
system.addEventListener('change', () => theme.apply());

export function dialog(html, setup) {
  const d = $('#dlg'); d.innerHTML = html; d.showModal();
  d.onclick = (e) => { if (e.target === d || e.target.closest('[data-close]')) d.close(); };
  setup?.(d);
  return d;
}
export function download(name, type, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

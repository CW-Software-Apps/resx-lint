// Small building blocks shared by every screen: HTML helpers, icons, notices, dialogs, menus and progress bars.
// Screens build HTML strings; text that is not ours always goes through esc(). Clicks are found by data-act and
// handled by the function registered with that name, so no HTML ever contains code.

export const $ = id => document.getElementById(id);
export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
export const plural = (n, one, many = one + 's') => `${n.toLocaleString('en')} ${n === 1 ? one : many}`;
export const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---- Icons (24 x 24, drawn with the current text colour; class "icon" in base.css) ----
const PATHS = {
  folder: '<path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m21 21-5-5"/>',
  sun: '<circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A9 9 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  gear: '<path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="3"/><circle cx="8" cy="17" r="3"/>',
  check: '<path pathLength="1" d="m4 12.5 5.5 5.5L20 7"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  left: '<path d="m15 6-6 6 6 6"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>',
  more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
  refresh: '<path d="M21 12a9 9 0 0 0-15.7-6L3 8M3 3v5h5M3 12a9 9 0 0 0 15.7 6l2.3-2M21 21v-5h-5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 15H6L5 6"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5M4 21h16"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M4 21h16"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="m11 12 9-9M16 7l3 3"/>',
  spark: '<path d="m12 3 2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/><path d="M19 16v5M16.5 18.5h5"/>',
};
export const icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${PATHS[name]}</svg>`;

// ---- Clicks ----
const actions = {};
/** Adds click handlers: <button data-act="name"> calls handlers.name(button, event). */
export const register = handlers => Object.assign(actions, handlers);
document.addEventListener('click', e => {
  const target = e.target.closest('[data-act]');
  if (!target || target.disabled) return;
  if (target.closest('.menu')) $('menu').hidePopover();
  Promise.resolve().then(() => actions[target.dataset.act]?.(target, e)).catch(fail);
});

const dataAttrs = data => Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ');

/** @param {Record<string, string>} data values the handler reads from button.dataset */
export const button = (label, act, { cls = '', data = {}, attrs = '' } = {}) =>
  `<button type="button" class="btn ${cls}" data-act="${act}" ${dataAttrs(data)} ${attrs}>${label}</button>`;

/** Runs a slow action with its button disabled and turning, so a second click cannot start it twice. */
export async function busy(el, work) {
  const before = el.innerHTML;
  el.disabled = true;
  el.innerHTML = icon('refresh', 'spin') + esc(el.textContent);
  try { return await work(); }
  finally { el.disabled = false; el.innerHTML = before; }
}

// ---- Progress bars ----
const lastShown = new Map();
/** @param {string} id stable name of this bar: when it is drawn again it moves from the value it showed before. */
export function meter(id, percent) {
  const from = lastShown.get(id) ?? 0;
  lastShown.set(id, percent);
  return `<span class="meter ${percent === 100 ? 'full' : ''}" data-meter="${esc(id)}" data-to="${percent}"><i style="transform:translateX(${from - 100}%)"></i></span>`;
}
/** Starts the movement of the bars just added to the page. */
export function moveMeters(root = document) {
  const bars = [...root.querySelectorAll('.meter')];
  if (!bars.length) return;
  void bars[0].offsetWidth; // the browser must have seen the old value before the new one, or it would not animate
  for (const bar of bars) bar.firstElementChild.style.transform = `translateX(${bar.dataset.to - 100}%)`;
}
export function setMeter(bar, percent) {
  lastShown.set(bar.dataset.meter, percent);
  bar.dataset.to = percent;
  bar.classList.toggle('full', percent === 100);
  bar.firstElementChild.style.transform = `translateX(${percent - 100}%)`;
}

// ---- Notices ----
let toastTimer;
/** @param {{label: string, run: Function}} [action] e.g. Undo */
export function toast(message, { action, bad = false } = {}) {
  const box = $('toast');
  box.classList.toggle('bad', bad);
  box.innerHTML = `<span>${esc(message)}</span>${action ? `<button type="button">${esc(action.label)}</button>` : ''}`;
  if (action) box.lastElementChild.onclick = () => { box.hidePopover(); Promise.resolve().then(action.run).catch(fail); };
  // Closing first puts it above a dialog opened in the meantime.
  if (box.matches(':popover-open')) box.hidePopover();
  box.showPopover();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => box.matches(':popover-open') && box.hidePopover(), action || bad ? 9000 : 4000);
}
export function fail(error) {
  if (error.name === 'AbortError') return;
  console.error(error);
  toast(error.message, { bad: true });
}

// ---- Dialogs ----
/**
 * Opens a dialog and resolves with the name of the button that closed it, or null when dismissed.
 * @param {string} body trusted HTML
 * @param {[name: string, label: string, cls?: string][]} buttons the last one is the default (Enter)
 * @param {{ onOpen?: Function, onButton?: Function }} options onButton(dialog, name): return false to keep it open
 */
export function openDialog(title, body, buttons, { onOpen, onButton } = {}) {
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-labelledby', 'dialog-title');
  dialog.innerHTML = `<form class="stack" novalidate><h2 id="dialog-title">${esc(title)}</h2>${body}
    <div class="row actions">${buttons.map(([name, label, cls = ''], i) =>
      `<button class="btn ${cls}" value="${name}" type="${i < buttons.length - 1 ? 'button' : 'submit'}">${label}</button>`).join('')}</div></form>`;
  $('dialogs').append(dialog);
  return new Promise(resolve => {
    let result = null;
    const choose = async el => {
      if (el.disabled) return;
      el.disabled = true; // while a slow onButton runs
      try { if (await onButton?.(dialog, el.value) === false) return; }
      catch (e) { return fail(e); }
      finally { el.disabled = false; }
      result = el.value;
      dialog.close();
    };
    const all = [...dialog.querySelectorAll('.actions button')];
    for (const el of all) if (el.type === 'button') el.onclick = () => choose(el);
    dialog.firstElementChild.onsubmit = e => { e.preventDefault(); if (all.length) choose(all.at(-1)); };
    dialog.addEventListener('mousedown', e => { if (e.target === dialog && isOutside(dialog, e)) dialog.close(); });
    dialog.addEventListener('close', () => { resolve(result); setTimeout(() => dialog.remove(), 300); }); // after the exit motion
    dialog.showModal();
    onOpen?.(dialog);
  });
}
function isOutside(el, { clientX: x, clientY: y }) {
  const r = el.getBoundingClientRect();
  return x < r.left || x > r.right || y < r.top || y > r.bottom;
}
export const confirmDialog = async (title, text, yes, no = 'Cancel') =>
  await openDialog(title, `<p class="soft">${esc(text)}</p>`, [['no', no], ['yes', yes, 'main']]) === 'yes';

// ---- Menus ----
/** Opens a menu below a button; a second click on the button closes it. */
export function openMenu(anchor, html) {
  const menu = $('menu');
  // The browser closes the menu on the press, before this click: without the check it would open again.
  if (menu.anchor === anchor && performance.now() - (menu.closedAt ?? -1000) < 250) return;
  menu.innerHTML = html;
  menu.anchor = anchor;
  anchor.setAttribute('aria-expanded', 'true');
  menu.showPopover();
  const r = anchor.getBoundingClientRect(), width = menu.offsetWidth;
  menu.style.top = `${Math.max(12, Math.min(r.bottom + 6, innerHeight - menu.offsetHeight - 12))}px`;
  menu.style.left = `${Math.max(12, Math.min(r.left, innerWidth - width - 12))}px`;
  (menu.querySelector('[aria-current]') ?? menu.querySelector('button'))?.focus();
}
export function initMenu() {
  const menu = $('menu');
  menu.addEventListener('beforetoggle', e => {
    if (e.newState !== 'closed') return;
    menu.closedAt = performance.now();
    menu.anchor?.setAttribute('aria-expanded', 'false');
  });
  menu.addEventListener('keydown', e => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const items = [...menu.querySelectorAll('button')];
    items.at((items.indexOf(document.activeElement) + step) % items.length)?.focus();
  });
}
export const menuItem = (iconHtml, label, act, { data = {}, cls = '', current = false } = {}) =>
  `<button type="button" class="${cls}" data-act="${act}" ${dataAttrs(data)} ${current ? 'aria-current="true"' : ''}>${iconHtml}<span class="grow cut">${label}</span></button>`;

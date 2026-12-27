// Starts the page: header, bottom notices, keyboard shortcuts and the first screen.
import { job } from './ai.js';
import { api } from './api.js';
import { currentScreen, go, startRouter } from './router.js';
import { missingCount, on, openLast, projects, state } from './store.js';
import { discardAll, openFile, saveAll, settingsDialog, updateDialog } from './tasks.js';
import { isDark, setTheme } from './theme.js';
import { $, busy, button, esc, fail, icon, initMenu, menuItem, openMenu, plural, register } from './ui.js';
import './screens/projects.js';
import { step } from './screens/texts.js';
import { reviewKey } from './screens/review.js';
import './screens/check.js';
import './screens/language.js';

let update = null; // answer of /update/check

// ---- Header ----
function drawHeader() {
  const screen = currentScreen(), file = state.files.find(f => f.resxFile === state.file);
  $('crumb').hidden = $('tabs').hidden = !state.file;
  if (state.file) {
    $('crumb').innerHTML = `<span class="cut">${esc(state.project.name)}${state.files.length > 1 ? ` <span class="soft">/ ${esc(file?.baseName)}</span>` : ''}</span>${icon('down')}`;
    const problems = state.lint?.issues.length;
    const tabs = [['texts', 'Texts', missingCount(), 'bad', 'missing'], ['review', 'Review', state.review.size, 'warn', 'to review'], ['check', 'Check', problems, 'warn', 'problems']];
    // Add language belongs to Texts: that is where it is opened from.
    $('tabs').innerHTML = tabs.map(([id, name, count, cls, words]) => `<a href="#/${id}" ${id === screen || (id === 'texts' && screen === 'language') ? 'aria-current="page"' : ''}>${name}${count ? `<span class="tag num ${cls}">${count.toLocaleString('en')}<span class="sr"> ${words}</span></span>` : ''}</a>`).join('');
  }
  $('update').innerHTML = update?.isUpdateAvailable ? button(`Update to ${esc(update.latestVersion)}`, 'update', { cls: 'tight main' }) : '';
}
function drawTheme() {
  $('theme').innerHTML = `${icon(isDark() ? 'sun' : 'moon')}<span class="text">${isDark() ? 'Light' : 'Dark'}</span>`;
  $('theme').setAttribute('aria-label', isDark() ? 'Use the light theme' : 'Use the dark theme');
}

// ---- Unsaved texts ----
function drawSaveBar() {
  const n = state.pending.size, bar = $('unsaved');
  bar.hidden = !n;
  // An error about saving is out of date as soon as the texts change.
  if ($('toast').matches('.bad:popover-open')) $('toast').hidePopover();
  if (n) bar.firstElementChild.textContent = `${plural(n, 'text')} not saved`;
}
addEventListener('beforeunload', e => { if (state.pending.size || job) e.preventDefault(); });

register({
  theme: () => setTheme(isDark() ? 'light' : 'dark'),
  settings: () => settingsDialog(update?.currentVersion ?? ''),
  update: () => updateDialog(update),
  save: el => busy(el, () => saveAll()),
  discard: discardAll,
  'stop-job': () => job?.controller.abort(),
  'project-switch': el => {
    const files = state.files.length > 1 ? `<p class="head">Files of ${esc(state.project.name)}</p>${state.files.map(f => menuItem('', esc(`${f.projectName} / ${f.baseName}`), 'switch-file', { data: { path: state.project.path, file: f.resxFile }, current: f.resxFile === state.file })).join('')}<hr>` : '';
    const others = projects().map(p => menuItem(icon('folder'), esc(p.name), 'switch-file', { data: { path: p.path }, current: files === '' && p.path === state.project.path })).join('');
    openMenu(el, `${files}<p class="head">Projects</p>${others}<hr>${menuItem('', 'All projects', 'home')}`);
  },
  'switch-file': el => {
    const { path, file } = el.dataset;
    if (!file && path === state.project.path) return go('texts');
    return openFile(path, file);
  },
  home: () => go('projects'),
});

// ---- Keyboard ----
addEventListener('keydown', e => {
  if (document.querySelector('dialog[open]')) return; // the dialog has its own keys
  const ctrl = e.ctrlKey || e.metaKey, screen = currentScreen(), key = e.key.toLowerCase();
  if (ctrl && key === 's') { e.preventDefault(); if (state.pending.size) $('save').click(); return; }
  if (ctrl && key === 'f' && screen === 'texts') { e.preventDefault(); $('search').select(); return; }
  if (e.altKey && state.file && '123'.includes(key)) { e.preventDefault(); go(['texts', 'review', 'check'][key - 1]); return; }
  if (screen === 'review' && reviewKey(e)) { e.preventDefault(); return; }
  if (screen !== 'texts') return;
  if (e.altKey && (key === 'arrowdown' || key === 'arrowup')) { e.preventDefault(); step(key === 'arrowdown' ? 1 : -1); }
  else if (ctrl && key === 'enter') { e.preventDefault(); step(1, 'field'); }
  else if (key === 'escape' && e.target.matches('textarea')) e.target.blur();
});

// ---- Start ----
initMenu();
drawTheme();
document.addEventListener('theme', drawTheme);
document.addEventListener('lint', drawHeader);
on('project', () => { drawHeader(); drawSaveBar(); });
on('texts', drawHeader);
on('pending', drawSaveBar);
// Opened before the first screen is drawn, so reloading on #/texts comes back to the same texts.
await openLast().catch(fail);
startRouter(drawHeader);
api('/update/check').then(info => { update = info; drawHeader(); }, () => { /* offline: updating can wait */ });

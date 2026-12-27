// Main screen: every key of the open .resx, one at a time (List) or side by side (Table).
import { flag, languageName } from '../languages.js';
import { currentScreen, define, go } from '../router.js';
import {
  approve, edit, findKey, idOf, isMissing, missingCount, missingKeys, on, parseId, percentDone, placeholderProblem, placeholders, state, textOf, usages,
} from '../store.js';
import { exportExcel, importExcel, newKeyDialog, onShowText, translateDialog } from '../tasks.js';
import { $, button, esc, icon, menuItem, meter, openMenu, register, setMeter, toast } from '../ui.js';
import { VirtualList } from '../virtual.js';

const LIST_ROW = 60, TABLE_ROW = 44; // px, same as .item and .grid .line in screens.css
const VIEW = 'resx-lint-view';

// What the user is looking at. Kept when another screen is opened and reset when another file is.
const view = { filter: 'all', language: null, search: '', key: null, position: 0, mode: localStorage.getItem(VIEW) ?? 'list' };
let list = null, stopListening = [];

/** Changes the filter from another screen, before opening this one. */
export function showTexts(changes) { Object.assign(view, { language: null, search: '' }, changes); }

const shownLanguages = () => view.language ? [view.language] : state.languages;
const waiting = (language, key) => state.review.has(idOf(language, key));

function matches(k, search) {
  const languages = shownLanguages();
  if (view.filter === 'missing' && !languages.some(l => isMissing(l, k.name))) return false;
  if (view.filter === 'review' && !languages.some(l => waiting(l, k.name))) return false;
  return !search || [k.name, k.baseValue, ...languages.map(l => textOf(l, k.name))].some(t => t.toLowerCase().includes(search));
}
const filtered = () => { const search = view.search.trim().toLowerCase(); return state.keys.filter(k => matches(k, search)); };

/** The most important thing to say about a text: [colour class, words]. */
function status(language, key) {
  const problem = placeholderProblem(language, key), id = idOf(language, key);
  if (problem) return ['bad', problem.lost.length ? `Needs ${problem.lost.join(' ')}` : `Remove ${problem.extra.join(' ')}`];
  if (state.pending.has(id)) return ['brand', 'Not saved'];
  if (language === 'base') return ['', ''];
  if (isMissing(language, key)) return ['bad', 'Missing'];
  return waiting(language, key) ? ['warn', 'To review'] : ['ok', 'Done'];
}
const tag = ([cls, words]) => words ? `<span class="tag ${cls}">${esc(words)}</span>` : '';

// ---- Drawing ----
function render(root) {
  if (view.language && !state.languages.includes(view.language)) view.language = null;
  root.innerHTML = `<h1 class="sr">Texts</h1><div class="stack">
    <div class="strip" id="strip" role="group" aria-label="Languages">${stripHtml()}</div>
    <div class="bar"><div class="search">${icon('search')}<input class="field" id="search" type="search" placeholder="Search keys and texts" aria-label="Search keys and texts" value="${esc(view.search)}"></div>
      <div class="seg" id="filters" role="group" aria-label="Show">${filtersHtml()}</div><span class="grow"></span>
      <div class="seg" role="group" aria-label="Layout">${[['list', 'List'], ['table', 'Table']].map(([v, t]) => `<button type="button" data-act="mode" data-v="${v}" aria-pressed="${v === view.mode}">${t}</button>`).join('')}</div>
      ${button(icon('plus') + 'New key', 'new-key')}
      ${button(icon('more'), 'texts-menu', { attrs: 'aria-label="Excel and more" aria-haspopup="menu"' })}
      <span id="translate">${translateButton()}</span></div>
    <div id="body"></div></div>`;
  $('search').oninput = e => { view.search = e.target.value; showRows(); };
  renderBody();
  stopListening = [on('texts', onTexts), on('pending', onPending), on('project', () => currentScreen() === 'texts' && go('texts'))];
}
function leave() {
  stopListening.forEach(stop => stop());
  list?.destroy();
  list = null;
}

function stripHtml() {
  const total = state.keys.length;
  return state.languages.map(l => {
    const percent = percentDone(total, missingKeys(l).length);
    return `<button type="button" class="lang" data-act="language" data-v="${esc(l)}" aria-pressed="${l === view.language}" title="${esc(languageName(l))}">
      <span class="row">${flag(l)}<span class="grow">${esc(l)}</span><span class="num soft">${percent}%</span></span>${meter(`strip|${state.file}|${l}`, percent)}</button>`;
  }).join('') + button(icon('plus') + 'Add language', 'add-language', { cls: 'add' });
}
function filtersHtml() {
  const languages = shownLanguages();
  const counts = {
    all: state.keys.length,
    missing: state.keys.filter(k => languages.some(l => isMissing(l, k.name))).length,
    review: state.keys.filter(k => languages.some(l => waiting(l, k.name))).length,
  };
  return [['all', 'All'], ['missing', 'Missing'], ['review', 'To review']].map(([v, t]) =>
    `<button type="button" data-act="filter" data-v="${v}" aria-pressed="${v === view.filter}">${t}<span class="num">${counts[v].toLocaleString('en')}</span></button>`).join('');
}
function translateButton() {
  const n = missingCount(shownLanguages());
  return n ? button(`${icon('spark')}Translate ${n.toLocaleString('en')} missing`, 'translate-missing', { cls: 'main' }) : '';
}

function renderBody() {
  list?.destroy();
  if (view.mode === 'table') {
    const languages = ['base', ...shownLanguages()];
    $('body').innerHTML = `<div class="panel scroller" id="rows"><div class="grid" style="--cols:${languages.length}">
      <div class="line head"><span>Key</span>${languages.map(l => `<span>${l === 'base' ? 'Base text' : `${flag(l)}${esc(languageName(l))}`}</span>`).join('')}</div><div class="space"></div></div></div>`;
    list = new VirtualList($('rows'), $('rows').querySelector('.space'), TABLE_ROW, k => tableRow(k, languages));
  } else {
    $('body').innerHTML = `<div class="split"><nav class="panel scroller" id="rows" aria-label="Keys"><div class="space"></div></nav><section class="panel detail stack" id="detail" aria-label="Text"></section></div>`;
    list = new VirtualList($('rows'), $('rows').querySelector('.space'), LIST_ROW, listRow);
  }
  $('rows').addEventListener('keydown', onListKey);
  $('body').oninput = onInput;
  showRows();
}

/** Applies search and filters. In List, keeps the open key when it is still there. */
function showRows() {
  const items = filtered();
  toggleEmpty(items.length === 0);
  const index = items.findIndex(k => k.name === view.key);
  view.position = Math.max(0, index);
  if (index < 0) view.key = items[0]?.name ?? null;
  list.setItems(items);
  list.reveal(view.position);
  if (view.mode === 'list') renderDetail();
}
function toggleEmpty(isEmpty) {
  document.querySelector('#body > .empty')?.remove();
  $('body').firstElementChild.hidden = isEmpty;
  if (!isEmpty) return;
  const finished = !view.search && view.filter !== 'all';
  const [title, text, action] = !state.keys.length ? ['No keys yet', 'Add the first text of your app.', button('New key', 'new-key', { cls: 'main' })]
    : finished && view.filter === 'missing' ? ['Everything is translated', view.language ? `${languageName(view.language)} has all the texts.` : 'Every language has all the texts.', button('Show all texts', 'filter', { data: { v: 'all' } })]
    : finished ? ['Nothing to review', 'Texts translated by AI wait here until somebody checks them.', button('Show all texts', 'filter', { data: { v: 'all' } })]
    : ['No text found', 'Try other words, or look in all texts.', button('Clear search', 'clear-search')];
  $('body').insertAdjacentHTML('beforeend', `<div class="panel empty">${finished ? icon('check', 'tick') : ''}<h2>${title}</h2><p class="soft">${esc(text)}</p>${action}</div>`);
}

function listRow(k) {
  const languages = shownLanguages();
  const edited = ['base', ...languages].some(l => state.pending.has(idOf(l, k.name))), missing = languages.filter(l => isMissing(l, k.name)).length;
  const note = edited ? ['brand', 'Not saved'] : missing ? ['bad', languages.length === 1 ? 'Missing' : `${missing} missing`]
    : languages.some(l => waiting(l, k.name)) ? ['warn', 'To review'] : ['', ''];
  const isCurrent = k.name === view.key;
  return `<button type="button" class="item" data-act="select" data-key="${esc(k.name)}" ${isCurrent ? 'aria-current="true"' : 'tabindex="-1"'}>
    <span class="row"><b class="mono grow cut">${esc(k.name)}</b>${tag(note)}</span><span class="soft cut">${esc(textOf('base', k.name))}</span></button>`;
}

function renderDetail() {
  const detail = $('detail'), k = findKey(view.key);
  if (!detail || !k) return;
  const missing = shownLanguages().some(l => isMissing(l, k.name));
  detail.innerHTML = `<div class="row"><h2 class="key grow">${esc(k.name)}</h2>
      ${button(icon('copy'), 'copy-key', { cls: 'quiet tight', attrs: 'aria-label="Copy the key" title="Copy the key"' })}
      <span id="translate-key" ${missing ? '' : 'hidden'}>${button(icon('spark') + 'Translate this', 'translate-key', { cls: 'tight' })}</span>
      ${button(icon('left'), 'step', { cls: 'quiet tight', data: { by: -1 }, attrs: 'aria-label="Previous key" title="Previous key (Alt ↑)"' })}
      ${button(icon('right'), 'step', { cls: 'quiet tight', data: { by: 1 }, attrs: 'aria-label="Next key" title="Next key (Alt ↓)"' })}</div>
    ${['base', ...shownLanguages()].map(l => entryHtml(l, k.name)).join('')}
    <div class="facts"><div><b>Used in</b><div id="used" class="soft"><p class="skeleton" style="width:70%;margin-top:6px"></p></div></div>
      <div><b>Placeholders</b><p class="soft">${placeholders(k.baseValue).length
        ? `Keep ${placeholders(k.baseValue).map(p => `<code>${esc(p)}</code>`).join(' ')} in every language. The app puts the real value there.` : 'None in this text.'}</p></div></div>`;
  detail.scrollTop = 0;
  showUsages(k.name);
}
function entryHtml(language, key) {
  const isBase = language === 'base', id = idOf(language, key);
  return `<div class="entry" data-entry="${esc(id)}"><div class="row"><label class="row grow" for="t-${esc(language)}"><b>${isBase ? 'Base text' : esc(languageName(language))}</b>${isBase ? '' : flag(language)}</label>
    <span class="row" data-status>${statusHtml(language, key)}</span></div>
    <textarea class="field ${fieldClass(id)} ${isBase ? 'base' : ''}" id="t-${esc(language)}" rows="1" data-id="${esc(id)}" ${isBase ? '' : `lang="${esc(language)}"`} dir="auto" placeholder="${isBase ? '' : 'Type the translation'}">${esc(textOf(language, key))}</textarea></div>`;
}
function statusHtml(language, key) {
  const problem = placeholderProblem(language, key);
  const fix = problem?.lost.length ? button(`Insert ${esc(problem.lost[0])}`, 'insert', { cls: 'tight', data: { language, text: problem.lost[0] } }) : '';
  const check = !problem && waiting(language, key) && !state.pending.has(idOf(language, key)) ? button('Approve', 'approve-one', { cls: 'tight', data: { language } }) : '';
  return fix + check + tag(status(language, key));
}
const fieldClass = id => placeholderProblem(...parseId(id)) ? 'broken' : state.pending.has(id) ? 'edited' : '';

async function showUsages(key) {
  const text = await usages().then(all => {
    const places = all[key];
    if (!places) return '<p>Not found in the code. It may be used in a way resx-lint does not know.</p>';
    return `<ul>${places.slice(0, 6).map(p => `<li class="mono">${esc(p.file)}:${p.line}</li>`).join('')}</ul>${places.length > 6 ? `<p>and ${places.length - 6} more</p>` : ''}`;
  }, e => `<p>${esc(e.message)}</p>`);
  if (view.key === key && $('used')) $('used').innerHTML = text;
}

function tableRow(k, languages) {
  return `<div class="line"><button type="button" class="k cut" data-act="open-key" data-key="${esc(k.name)}" title="${esc(k.name)}">${esc(k.name)}</button>${languages.map(l => {
    const id = idOf(l, k.name);
    return `<div class="cell ${cellClass(id)}"><textarea data-id="${esc(id)}" aria-label="${esc(`${k.name}, ${l === 'base' ? 'base text' : languageName(l)}`)}" ${l === 'base' ? '' : `lang="${esc(l)}" placeholder="Missing"`} dir="auto">${esc(textOf(l, k.name))}</textarea></div>`;
  }).join('')}</div>`;
}
function cellClass(id) {
  const [language, key] = parseId(id);
  return fieldClass(id) || (language === 'base' ? '' : isMissing(language, key) ? 'missing' : waiting(language, key) ? 'review' : '');
}

// ---- Changes ----
// While somebody types, only marks around the field change: drawing the field again would lose the cursor.
function onInput(e) {
  const id = e.target.dataset?.id;
  if (id) edit(id, e.target.value);
}
function onPending() {
  for (const field of $('body').querySelectorAll('textarea[data-id]')) updateMarks(field);
  if (view.mode === 'list') list.refresh();
}
function updateMarks(field) {
  const id = field.dataset.id;
  if (view.mode === 'table') { field.parentElement.className = `cell ${cellClass(id)}`; return; }
  field.classList.remove('broken', 'edited');
  if (fieldClass(id)) field.classList.add(fieldClass(id));
  const box = field.closest('.entry').querySelector('[data-status]'), html = statusHtml(...parseId(id));
  if (box.dataset.shown !== html) { box.innerHTML = html; box.dataset.shown = html; }
}

/** Texts were written to disk: by Save, by the AI or by Undo. */
function onTexts(ids) {
  updateStrip();
  $('filters').innerHTML = filtersHtml();
  $('translate').innerHTML = translateButton();

  const items = filtered();
  // The key being edited can leave the filter when it is saved. It stays open, and Next goes to the one that took its place.
  const editing = $('body').contains(document.activeElement) && document.activeElement.matches('textarea');
  if (editing && view.mode === 'table') {
    const [, name] = parseId(document.activeElement.dataset.id ?? ''), at = list.items.findIndex(k => k.name === name);
    if (at >= 0 && !items.some(k => k.name === name)) items.splice(at, 0, findKey(name)); // its row stays until the next change
  }
  const index = items.findIndex(k => k.name === view.key);
  if (index >= 0) view.position = index;
  if (index < 0 && !editing) return showRows();
  toggleEmpty(items.length === 0 && !editing);
  list.setItems(items);

  for (const field of $('body').querySelectorAll('textarea[data-id]')) {
    const id = field.dataset.id, text = textOf(...parseId(id));
    if (!ids.has(id)) continue;
    if (field.value !== text) field.value = text;
    updateMarks(field);
    if (state.review.has(id)) land(field);
  }
  const translateKey = $('translate-key');
  if (translateKey) translateKey.hidden = !shownLanguages().some(l => isMissing(l, view.key));
}
/** Shows where a text from the AI arrived. */
function land(field) {
  field.classList.remove('landed');
  void field.offsetWidth; // restarts the animation if one is running
  field.classList.add('landed');
}
function updateStrip() {
  const total = state.keys.length;
  for (const el of $('strip').querySelectorAll('.lang')) {
    const percent = percentDone(total, missingKeys(el.dataset.v).length);
    el.querySelector('.num').textContent = `${percent}%`;
    setMeter(el.querySelector('.meter'), percent);
  }
}

// ---- Moving around ----
function select(name, { focus } = {}) {
  view.key = name;
  view.position = Math.max(0, list.items.findIndex(k => k.name === name));
  list.refresh();
  list.reveal(view.position);
  renderDetail();
  if (focus === 'row') $('rows').querySelector('[aria-current]')?.focus({ preventScroll: true });
  if (focus === 'field') focusField(shownLanguages().find(l => isMissing(l, name)) ?? shownLanguages()[0]);
}
function focusField(language) {
  const field = document.getElementById(`t-${language}`);
  field?.focus();
  field?.setSelectionRange(field.value.length, field.value.length);
}
export function step(by, focus) {
  if (view.mode !== 'list' || !list.items.length) return;
  const isListed = list.items[view.position]?.name === view.key;
  const next = isListed || by < 0 ? view.position + by : view.position;
  const item = list.items[Math.min(Math.max(next, 0), list.items.length - 1)];
  if (item.name !== view.key || focus === 'field') select(item.name, { focus });
}
function onListKey(e) {
  const by = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!by || !e.target.matches('.item')) return;
  e.preventDefault();
  step(by, 'row');
}
/** Opens one text for editing, whatever the filters are. */
export function openText(id) {
  const [language, key] = parseId(id);
  showTexts({ filter: 'all', key });
  setMode('list');
  go('texts');
  // The screen is drawn inside a view transition, a moment later.
  setTimeout(() => focusField(language), document.startViewTransition ? 120 : 0);
}
onShowText(openText);
function setMode(mode) {
  view.mode = mode;
  localStorage.setItem(VIEW, mode);
}
/** Draws only what a filter changes, so the bars and buttons stay where they are. */
function refreshControls() {
  $('filters').innerHTML = filtersHtml();
  $('translate').innerHTML = translateButton();
  for (const el of $('strip').querySelectorAll('.lang')) el.setAttribute('aria-pressed', el.dataset.v === view.language);
}

register({
  select: el => select(el.dataset.key),
  step: el => step(+el.dataset.by),
  mode: el => {
    setMode(el.dataset.v);
    for (const b of el.parentElement.children) b.setAttribute('aria-pressed', b === el);
    renderBody();
  },
  filter: el => { view.filter = el.dataset.v; refreshControls(); showRows(); },
  language: el => { view.language = view.language === el.dataset.v ? null : el.dataset.v; refreshControls(); renderBody(); },
  'clear-search': () => { view.search = $('search').value = ''; view.filter = 'all'; refreshControls(); showRows(); },
  'open-key': el => openText(idOf(shownLanguages()[0] ?? 'base', el.dataset.key)),
  'copy-key': async () => { await navigator.clipboard.writeText(view.key); toast('Key copied'); },
  insert: el => {
    const field = document.getElementById(`t-${el.dataset.language}`);
    field.focus();
    field.setRangeText(el.dataset.text, field.selectionStart, field.selectionEnd, 'end');
    edit(field.dataset.id, field.value);
  },
  'approve-one': el => { const undo = approve([idOf(el.dataset.language, view.key)]); toast('Approved', { action: { label: 'Undo', run: undo } }); },
  'translate-missing': () => translateDialog(shownLanguages()),
  'translate-key': () => translateDialog(shownLanguages(), [view.key]),
  'add-language': () => go('language'),
  'new-key': async () => {
    const key = await newKeyDialog();
    if (!key) return;
    showTexts({ filter: 'all', key });
    go('texts');
  },
  'texts-menu': el => openMenu(el, menuItem(icon('download'), 'Export to Excel', 'export-excel') + menuItem(icon('upload'), 'Import from Excel', 'import-excel')),
  'export-excel': exportExcel,
  'import-excel': importExcel,
});
define('texts', { title: 'Texts', needsFile: true, render, leave });

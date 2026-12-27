// Everything the page knows: saved projects, the open .resx and its texts, unsaved edits and AI texts to review.
// Screens read from here and listen to changes with on(); only the functions below change anything.
import { api, query } from './api.js';

export const state = {
  project: null,       // { path, name, icon }
  files: [],           // .resx groups of the project, as /project/resx-files returns them
  file: null,          // full path of the open base .resx
  languages: [],       // codes, e.g. ['pt-BR', 'es-ES']
  keys: [],            // [{ name, baseValue, translations: { code: { value, status } } }]
  pending: new Map(),  // id -> text typed and not saved
  review: new Map(),   // id -> text written by the AI that nobody checked
  usages: null,        // promise of key -> [{ file, line }], see usages()
  lint: null,          // last result of the Check screen
  writes: 0,           // goes up when a save starts and when it ends: something read in between may be out of date
};
let byName = new Map();

// ---- Change events ----
const listeners = new Map();
/** Events: 'texts' (Set of changed ids), 'pending', 'project'. Returns a function that stops listening. */
export function on(event, fn) {
  if (!listeners.has(event)) listeners.set(event, new Set());
  listeners.get(event).add(fn);
  return () => listeners.get(event).delete(fn);
}
const emit = (event, detail) => listeners.get(event)?.forEach(fn => fn(detail));

// ---- Texts ----
// "language|key". A language code never has "|", so the first one always separates the two.
export const idOf = (language, key) => `${language}|${key}`;
export function parseId(id) {
  const cut = id.indexOf('|');
  return [id.slice(0, cut), id.slice(cut + 1)];
}
export const findKey = name => byName.get(name);

/** Text on disk; '' when it is missing or only a "[TRANSLATE: ...]" mark. */
export function savedText(language, key) {
  const entry = byName.get(key);
  if (!entry) return '';
  if (language === 'base') return entry.baseValue;
  const t = entry.translations[language];
  return t?.status === 'ok' ? t.value : '';
}
export const textOf = (language, key) => state.pending.get(idOf(language, key)) ?? savedText(language, key);
export const isMissing = (language, key) => !savedText(language, key);
export const missingKeys = language => state.keys.filter(k => isMissing(language, k.name));
export const missingCount = (languages = state.languages) => languages.reduce((sum, l) => sum + missingKeys(l).length, 0);
export const percentDone = (total, missing) => total === 0 ? 100 : Math.floor(100 * (total - missing) / total);

// Same rule as Services/TranslationValidator.cs: {0}, {0:N2}, {name}; "{{" and "}}" are plain text.
const PLACEHOLDER = /(?<!\{)\{[^{}]+\}(?!\})/g;
export const placeholders = text => [...new Set(text.match(PLACEHOLDER) ?? [])];
/** What is wrong with the placeholders of a translation: { lost: ['{0}'], extra: [] }, or null when fine or empty. */
export function placeholderProblem(language, key, text = textOf(language, key)) {
  if (!text || language === 'base') return null;
  const expected = placeholders(textOf('base', key)), found = placeholders(text);
  const lost = expected.filter(p => !found.includes(p)), extra = found.filter(p => !expected.includes(p));
  return lost.length || extra.length ? { lost, extra } : null;
}

export function edit(id, text) {
  const [language, key] = parseId(id);
  if (text === savedText(language, key)) state.pending.delete(id);
  else state.pending.set(id, text);
  emit('pending');
}
export function discard() {
  const ids = new Set(state.pending.keys());
  state.pending.clear();
  emit('pending');
  emit('texts', ids);
}

/**
 * Writes texts to the .resx files.
 * @param {Map<string, string|null>} changes id -> text; null or '' removes the entry, so the app shows the base text
 * @param {{ byAi?: boolean, file?: string }} options byAi puts the texts in the review queue
 * @returns {Promise<() => Promise<number>>} undo: writes the previous texts back, except where the text changed again
 *   since, and returns how many it wrote
 */
export async function save(changes, { byAi = false, file = state.file } = {}) {
  const before = new Map(), reviewBefore = new Map(state.review);
  state.writes++;
  try {
    for (const [language, entries] of groupByLanguage(changes)) {
      const updates = Object.fromEntries(entries.map(([id, text]) => [parseId(id)[1], language === 'base' ? text ?? '' : text || null]));
      await api('/translate/save', { resxFile: file, language, updates });
      // If another file was opened meanwhile, this one is saved and there is nothing to redraw.
      if (file === state.file) for (const [id, text] of entries) before.set(id, apply(id, text, byAi));
    }
  } finally {
    state.writes++;
    // Also after an error half way: the languages already written must show what is on disk.
    if (before.size) changed(before.keys());
  }
  return async () => {
    if (file !== state.file) throw new Error(OTHER_FILE);
    const ours = new Map([...before].filter(([id]) => rawText(id) === (changes.get(id) || '')));
    if (!ours.size) return 0;
    await save(ours, { file });
    for (const id of ours.keys()) if (reviewBefore.has(id)) state.review.set(id, reviewBefore.get(id));
    changed(ours.keys());
    return ours.size;
  };
}
const OTHER_FILE = 'Open the same file again to undo.';
/** What is on disk, marks such as "[TRANSLATE: ...]" included. Undefined when the key or the language is gone. */
function rawText(id) {
  const [language, name] = parseId(id), key = byName.get(name);
  return language === 'base' ? key?.baseValue : key?.translations[language]?.value;
}
function groupByLanguage(changes) {
  const groups = new Map();
  for (const entry of changes) {
    const [language] = parseId(entry[0]);
    groups.set(language, [...groups.get(language) ?? [], entry]);
  }
  return groups;
}
/** Repeats in memory what was written to disk; returns what the entry held before (null: it did not exist). */
function apply(id, text, byAi) {
  const [language, name] = parseId(id), key = byName.get(name);
  if (!key) return null; // removed by someone else while it was being saved
  let old;
  if (language === 'base') { old = key.baseValue; key.baseValue = text ?? ''; }
  else {
    const t = key.translations[language];
    old = !t || t.status === 'missing' ? null : t.value;
    key.translations[language] = { value: text || '', status: !text ? 'missing' : isMark(text) ? 'placeholder' : 'ok' };
  }
  if (state.pending.get(id) === (text ?? '')) state.pending.delete(id); // unless more was typed while saving
  if (byAi) state.review.set(id, text); else state.review.delete(id);
  return old;
}
// Marks that LintService also treats as "not translated".
const isMark = text => /^\[(TRANSLATE|TRADUZIR).*\]$|^TODO$|^FIXME$|^#N\/A$/.test(text);

function changed(ids) {
  saveReview();
  state.lint = null; // the files are different now, so the last check no longer describes them
  emit('pending');
  emit('texts', new Set(ids));
}

// ---- Texts to review ----
// Kept in this browser, not in the .resx: nothing the app ships should carry a mark of our workflow. The text is
// stored too: if someone changes it outside this page, it was seen by a person and leaves the queue.
const reviewKey = file => `resx-lint-review:${file}`;
function saveReview() {
  if (state.review.size) localStorage.setItem(reviewKey(state.file), JSON.stringify([...state.review]));
  else localStorage.removeItem(reviewKey(state.file));
}
/** Takes texts off the queue without changing them. Returns undo. */
export function approve(ids) {
  const file = state.file, taken = [...state.review].filter(([id]) => ids.includes(id));
  for (const id of ids) state.review.delete(id);
  saveReview();
  emit('texts', new Set(ids));
  return () => {
    if (file !== state.file) throw new Error(OTHER_FILE);
    // Only these go back, and to the front: the AI may have added others, and a text edited since was checked.
    state.review = new Map([...taken.filter(([id, text]) => rawText(id) === text), ...state.review]);
    saveReview();
    emit('texts', new Set(ids));
  };
}
/** Moves the text to the end of the queue. */
export function reviewLater(id) {
  const text = state.review.get(id);
  state.review.delete(id);
  state.review.set(id, text);
  saveReview();
}
/** How many texts of a file that is not open wait for review. */
export function reviewCount(file, keys) {
  const names = new Map(keys.map(k => [k.name, k]));
  return readReview(file).filter(([id, text]) => {
    const [language, key] = parseId(id);
    return names.get(key)?.translations[language]?.value === text;
  }).length;
}
function readReview(file) {
  try { return JSON.parse(localStorage.getItem(reviewKey(file)) ?? '[]'); }
  catch { return []; }
}

// ---- Projects ----
const PROJECTS = 'resx-lint-projects', LAST = 'resx-lint-last';
export function projects() {
  try { return JSON.parse(localStorage.getItem(PROJECTS) ?? '[]'); }
  catch { return []; }
}
const storeProjects = list => localStorage.setItem(PROJECTS, JSON.stringify(list));
const samePath = (a, b) => a.toLowerCase().replace(/[\\/]+$/, '') === b.toLowerCase().replace(/[\\/]+$/, '');

/** Adds a folder to the list, after checking that it has .resx files. */
export async function addProject(path) {
  path = path.trim();
  if (projects().some(p => samePath(p.path, path))) throw new Error('This project is already in your list.');
  const files = await listFiles(path);
  if (!files.length) throw new Error('There are no .resx files in this folder.');
  const { iconFile } = await api('/project/icon' + query({ dir: path })).catch(() => ({})); // a picture is optional
  const project = { path, name: path.split(/[\\/]/).filter(Boolean).pop() ?? path, icon: iconFile ?? null };
  storeProjects([project, ...projects()]);
  return project;
}
/** Takes the project off the list; no file is touched. Returns undo. */
export function removeProject(path) {
  const list = projects(), index = list.findIndex(p => p.path === path);
  storeProjects(list.toSpliced(index, 1));
  if (state.project?.path === path) {
    Object.assign(state, { project: null, files: [], file: null, languages: [], keys: [], usages: null, lint: null, review: new Map() });
    state.pending.clear();
    localStorage.removeItem(LAST);
    emit('project');
  }
  // Into the list as it is then: another project may have been added meanwhile.
  return () => { if (!projects().some(p => samePath(p.path, path))) storeProjects(projects().toSpliced(index, 0, list[index])); };
}
export const listFiles = path => api('/project/resx-files' + query({ dir: path }));
export const loadTexts = file => api('/translate/resx-data' + query({ resxFile: file }));

/** Opens one .resx of a project. Unsaved edits must be dealt with before (main.js asks the user). */
export async function open(path, file) {
  const files = await listFiles(path);
  const chosen = files.find(f => f.resxFile === file) ?? files[0];
  if (!chosen) throw new Error('There are no .resx files in this folder any more.');
  const data = await loadTexts(chosen.resxFile);
  state.project = projects().find(p => p.path === path) ?? { path, name: path };
  Object.assign(state, { files, file: chosen.resxFile, usages: null, lint: null });
  state.pending.clear();
  use(data);
  localStorage.setItem(LAST, JSON.stringify({ path, file: chosen.resxFile }));
  emit('project');
}
/** Reads the open file again, e.g. after an import or a new language. Unsaved edits stay. */
export async function reload() {
  const file = state.file;
  let data, writes;
  do { // read again if a save happened while reading
    writes = state.writes;
    data = await loadTexts(file);
    if (file !== state.file) return;
  } while (writes !== state.writes);
  use(data);
  state.usages = state.lint = null;
  emit('project');
}
function use(data) {
  state.languages = data.languages.map(l => l.code);
  state.keys = data.keys;
  byName = new Map(data.keys.map(k => [k.name, k]));
  state.review = new Map(readReview(state.file).filter(([id, text]) => {
    const [language, key] = parseId(id);
    return savedText(language, key) === text;
  }));
}
/** Opens what was open last time, if it is still in the list. */
export async function openLast() {
  let last = null;
  try { last = JSON.parse(localStorage.getItem(LAST)); } catch { /* damaged value: start from the project list */ }
  if (last && projects().some(p => p.path === last.path)) await open(last.path, last.file);
}

/** The promise is kept, not the result, so going through keys quickly still reads the project only once. */
export function usages() {
  if (!state.usages) {
    const loading = api('/project/usages' + query({ projectDir: state.project.path, resxFile: state.file }));
    state.usages = loading;
    loading.catch(() => { if (state.usages === loading) state.usages = null; }); // try again next time
  }
  return state.usages;
}

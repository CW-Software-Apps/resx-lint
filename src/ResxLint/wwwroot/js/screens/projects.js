// First screen: every project with how complete each language is and the next thing to do in it.
// With no projects yet, it becomes a short introduction with the folder picker already open.
import { api, query } from '../api.js';
import { flag } from '../languages.js';
import { define, go } from '../router.js';
import { addProject, listFiles, loadTexts, percentDone, projects, removeProject, reviewCount, state } from '../store.js';
import { openFile, readyToLeave } from '../tasks.js';
import { $, busy, button, esc, icon, menuItem, meter, moveMeters, openDialog, openMenu, plural, register, toast } from '../ui.js';
import { showTexts } from './texts.js';

const MAX_FILES = 12; // a project with more .resx files shows a "Show all" button
// What the last scan of each project found, shown at once while a new scan runs.
const scans = new Map(); // path -> { files: [{ resxFile, label, languages: [{ code, percent }], missing, review }] } or { error }
const expanded = new Set();

function render(root) {
  const list = projects();
  if (!list.length) return renderFirst(root);
  root.innerHTML = `<div class="row" style="margin-bottom:18px"><h1 class="grow">Projects</h1>${button(icon('plus') + 'Add project', 'add-project')}</div>
    ${list.map(p => `<section class="project panel" data-path="${esc(p.path)}">${projectHtml(p)}</section>`).join('')}`;
  for (const p of list) scan(p);
}

function projectHtml(p) {
  const found = scans.get(p.path);
  const picture = p.icon ? `<img src="/api/project/icon-file${esc(query({ file: p.icon }))}" alt="">` : `<span class="noicon">${icon('folder')}</span>`;
  const files = !found ? '<div class="file"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton" style="width:150px"></span></div>'
    : found.error ? `<div class="file"><p class="grow" style="grid-column:1/3">${esc(found.error)}</p>${button('Try again', 'rescan', { cls: 'tight', data: { path: p.path } })}</div>`
    : filesHtml(p, found.files);
  return `<header>${picture}<div class="grow"><h2 class="cut">${esc(p.name)}</h2><p class="soft mono cut" title="${esc(p.path)}">${esc(p.path)}</p></div>
    ${button(icon('more'), 'project-menu', { cls: 'quiet', data: { path: p.path }, attrs: `aria-label="More for ${esc(p.name)}" aria-haspopup="menu"` })}</header>${files}`;
}
function filesHtml(p, files) {
  const shown = expanded.has(p.path) ? files : files.slice(0, MAX_FILES);
  return shown.map(f => fileHtml(p, f)).join('') + (shown.length < files.length
    ? `<div class="file">${button(`Show all ${files.length} files`, 'expand-project', { cls: 'tight', data: { path: p.path }, attrs: 'style="justify-self:start"' })}</div>` : '');
}
function fileHtml(p, f) {
  const data = { path: p.path, file: f.resxFile };
  const next = f.missing ? ['missing', `Translate ${f.missing.toLocaleString('en')} missing`, 'main']
    : f.review ? ['review', `Review ${plural(f.review, 'text')}`, 'main'] : ['open', 'Open', ''];
  const meters = f.languages.map(l => `<div><span class="row">${flag(l.code)}<b class="grow">${esc(l.code)}</b><span class="num soft">${l.percent}%</span></span>${meter(`home|${f.resxFile}|${l.code}`, l.percent)}</div>`).join('');
  return `<div class="file"><button class="btn quiet cut" style="justify-self:start;max-width:100%;justify-content:start;margin-left:-14px" data-act="open-file" data-next="open" ${Object.entries(data).map(([k, v]) => `data-${k}="${esc(v)}"`).join(' ')}><span class="cut">${esc(f.label)}</span></button>
    <div class="meters">${meters || '<p class="soft" style="grid-column:1/-1">Only the base language so far</p>'}</div>
    ${f.languages.length ? button(next[1], 'open-file', { cls: next[2], data: { ...data, next: next[0] } }) : button(icon('plus') + 'Add language', 'open-file', { cls: 'main', data: { ...data, next: 'language' } })}</div>`;
}

async function scan(p) {
  try {
    const groups = await listFiles(p.path);
    const files = await Promise.all(groups.map(async g => {
      const { languages, keys } = await loadTexts(g.resxFile);
      const missing = languages.map(l => keys.filter(k => k.translations[l.code]?.status !== 'ok').length);
      return {
        resxFile: g.resxFile,
        label: groups.length > 1 && g.projectName ? `${g.projectName} / ${g.baseName}` : `${g.baseName}.resx`,
        languages: languages.map((l, i) => ({ code: l.code, percent: percentDone(keys.length, missing[i]) })),
        missing: missing.reduce((a, b) => a + b, 0),
        review: reviewCount(g.resxFile, keys),
      };
    }));
    scans.set(p.path, files.length ? { files } : { error: 'There are no .resx files in this folder any more.' });
  } catch (e) { scans.set(p.path, { error: e.message }); }
  redraw(p);
}
function redraw(p) {
  const section = [...document.querySelectorAll('.project')].find(s => s.dataset.path === p.path);
  if (!section) return; // the user is on another screen by now
  section.innerHTML = projectHtml(p);
  moveMeters(section);
}

// ---- Adding a project ----
function renderFirst(root) {
  root.innerHTML = `<div class="first"><div class="stack"><h1>Choose the folder of your app</h1>
    <p class="soft">resx-lint finds the .resx files inside it. Nothing leaves this computer and no file changes until you save.</p>
    <ol class="soft"><li>See how much of each language is translated</li><li>Fill what is missing by hand or with AI</li><li>Find keys your code uses and nobody translated</li></ol></div>
    <section class="panel pad" id="picker"></section></div>`;
  folderPicker($('picker'), done);
  function done(p) { toast(`${p.name} added`); go('projects'); }
}
async function addProjectDialog() {
  let added = null;
  await openDialog('Add project', '<div id="picker"></div>', [['close', 'Cancel']], {
    onOpen: dialog => folderPicker(dialog.querySelector('#picker'), p => { added = p; dialog.close(); }),
  });
  if (added) { toast(`${added.name} added`); go('projects'); }
}

/** Address field plus the folders of the computer, listed by the server (Services/FolderBrowser.cs). */
function folderPicker(root, onAdded) {
  let current = null, parent = null;
  root.innerHTML = `<div class="stack"><div class="row" style="flex-wrap:nowrap"><button type="button" class="btn" id="up" aria-label="Folder above">${icon('up')}</button>
    <input class="field mono" id="folder" aria-label="Folder" placeholder="C:\\Projects\\MyApp" spellcheck="false" autocomplete="off"></div>
    <div class="folders" id="folders" aria-label="Folders"></div>
    <div class="row"><p class="soft small grow">Open the folder that has your project, then add it.</p><button type="button" class="btn main" id="use">Add this folder</button></div></div>`;
  const field = root.querySelector('#folder'), list = root.querySelector('#folders');

  const show = async path => {
    const found = await api('/project/folders' + query(path ? { path } : {}));
    ({ path: current, parent } = found);
    field.value = current ?? '';
    root.querySelector('#up').disabled = current === null;
    list.scrollTop = 0;
    list.innerHTML = found.folders.map(f => `<div><button type="button" class="open" data-path="${esc(f.path)}">${icon('folder')}<span class="cut">${esc(f.name)}</span></button>
      ${f.isProject ? `<button type="button" class="btn tight" data-add="${esc(f.path)}" aria-label="Add ${esc(f.name)}">Add</button>` : ''}</div>`).join('')
      || '<p class="soft" style="padding:14px">No folders inside this one.</p>';
  };
  const add = (path, el) => busy(el, async () => onAdded(await addProject(path)));
  const guard = work => work.catch(e => toast(e.message, { bad: true }));

  list.onclick = e => {
    const el = e.target.closest('button');
    if (el) guard(el.dataset.add ? add(el.dataset.add, el) : show(el.dataset.path));
  };
  root.querySelector('#up').onclick = () => guard(show(parent));
  root.querySelector('#use').onclick = e => {
    if (!field.value.trim()) return field.focus();
    guard(add(field.value, e.currentTarget));
  };
  field.onkeydown = e => {
    if (e.key !== 'Enter') return;
    e.preventDefault(); // inside a dialog, Enter would close it
    guard(show(field.value.trim()));
  };
  guard(show(null));
}

register({
  'add-project': addProjectDialog,
  'expand-project': el => { expanded.add(el.dataset.path); redraw(projects().find(p => p.path === el.dataset.path)); },
  rescan: el => {
    const p = projects().find(x => x.path === el.dataset.path);
    scans.delete(p.path);
    redraw(p);
    return scan(p);
  },
  'project-menu': el => openMenu(el, menuItem(icon('refresh'), 'Read the files again', 'rescan', { data: { path: el.dataset.path } })
    + menuItem(icon('trash'), 'Remove from this list', 'remove-project', { data: { path: el.dataset.path }, cls: 'danger' })),
  'remove-project': async el => {
    if (state.project?.path === el.dataset.path && !await readyToLeave()) return;
    const undo = removeProject(el.dataset.path);
    go('projects');
    toast('Removed from the list. Your files were not touched.', { action: { label: 'Undo', run: () => { undo(); go('projects'); } } });
  },
  'open-file': (el) => busy(el, async () => {
    const { path, file, next } = el.dataset;
    // Only once the file is open: the user may choose to stay in the one with unsaved texts.
    const onOpen = () => { if (next === 'missing' || next === 'open') showTexts({ filter: next === 'missing' ? 'missing' : 'all' }); };
    await openFile(path, file, { review: 'review', language: 'language' }[next] ?? 'texts', onOpen);
  }),
});
define('projects', { title: 'Projects', render });

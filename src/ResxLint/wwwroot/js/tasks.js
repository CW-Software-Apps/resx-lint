// Things the user can start from more than one screen: saving, opening a file, translating, new key, Excel, settings.
import { isReady, job, readForm, run, settingsForm, wireForm } from './ai.js';
import { api, query } from './api.js';
import { languageName } from './languages.js';
import { go } from './router.js';
import { play, setSound, soundOn } from './sound.js';
import { discard, idOf, missingKeys, open, parseId, placeholderProblem, reload, save, state } from './store.js';
import { setTheme, theme } from './theme.js';
import { $, busy, button, confirmDialog, esc, icon, meter, openDialog, plural, setMeter, toast } from './ui.js';

// ---- Saving ----
let showText = () => {}; // set by the Texts screen: opens one text for editing
export const onShowText = fn => { showText = fn; };

/** Saves every edit. A text that lost a placeholder stops it, because it could crash the app; the user may insist. */
export async function saveAll({ force = false } = {}) {
  if (!state.pending.size) return true;
  const broken = [...state.pending.keys()].filter(id => placeholderProblem(...parseId(id)));
  if (broken.length && !force) {
    showText(broken[0]);
    toast(`${plural(broken.length, 'text')} with a wrong placeholder. Nothing was saved.`,
      { bad: true, action: { label: 'Save anyway', run: () => saveAll({ force: true }) } });
    return false;
  }
  const count = state.pending.size, undo = await save(new Map(state.pending));
  play('done');
  toast(`${plural(count, 'text')} saved`, { action: undoAction(undo) });
  return true;
}
const undoAction = undo => ({ label: 'Undo', run: async () => { toast(await undo() ? 'Undone' : 'These texts changed again since, so they were kept.'); } });
export async function discardAll() {
  if (await confirmDialog('Discard your changes?', `${plural(state.pending.size, 'text')} you typed will go back to what is in the files.`, 'Discard', 'Keep editing')) discard();
}

/** Call before anything that replaces the open file. Resolves to false when the user wants to stay. */
export async function readyToLeave() {
  if (job) {
    if (!await confirmDialog('Stop the translation?', 'What is already translated stays saved.', 'Stop', 'Keep translating')) return false;
    job?.controller.abort();
  }
  if (!state.pending.size) return true;
  const answer = await openDialog('Save your changes first?', `<p class="soft">${plural(state.pending.size, 'text')} in ${esc(state.project.name)} not saved.</p>`,
    [['stay', 'Keep editing'], ['discard', 'Discard'], ['save', 'Save', 'main']]);
  if (answer === 'save') return saveAll();
  if (answer !== 'discard') return false;
  discard();
  return true;
}
export async function openFile(path, file, screen = 'texts', onOpen) {
  if (file !== state.file) {
    if (!await readyToLeave()) return;
    await open(path, file);
  }
  onOpen?.();
  go(screen);
}

// ---- Translating ----
/** Asks for the AI settings when they are missing, says what will happen, and runs. */
export async function translateDialog(languages, onlyKeys) {
  if (job) throw new Error('A translation is already running. Wait for it or stop it first.');
  const work = languages
    .map(l => [l, missingKeys(l).map(k => k.name).filter(k => !onlyKeys || onlyKeys.includes(k))])
    .filter(([, keys]) => keys.length);
  if (!work.length) return toast('Nothing is missing here');
  const total = work.reduce((sum, [, keys]) => sum + keys.length, 0);
  const summary = `<ul class="lines">${work.map(([l, keys]) => `<li class="row"><span class="grow">${esc(languageName(l))}</span><b class="num">${keys.length}</b></li>`).join('')}</ul>
    <p class="soft">Each text is saved as soon as it is ready and goes to Review, so somebody can check it.</p>`;
  const form = await settingsForm();
  const ready = isReady();
  const answer = await openDialog(`Translate ${plural(total, 'missing text')}`,
    summary + (ready ? `<details><summary>AI service and key</summary><div style="padding-top:14px">${form}</div></details>` : form),
    [['no', 'Cancel'], ['yes', `${icon('spark')}Translate`, 'main']],
    { onOpen: wireForm, onButton: (dialog, name) => name === 'yes' ? openIfInvalid(dialog) : undefined });
  if (answer === 'yes') await translate(work);
}
function openIfInvalid(dialog) {
  try { readForm(dialog); }
  catch (e) { dialog.querySelector('details')?.setAttribute('open', ''); throw e; }
}

/** Runs with a progress bar at the bottom of the page, so the user can keep working. */
export async function translate(work, { known, quiet = false } = {}) {
  const dock = $('job');
  if (!quiet) {
    dock.innerHTML = `<span class="grow" role="status"></span>${button('Stop', 'stop-job', { cls: 'tight' })}${meter('job', 0)}`;
    setMeter(dock.querySelector('.meter'), 0);
    dock.hidden = false;
  }
  const result = await run(work, {
    known,
    onProgress: ({ done, total, language }) => {
      const percent = Math.round(100 * done / total);
      if (!quiet) {
        dock.firstElementChild.textContent = `Translating to ${languageName(language)}: ${done} of ${total}`;
        setMeter(dock.querySelector('.meter'), percent);
      }
      document.dispatchEvent(new CustomEvent('translate-progress', { detail: { done, total, percent } }));
    },
  });
  dock.hidden = true;
  if (!quiet) report(result);
  return result;
}
export function report({ translated, refused, stopped, error, undo }) {
  const parts = [`${plural(translated, 'text')} translated`];
  if (refused) parts.push(`${refused} refused because the AI changed a placeholder or sent nothing`);
  if (stopped) parts.push('stopped');
  if (error) parts.push(error.message);
  play(error ? 'error' : 'done');
  toast(parts.join('. '), {
    bad: !!error,
    action: translated ? undoAction(undo) : undefined,
  });
}

// ---- New key ----
/** @returns {Promise<string|null>} the name of the new key */
export async function newKeyDialog(name = '') {
  let created = null;
  await openDialog('New key', `
    <label class="label">Name<input class="field mono" name="key" spellcheck="false" autocomplete="off" value="${esc(name)}"><small>As the code will use it, for example HomeTitle</small></label>
    <label class="label">Base text<textarea class="field" name="text" rows="2"></textarea></label>
    <p class="soft small">It is added to every language file, marked as missing, and to Designer.cs when there is one.</p>`,
  [['no', 'Cancel'], ['yes', 'Add key', 'main']], {
    onOpen: d => d.querySelector(name ? '[name=text]' : '[name=key]').focus(),
    onButton: async (d, answer) => {
      if (answer !== 'yes') return;
      const key = d.querySelector('[name=key]').value.trim(), value = d.querySelector('[name=text]').value;
      // Same rule as AddKeyService.cs.
      if (!/^[A-Za-z_][A-Za-z0-9_.]*$/.test(key)) throw new Error('Start the name with a letter and use only letters without accents, numbers, "_" and ".".');
      if (!value.trim()) throw new Error('Write the base text.');
      await api('/translate/key', { resxFile: state.file, key, value, translations: {} });
      await reload();
      created = key;
    },
  });
  if (created) toast(`${created} added`);
  return created;
}

// ---- Excel ----
export async function exportExcel() {
  if (state.pending.size) throw new Error('Save or discard your changes first, so the file has the current texts.');
  const link = document.createElement('a');
  link.href = URL.createObjectURL(await api('/translate/export' + query({ resxFile: state.file })));
  link.download = state.file.split(/[\\/]/).pop().replace(/\.resx$/i, '.xlsx');
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000); // the download has started by then
}
export function importExcel() {
  if (state.pending.size) throw new Error('Save or discard your changes first.');
  const input = Object.assign(document.createElement('input'), { type: 'file', accept: '.xlsx' });
  return new Promise((resolve, reject) => {
    input.oncancel = () => resolve();
    input.onchange = async () => {
      try {
        const body = new FormData();
        body.append('file', input.files[0]);
        const result = await api('/translate/import' + query({ resxFile: state.file }), body);
        await reload();
        const skipped = result.skippedColumns?.length ? ` Columns without a language here: ${result.skippedColumns.join(', ')}.` : '';
        toast(`${plural(result.keysUpdated ?? 0, 'text')} read from the spreadsheet.${skipped}`);
        resolve();
      } catch (e) { reject(e); }
    };
    input.click();
  });
}

// ---- Settings ----
const SHORTCUTS = [['Ctrl S', 'Save'], ['Ctrl F', 'Search the texts'], ['Ctrl Enter', 'Next text, or approve in Review'], ['Alt ↓ / Alt ↑', 'Next or previous key'],
  ['Alt 1 / 2 / 3', 'Texts, Review, Check'], ['A  E  R  S', 'Approve, edit, reject, skip in Review'], ['Esc', 'Close, or leave the field']];

export async function settingsDialog(version) {
  const choice = theme();
  await openDialog('Settings', `
    <div class="label">Appearance<div class="seg" role="group" aria-label="Appearance">${[['system', 'System'], ['light', 'Light'], ['dark', 'Dark']].map(([v, t]) =>
      `<button type="button" data-theme-choice="${v}" aria-pressed="${v === choice}">${t}</button>`).join('')}</div></div>
    <label class="check"><input type="checkbox" name="sound" ${soundOn() ? 'checked' : ''}> Play a sound when something finishes</label>
    <h3 style="margin:8px 0 0;font-size:1em">AI translation</h3>
    ${await settingsForm()}
    <details><summary>Keyboard shortcuts</summary><ul class="lines" style="margin-top:10px">${SHORTCUTS.map(([k, t]) => `<li class="row"><span class="grow">${t}</span><kbd>${k}</kbd></li>`).join('')}</ul></details>
    <p class="soft small">resx-lint ${esc(version)}</p>`,
  [['cancel', 'Cancel'], ['save', 'Save', 'main']], {
    onOpen: dialog => {
      wireForm(dialog);
      for (const b of dialog.querySelectorAll('[data-theme-choice]')) b.onclick = () => {
        setTheme(b.dataset.themeChoice);
        for (const other of dialog.querySelectorAll('[data-theme-choice]')) other.setAttribute('aria-pressed', other === b);
      };
    },
    onButton: (dialog, name) => {
      if (name !== 'save') return;
      setSound(dialog.querySelector('[name=sound]').checked);
      readForm(dialog, { complete: false });
    },
  }).then(answer => { if (answer !== 'save') setTheme(choice); });
}

// ---- Update ----
export async function updateDialog({ currentVersion, latestVersion }) {
  await openDialog(`Update to ${latestVersion}`, `
    <p class="soft">You have ${esc(currentVersion)}. resx-lint closes, installs the new version and opens again; it takes about a minute.</p>
    <pre class="lines mono" id="update-log" style="padding:12px;white-space:pre-wrap" hidden></pre>`,
  [['no', 'Not now'], ['yes', 'Update', 'main']], {
    onButton: async (dialog, name) => {
      if (name !== 'yes') return;
      if (state.pending.size) throw new Error('Save or discard your changes first.');
      const log = dialog.querySelector('#update-log'), submit = dialog.querySelector('[value=yes]');
      const result = await busy(submit, () => api('/update/install', undefined, { method: 'POST' }));
      submit.disabled = true;
      log.hidden = false;
      log.textContent = `${result.commandOutput ?? ''}\n${result.success === false
        ? `${result.error ?? 'The update failed.'}\nStop resx-lint in the terminal and run:\ndotnet tool update --global ResxLint`
        : 'Reload this page when resx-lint is open again.'}`.trim();
      return false;
    },
  });
}

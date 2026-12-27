// Runs the linter without changing anything and shows the problems by cause, each with what to do about it.
import { api, query } from '../api.js';
import { currentScreen, define, go } from '../router.js';
import { play } from '../sound.js';
import { idOf, on, reload, state } from '../store.js';
import { newKeyDialog, readyToLeave } from '../tasks.js';
import { $, button, esc, icon, meter, openDialog, plural, register, setMeter, toast } from '../ui.js';
import { openText } from './texts.js';

// Codes of Services/LintService.cs, in the order they matter: [title, why it matters].
const CAUSES = {
  TRANS001: ['Used in XAML, but does not exist', 'The app shows the key instead of a text, or does not open the page.'],
  TRANS004: ['Used in code, but does not exist', 'The project does not build.'],
  TRANS009: ['Keys that differ only in capital letters', 'They are easy to mix up, and only one of them is shown.'],
  TRANS010: ['Asked for by the localizer, but does not exist', 'The app shows the key instead of a text.'],
  TRANS007: ['Base text empty or not written yet', 'This is what people see when a translation is missing.'],
  TRANS005: ['Translated, but not in the base file', 'The code cannot use a key that only one language has.'],
  TRANS002: ['Repeated keys', 'Only one of the values is used.'],
  TRANS003: ['Not in Designer.cs', 'The code cannot use these keys by name.'],
  TRANS006: ['Missing translations', 'The app shows the base text in these languages.'],
};
const FIRST_ISSUES = 40; // a cause with hundreds of issues shows these and a button for the rest
let connection = null, running = false, stopListening = [];
const showAll = new Set();

function render(root) {
  root.innerHTML = `<div class="row" style="margin-bottom:18px"><h1 class="grow">Check</h1><span id="fix-all"></span>${button(icon('refresh') + 'Check again', 'check-again')}</div><div id="result"></div>`;
  showAll.clear();
  if (state.lint) draw(); else check();
  stopListening = [on('project', () => currentScreen() === 'check' && go('check'))];
}
const leave = () => stopListening.forEach(stop => stop());

/** Live progress of the server. Without it the check still works, only the bar does not move. */
async function progressChannel() {
  if (connection?.state === 'Connected') return connection.connectionId;
  try {
    connection = new signalR.HubConnectionBuilder().withUrl('/hubs/lint').configureLogging('none').build();
    connection.on('LintProgress', p => {
      const bar = $('result')?.querySelector('[data-meter=check]');
      if (!bar) return;
      setMeter(bar, Math.round(100 * p.step / p.totalSteps));
      $('step').textContent = p.message;
    });
    await connection.start();
    return connection.connectionId;
  } catch { return null; }
}

async function check() {
  if (running) return;
  running = true;
  const { file, project } = state;
  $('fix-all').innerHTML = '';
  $('result').innerHTML = `<section class="panel pad stack"><p id="step" role="status">Reading the project</p>${meter('check', 0)}</section>`;
  setMeter($('result').querySelector('.meter'), 0);
  try {
    let result, writes;
    // Texts saved during the check make its result old. Three times is enough: the AI may be saving all the time.
    for (let i = 0; i < 3 && writes !== state.writes; i++) {
      writes = state.writes;
      result = await api('/lint/run', { projectDir: project.path, resxFile: file, whatIf: true, connectionId: await progressChannel() });
    }
    if (file !== state.file) return;
    state.lint = result;
    document.dispatchEvent(new Event('lint'));
    if (currentScreen() === 'check') draw();
  } catch (e) {
    if (currentScreen() === 'check') $('result').innerHTML = `<section class="panel empty"><h2>The check did not finish</h2><p class="soft">${esc(e.message)}</p>${button('Try again', 'check-again', { cls: 'main' })}</section>`;
  } finally { running = false; }
}

function draw() {
  const { issues } = state.lint, fixable = issues.filter(i => i.canAutoFix).length;
  $('fix-all').innerHTML = fixable ? button(`Fix ${plural(fixable, 'problem')}`, 'fix-all', { cls: 'main' }) : '';
  if (!issues.length) {
    $('result').innerHTML = `<section class="panel empty">${icon('check', 'tick')}<h2>No problems</h2><p class="soft">All ${state.keys.length.toLocaleString('en')} keys exist where the code uses them, in every language.</p></section>`;
    return;
  }
  const order = Object.keys(CAUSES), rank = code => order.includes(code) ? order.indexOf(code) : order.length;
  const codes = [...new Set(issues.map(i => i.code))];
  const isFatal = code => issues.some(i => i.code === code && i.severity === 'fatal');
  codes.sort((a, b) => isFatal(b) - isFatal(a) || rank(a) - rank(b));
  $('result').innerHTML = codes.map((code, i) => causeHtml(code, issues.filter(x => x.code === code), isFatal(code), i === 0 || isFatal(code))).join('');
}
function causeHtml(code, issues, fatal, open) {
  const [title, why] = CAUSES[code] ?? [code, ''];
  const shown = showAll.has(code) ? issues : issues.slice(0, FIRST_ISSUES);
  return `<details class="issues panel" ${open || showAll.has(code) ? 'open' : ''}><summary>${icon('right')}<div class="grow"><h2>${title}</h2><p class="soft">${why}</p></div>
    <span class="soft mono">${esc(code)}</span><span class="tag ${fatal ? 'bad' : 'warn'}">${plural(issues.length, fatal ? 'error' : 'warning')}</span></summary>
    ${shown.map(issueHtml).join('')}${shown.length < issues.length ? `<div class="issue">${button(`Show all ${issues.length}`, 'show-all', { cls: 'tight', data: { code } })}</div>` : ''}</details>`;
}
function issueHtml(i) {
  const language = i.file.match(/\.([A-Za-z]{2,3}(?:-[A-Za-z0-9]+)*)\.resx$/)?.[1];
  const place = `${esc(i.file)}${i.line ? `:${i.line}` : ''}`;
  const hint = i.similarKeys?.length ? `Did you mean ${i.similarKeys.map(k => `<code>${esc(k)}</code>`).join(' or ')}?` : i.canAutoFix ? esc(i.fixDescription) : '';
  const action = { TRANS001: 'create', TRANS004: 'create', TRANS010: 'create', TRANS006: 'translate', TRANS007: 'write' }[i.code];
  const act = action === 'create' ? button('Create key', 'create-key', { cls: 'tight', data: { key: i.key } })
    : action === 'translate' ? button('Translate', 'fix-text', { cls: 'tight', data: { id: idOf(language, i.key) } })
    : action === 'write' ? button('Write', 'fix-text', { cls: 'tight', data: { id: idOf('base', i.key) } }) : '';
  return `<div class="issue"><b class="mono">${esc(i.key)}</b><span class="soft mono">${place}</span><span class="grow soft">${hint}</span>${act}</div>`;
}

async function fixAll() {
  if (!await readyToLeave()) return; // the fix rewrites the files, and unsaved edits must not be based on the old ones
  const where = query({ projectDir: state.project.path, resxFile: state.file });
  const { preview } = await api('/lint/auto-fix/preview' + where);
  if (!preview.length) return check();
  const answer = await openDialog(`Fix ${plural(preview.length, 'problem')}?`, `<p class="soft">These changes are written to your files:</p>
    <ul class="lines">${preview.map(p => `<li><b class="mono">${esc(p.key)}</b> <span class="soft">${esc(p.fixDescription)}</span></li>`).join('')}</ul>`,
  [['no', 'Cancel'], ['yes', 'Fix', 'main']]);
  if (answer !== 'yes') return;
  await api('/lint/auto-fix/apply' + where, undefined, { method: 'POST' });
  play('done');
  toast(`${plural(preview.length, 'problem')} fixed. Build the project again.`);
  await reload(); // draws this screen again, which runs a new check
}

register({
  'check-again': check,
  'fix-all': fixAll,
  'show-all': el => { showAll.add(el.dataset.code); draw(); },
  'create-key': async el => { await newKeyDialog(el.dataset.key); },
  'fix-text': el => openText(el.dataset.id),
});
define('check', { title: 'Check', needsFile: true, render, leave });

// "Add language" in four steps: language, how to translate, a sample to judge the quality, and the whole run.
// The file is created only when the user confirms, and a sample already paid for is not translated twice.
import { baseLanguage, isReady, job, readForm, settingsForm, translateTexts, wireForm } from '../ai.js';
import { api } from '../api.js';
import { flag, languageName, LANGUAGES } from '../languages.js';
import { currentScreen, define, go } from '../router.js';
import { play } from '../sound.js';
import { idOf, missingKeys, reload, state } from '../store.js';
import { report, translate } from '../tasks.js';
import { $, busy, button, esc, icon, meter, plural, register, setMeter, toast } from '../ui.js';
import { showTexts } from './texts.js';

const SAMPLE = 10; // texts translated before deciding
const STEPS = ['Language', 'How', 'Sample', 'Translation'];
let w; // { step, code, how, sample: Map(id -> text), running, result }

function render(root) {
  if (!w?.running) w = { step: 1, code: null, how: 'ai', sample: new Map(), running: false, result: null }; // coming back during its run keeps showing it
  root.innerHTML = '<div class="wizard stack"><h1>Add language</h1><ol class="steps" id="steps"></ol><section class="panel pad stack" id="step-body"></section></div>';
  draw();
}

async function draw() {
  $('steps').innerHTML = STEPS.map((s, i) => `<li ${i + 1 === w.step ? 'aria-current="step"' : i + 1 < w.step ? 'class="done"' : ''}><b>${i + 1 < w.step ? icon('check') : i + 1}</b><span>${s}</span></li>`).join('');
  await [chooseLanguage, chooseHow, showSample, showRun][w.step - 1]($('step-body'));
}
function goTo(step) { w.step = step; return draw(); }

// ---- 1 ----
function chooseLanguage(body) {
  body.innerHTML = `<div class="search">${icon('search')}<input class="field" id="find-language" type="search" placeholder="Search, or type a code such as fr-CA" aria-label="Search a language"></div>
    <div class="choices" id="languages"></div><div class="row"><span class="grow"></span>${button('Continue', 'wizard-how', { cls: 'main', attrs: 'id="continue"' })}</div>`;
  const draw = () => {
    const text = $('find-language').value.trim(), search = text.toLowerCase();
    const taken = new Set([...state.languages, baseLanguage()].map(c => c?.toLowerCase()));
    const found = LANGUAGES.filter(([c, n]) => !taken.has(c.toLowerCase()) && (c.toLowerCase().includes(search) || n.toLowerCase().includes(search))).map(([c]) => c);
    // Any code works, the list only has the common ones. The server refuses codes that do not exist.
    if (/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(text) && !taken.has(search) && !found.some(c => c.toLowerCase() === search)) found.push(text);
    $('languages').innerHTML = found.map(c => `<button type="button" class="choice" data-act="pick-language" data-code="${esc(c)}" aria-pressed="${c === w.code}">${flag(c)}<span class="grow">${esc(languageName(c))}</span><span class="mono soft">${esc(c)}</span></button>`).join('')
      || '<p class="soft" style="grid-column:1/-1">No other language with this name.</p>';
    $('continue').disabled = !w.code;
  };
  $('find-language').oninput = draw;
  draw();
  $('find-language').focus();
}

// ---- 2 ----
async function chooseHow(body) {
  const chars = state.keys.reduce((sum, k) => sum + k.baseValue.length, 0);
  const option = (value, title, text) => `<button type="button" class="choice" data-act="pick-how" data-how="${value}" aria-pressed="${value === w.how}"><span><b>${title}</b><br><span class="soft">${text}</span></span></button>`;
  const form = await settingsForm();
  body.innerHTML = `<div class="two">${option('ai', 'Translate with AI', `${plural(state.keys.length, 'text')}, ${chars.toLocaleString('en')} characters. You see ${SAMPLE} before the rest.`)}
      ${option('manual', 'Translate myself', 'Creates the file and lists every text as missing.')}</div>
    <div id="ai-part" ${w.how === 'ai' ? '' : 'hidden'}>${isReady() ? `<details><summary>AI service and key</summary><div style="padding-top:14px">${form}</div></details>` : form}</div>
    <div class="row">${button('Back', 'wizard-back')}<span class="grow"></span>${button(w.how === 'ai' ? 'See a sample' : 'Create the file', 'wizard-next', { cls: 'main', attrs: 'id="wizard-next"' })}</div>`;
  wireForm(body);
}

// ---- 3 ----
function showSample(body) {
  const keys = sampleKeys(), refused = keys.filter(k => !w.sample.has(idOf(w.code, k.name))).length, rest = state.keys.length - w.sample.size;
  body.innerHTML = `<h2>Does this read well in ${esc(languageName(w.code))}?</h2><div style="overflow-x:auto"><table class="pairs"><thead><tr><th>Base text</th><th>${esc(languageName(w.code))}</th></tr></thead>
    <tbody>${keys.map(k => { const t = w.sample.get(idOf(w.code, k.name)); return `<tr><td dir="auto">${esc(k.baseValue)}</td><td class="landed-text" lang="${esc(w.code)}" dir="auto">${t ? esc(t) : '<span class="tag bad">Refused: a placeholder changed</span>'}</td></tr>`; }).join('')}</tbody></table></div>
    ${refused ? `<p class="soft">Refused texts stay missing. Another model may do better.</p>` : ''}
    <div class="row">${button('Change the service', 'wizard-back')}<span class="grow"></span>${button(rest > 0 ? `Translate the other ${rest.toLocaleString('en')}` : 'Save these texts', 'wizard-run', { cls: 'main' })}</div>`;
}
/** Texts with placeholders first (where the AI fails most), then the longest: the hard ones tell more than "OK" and "Cancel". */
function sampleKeys() {
  const weight = k => (/\{[^{}]+\}/.test(k.baseValue) ? 1000 : 0) + Math.min(k.baseValue.length, 200);
  return state.keys.filter(k => k.baseValue.trim()).toSorted((a, b) => weight(b) - weight(a)).slice(0, SAMPLE);
}

// ---- 4 ----
function showRun(body) {
  const name = esc(languageName(w.code)), r = w.result;
  if (!r) {
    body.innerHTML = `<h2>Translating to ${name}</h2>${meter(`run|${w.code}`, 0)}<p class="soft num" id="run-count" role="status">Starting</p>
      <div class="row"><p class="soft grow">You can use the other screens meanwhile.</p>${button('Stop', 'stop-job')}</div>`;
    return;
  }
  const isDone = !r.error && !r.stopped;
  const text = [`${plural(r.translated, 'text')} translated`, r.refused && `${r.refused} left missing`, r.error?.message].filter(Boolean).join('. ');
  body.innerHTML = `<div class="empty" style="padding:24px 0">${isDone ? icon('check', 'tick') : ''}<h2>${isDone ? `${name} is ready` : r.stopped ? 'Stopped' : 'The translation did not finish'}</h2><p class="soft">${esc(text)}</p>
    <div class="row">${r.translated ? button(`Review ${plural(r.translated, 'text')}`, 'wizard-review', { cls: 'main' }) : ''}${button('See the texts', 'wizard-texts')}</div></div>`;
}
document.addEventListener('translate-progress', ({ detail }) => {
  const count = $('run-count');
  if (!count) return;
  count.textContent = `${detail.done} of ${detail.total} texts`;
  setMeter($('step-body').querySelector('.meter'), detail.percent);
});

async function createFile() {
  const { code } = await api('/translate/language', { resxFile: state.file, code: w.code });
  // The server may write the code differently (fr-ca becomes fr-CA), and the sample is stored under the code.
  if (code !== w.code) w.sample = new Map([...w.sample].map(([id, text]) => [idOf(code, id.slice(id.indexOf('|') + 1)), text]));
  w.code = code;
  await reload();
}

register({
  'pick-language': el => {
    w.code = el.dataset.code;
    for (const b of $('languages').children) b.setAttribute('aria-pressed', b === el);
    $('continue').disabled = false;
  },
  'pick-how': el => {
    w.how = el.dataset.how;
    for (const b of el.parentElement.children) b.setAttribute('aria-pressed', b === el);
    $('ai-part').hidden = w.how !== 'ai';
    $('wizard-next').textContent = w.how === 'ai' ? 'See a sample' : 'Create the file';
  },
  'wizard-how': () => { w.sample = new Map(); return goTo(2); },
  'wizard-back': () => goTo(w.step - 1),
  'wizard-next': async el => {
    if (w.how === 'manual') {
      await createFile();
      showTexts({ filter: 'missing', language: w.code });
      go('texts');
      return toast(`${languageName(w.code)} added`);
    }
    try { readForm($('step-body')); }
    catch (e) { $('step-body').querySelector('details')?.setAttribute('open', ''); throw e; }
    await busy(el, async () => {
      const keys = sampleKeys(), code = w.code;
      const texts = await translateTexts(keys.map(k => k.baseValue), code);
      w.sample = new Map(keys.flatMap((k, i) => texts[i] ? [[idOf(code, k.name), texts[i]]] : []));
    });
    if (currentScreen() === 'language') await goTo(3);
  },
  'wizard-run': async el => {
    if (job) throw new Error('Another translation is running. Wait for it or stop it first.');
    await busy(el, createFile);
    w.running = true;
    await goTo(4);
    const names = missingKeys(w.code).map(k => k.name), wizard = w;
    // Texts of the sample first, so the first batch does not wait for the AI.
    const inSample = name => w.sample.has(idOf(w.code, name));
    try { wizard.result = await translate([[w.code, [...names.filter(inSample), ...names.filter(n => !inSample(n))]]], { known: w.sample, quiet: true }); }
    finally { wizard.running = false; }
    if (currentScreen() !== 'language' || w !== wizard) return report(wizard.result);
    if (!wizard.result.error) play('done');
    draw();
  },
  'wizard-review': () => go('review'),
  'wizard-texts': () => { showTexts({ filter: 'all', language: w.code }); go('texts'); },
});
define('language', { title: 'Add language', needsFile: true, render });

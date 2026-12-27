// AI translation: which service and key to use, and the run that fills missing texts in batches.
import { api } from './api.js';
import { LANGUAGES, languageName } from './languages.js';
import { idOf, isMissing, parseId, save, state, textOf } from './store.js';
import { esc } from './ui.js';

const BATCH = 20; // texts per request: large enough to be fast, small enough for the AI not to lose count

// ---- Settings ----
// The key stays in this tab (sessionStorage) unless the user asks to remember it in this browser.
const NAMES = {
  provider: 'resx-lint-ai-provider', key: 'resx-lint-ai-key',
  endpoint: 'resx-lint-ai-custom-endpoint', model: 'resx-lint-ai-custom-model',
};
const REMEMBER = 'resx-lint-ai-remember', BASE_LANGUAGE = 'resx-lint-default-lang';

export function baseLanguage() {
  const saved = localStorage.getItem(BASE_LANGUAGE);
  return saved && saved !== 'Default' ? saved : null; // "Default" is what older versions stored for "not chosen"
}
export function settings() {
  const read = name => sessionStorage.getItem(name) ?? localStorage.getItem(name) ?? '';
  return {
    provider: read(NAMES.provider) || 'openai', key: read(NAMES.key), endpoint: read(NAMES.endpoint), model: read(NAMES.model),
    remember: !!localStorage.getItem(REMEMBER),
  };
}
export function isReady() {
  const s = settings();
  return !!s.key && !!baseLanguage() && (s.provider !== 'custom' || !!(s.endpoint && s.model));
}

let providerList;
export const providers = () => providerList ??= api('/translate/providers').catch(e => { providerList = null; throw e; });

/** Fields for base language, service and key. Used by Settings, by the translate dialog and by "Add language". */
export async function settingsForm() {
  const list = await providers(), s = settings(), base = baseLanguage();
  const languages = base && !LANGUAGES.some(([c]) => c === base) ? [[base, base], ...LANGUAGES] : LANGUAGES;
  return `<div class="stack" id="ai-form">
    <label class="label">Your base texts are in
      <select class="field" name="base"><option value="">Choose the language</option>${languages.map(([c, n]) =>
        `<option value="${esc(c)}" ${c === base ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select></label>
    <label class="label">AI service
      <select class="field" name="provider">${list.map(p =>
        `<option value="${esc(p.id)}" data-docs="${esc(p.docsUrl)}" ${p.id === s.provider ? 'selected' : ''}>${esc(p.model ? `${p.name} (${p.model})` : p.name)}</option>`).join('')}</select></label>
    <div class="stack" data-custom hidden>
      <label class="label">Address<input class="field" name="endpoint" type="url" placeholder="https://example.com/v1/chat/completions" value="${esc(s.endpoint)}"></label>
      <label class="label">Model<input class="field" name="model" value="${esc(s.model)}"></label></div>
    <div class="stack" style="gap:6px"><label class="label">API key
      <input class="field" name="key" type="password" autocomplete="off" spellcheck="false" value="${esc(s.key)}"></label>
      <p class="soft small">Your texts go from this computer straight to the service, which charges your account. <a data-docs-link target="_blank" rel="noopener">Get a key</a></p></div>
    <label class="check"><input type="checkbox" name="remember" ${s.remember ? 'checked' : ''}> Remember the key in this browser</label></div>`;
}
/** Shows the custom fields and the "Get a key" link that belong to the chosen service. */
export function wireForm(root) {
  const form = root.querySelector('#ai-form');
  if (!form) return;
  const select = form.querySelector('[name=provider]'), link = form.querySelector('[data-docs-link]');
  const update = () => {
    // The list of services is downloaded, so its links are checked before use.
    const docs = URL.parse(select.selectedOptions[0]?.dataset.docs)?.protocol === 'https:' ? select.selectedOptions[0].dataset.docs : null;
    form.querySelector('[data-custom]').hidden = select.value !== 'custom';
    link.hidden = !docs;
    if (docs) link.href = docs;
  };
  select.addEventListener('change', update);
  update();
}
/**
 * Stores what is in the form, if there is one.
 * @param {{ complete?: boolean }} options complete: throws, focusing the field, when something needed is empty
 */
export function readForm(root, { complete = true } = {}) {
  const form = root.querySelector('#ai-form');
  if (!form) return;
  const field = name => form.querySelector(`[name=${name}]`);
  const value = name => field(name).value.trim();
  const need = (name, message) => {
    if (value(name)) return;
    field(name).focus();
    throw new Error(message);
  };
  if (complete) {
    need('base', 'Choose the language of your base texts.');
    if (value('provider') === 'custom') {
      need('endpoint', 'Enter the address of your AI service.');
      need('model', 'Enter the model name.');
    }
    need('key', 'Enter the API key of your AI service.');
  }
  if (value('base')) localStorage.setItem(BASE_LANGUAGE, value('base'));
  const remember = field('remember').checked;
  if (remember) localStorage.setItem(REMEMBER, '1'); else localStorage.removeItem(REMEMBER);
  for (const [name, storage] of Object.entries(NAMES)) {
    sessionStorage.setItem(storage, value(name));
    if (name !== 'key' || remember) localStorage.setItem(storage, value(name)); else localStorage.removeItem(storage);
  }
}

// ---- Translating ----
/** Translates some base texts without saving. Returns one text per source; null when refused or empty. */
export async function translateTexts(texts, language, signal) {
  const s = settings();
  const result = await api('/translate/ai', {
    provider: s.provider, apiKey: s.key, texts, sourceLang: baseLanguage(), targetLang: language,
    ...(s.provider === 'custom' && { customEndpoint: s.endpoint, customModel: s.model }),
  }, { signal });
  if (!result.success) throw new Error(`${languageName(language)}: ${result.error ?? 'the AI service did not answer.'}`);
  return result.translations.map(t => t?.trim() || null);
}

export let job = null; // the run in progress: { done, total, language, controller }

/**
 * Fills texts language by language, saving after each batch, so stopping keeps what is ready.
 * @param {[language: string, keys: string[]][]} work
 * @param {{ onProgress: Function, known?: Map<string, string> }} options known: texts already translated (the sample)
 * @returns {Promise<{ translated: number, refused: number, stopped: boolean, error?: Error, undo: Function }>}
 */
export async function run(work, { onProgress, known = new Map() }) {
  if (job) throw new Error('A translation is already running.');
  const file = state.file, undos = [];
  const result = {
    translated: 0, refused: 0, stopped: false,
    undo: async () => { let count = 0; for (const undo of undos.toReversed()) count += await undo(); return count; },
  };
  job = { done: 0, total: work.reduce((sum, [, keys]) => sum + keys.length, 0), language: work[0]?.[0], controller: new AbortController() };
  try {
    for (const [language, keys] of work) {
      for (let i = 0; i < keys.length; i += BATCH) {
        job.language = language;
        onProgress(job);
        const answers = await translateBatch(language, keys.slice(i, i + BATCH), known, job.controller.signal);
        if (file !== state.file) throw new DOMException('Another file was opened', 'AbortError');
        // The user keeps working meanwhile: what a person wrote, saved or not, wins over the AI.
        const byPerson = id => state.pending.has(id) || !isMissing(...parseId(id));
        const changes = new Map([...answers].filter(([id]) => !byPerson(id)));
        if (changes.size) undos.push(await save(changes, { byAi: true, file }));
        const size = Math.min(BATCH, keys.length - i);
        result.translated += changes.size;
        result.refused += size - answers.size;
        job.done += size;
        job.controller.signal.throwIfAborted();
      }
    }
    onProgress(job);
  } catch (e) {
    if (e.name === 'AbortError') result.stopped = true; else result.error = e;
  } finally { job = null; }
  return result;
}
async function translateBatch(language, keys, known, signal) {
  const ask = keys.filter(k => !known.has(idOf(language, k)));
  const answers = ask.length ? await translateTexts(ask.map(k => textOf('base', k)), language, signal) : [];
  return new Map(keys.flatMap(k => {
    const text = known.get(idOf(language, k)) ?? answers[ask.indexOf(k)];
    return text ? [[idOf(language, k), text]] : [];
  }));
}

// Queue of texts written by the AI. One at a time, made for the keyboard: A approve, E edit, R reject, S skip.
import { flag, languageName } from '../languages.js';
import { currentScreen, define, go } from '../router.js';
import { approve, on, parseId, placeholderProblem, reviewLater, save, state, textOf, usages } from '../store.js';
import { $, button, calm, confirmDialog, esc, icon, meter, plural, register, setMeter, toast } from '../ui.js';

const EXIT_MS = 260;
let done = 0; // checked since this screen was opened, for the progress bar
let stopListening = [];

const firstId = () => state.review.keys().next().value;

function render(root) {
  done = 0;
  root.innerHTML = `<div class="review stack"><div class="row"><h1 class="grow">Review</h1><span class="soft num" id="left" role="status"></span>
    ${button('Approve all', 'approve-all', { cls: 'quiet tight', attrs: 'id="approve-all"' })}</div>
    <div id="progress">${meter('review', 0)}</div><div id="card" style="position:relative"></div></div>`;
  setMeter($('progress').firstElementChild, 0);
  draw();
  stopListening = [on('texts', draw), on('project', () => currentScreen() === 'review' && go('review'))];
}
const leave = () => stopListening.forEach(stop => stop());

function draw() {
  const id = firstId(), left = state.review.size;
  $('left').textContent = left ? `${left} left` : '';
  $('progress').hidden = $('approve-all').hidden = !left;
  setMeter($('progress').firstElementChild, Math.round(100 * done / (done + left || 1)));
  if (!id) {
    $('card').innerHTML = `<section class="panel empty">${icon('check', 'tick')}<h2>${done ? `${plural(done, 'text')} checked` : 'Nothing to review'}</h2>
      <p class="soft">${done ? 'Nothing else is waiting.' : 'Texts translated by AI wait here until somebody checks them.'}</p>${button('Back to the texts', 'back-to-texts', { cls: done ? 'main' : '' })}</section>`;
    return;
  }
  if ($('card').firstElementChild?.dataset.id === id) return; // more texts arrived; the one on screen may be half edited
  const [language, key] = parseId(id);
  $('card').innerHTML = `<section class="panel card stack" data-id="${esc(id)}">
    <p class="soft"><span class="mono">${esc(key)}</span><span id="where"></span></p>
    <div><p class="soft">Base text</p><p class="say" dir="auto">${esc(textOf('base', key))}</p></div>
    <div class="stack" style="gap:6px"><label class="row soft" for="review-text">${flag(language)}${esc(languageName(language))}</label>
      <textarea class="field say" id="review-text" rows="1" lang="${esc(language)}" dir="auto">${esc(textOf(language, key))}</textarea></div>
    <div class="row">${button('Approve <kbd>A</kbd>', 'approve', { cls: 'main' })}${button('Edit <kbd>E</kbd>', 'edit')}${button('Reject <kbd>R</kbd>', 'reject', { cls: 'danger' })}${button('Skip <kbd>S</kbd>', 'skip')}</div></section>
    <p class="soft small" style="margin-top:12px">While editing, <kbd>Ctrl Enter</kbd> approves and <kbd>Esc</kbd> leaves the field.</p>`;
  usages().then(all => {
    const place = all[key]?.[0];
    if (place && firstId() === id) $('where').innerHTML = `, used in <span class="mono">${esc(place.file)}:${place.line}</span>`;
  }, () => { /* only extra information: the review works without it */ });
}

/** The decided card leaves to the side while the next one is already usable below it. */
function sendAway(x, y = 0) {
  const card = $('card').querySelector('.card');
  if (!card || calm()) return;
  const ghost = card.cloneNode(true);
  for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
  ghost.querySelector('textarea').value = card.querySelector('textarea').value;
  Object.assign(ghost.style, { position: 'absolute', inset: '0 0 auto', pointerEvents: 'none', zIndex: 1 });
  ghost.inert = true;
  requestAnimationFrame(() => {
    $('card').append(ghost);
    // It stays solid at first and the next card waits to appear: two texts seen through each other cannot be read.
    ghost.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, offset: .4 }, { opacity: 0, transform: `translate(${x}px, ${y}px)` }], { duration: EXIT_MS, easing: 'ease-in' })
      .finished.finally(() => ghost.remove());
    $('card').firstElementChild.animate([{ opacity: 0 }, { opacity: 0, offset: .5 }, { opacity: 1 }], { duration: EXIT_MS + 80 });
  });
}

let deciding = false; // a held key must not decide the next text before anyone saw it
async function decide(work) {
  if (deciding || !firstId()) return;
  deciding = true;
  try { await work(firstId(), $('review-text').value); }
  finally { deciding = false; }
}
const undoOne = undo => ({ action: { label: 'Undo', run: async () => {
  done--; // before undo, which draws the screen again
  try { await undo(); } catch (e) { done++; throw e; }
} } });

register({
  approve: () => decide(async (id, text) => {
    const problem = placeholderProblem(...parseId(id), text);
    if (problem) throw new Error(`Keep the placeholders of the base text: ${[...problem.lost, ...problem.extra].join(' ')}`);
    if (!text.trim()) throw new Error('The text is empty. Reject it to leave it missing.');
    done++;
    sendAway(90);
    try {
      const undo = text === state.review.get(id) ? approve([id]) : await save(new Map([[id, text]]));
      toast('Approved', undoOne(undo));
    } catch (e) { done--; throw e; }
  }),
  reject: () => decide(async id => {
    done++;
    sendAway(-90);
    try { toast('Rejected. The text is missing again.', undoOne(await save(new Map([[id, null]])))); }
    catch (e) { done--; throw e; }
  }),
  skip: () => decide(async id => {
    if (state.review.size === 1) return toast('This is the last one');
    sendAway(0, 40);
    reviewLater(id);
    draw();
  }),
  edit: () => { const f = $('review-text'); f.focus(); f.setSelectionRange(f.value.length, f.value.length); },
  'approve-all': async () => {
    const ids = [...state.review.keys()];
    if (!await confirmDialog(`Approve ${plural(ids.length, 'text')}?`, 'They will no longer be marked for review. The files do not change.', 'Approve all')) return;
    done += ids.length;
    toast(`${plural(ids.length, 'text')} approved`, { action: { label: 'Undo', run: approve(ids) } });
  },
  'back-to-texts': () => go('texts'),
});

/** @returns {boolean} true when the key was used here */
export function reviewKey(e) {
  const typing = e.target.matches('textarea, input, select');
  if (typing && e.target.id === 'review-text') {
    if (e.key === 'Escape') { e.target.blur(); return true; }
    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { document.querySelector('[data-act=approve]').click(); return true; }
  }
  if (typing || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false;
  const name = { a: 'approve', e: 'edit', r: 'reject', s: 'skip' }[e.key.toLowerCase()];
  if (!name) return false;
  document.querySelector(`#card [data-act=${name}]`)?.click();
  return true;
}
define('review', { title: 'Review', needsFile: true, render, leave });

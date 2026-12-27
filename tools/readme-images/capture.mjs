// Regenerates every README image from the real web UI running on the fictional docs/demo project,
// so no customer project name or path ever ends up in a public screenshot.
//
//   1. dotnet run --project src/ResxLint -- --serve --port 7990 --no-open
//   2. cd tools/readme-images && npm install && npm run capture
//
// Needs Google Chrome and ffmpeg on the PATH (ffmpeg only builds the GIF).
// Options (environment): RESX_LINT_URL, DEMO_WORK_DIR (this path is visible in the screenshots).
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '../..');
const out = join(root, 'docs/images');
const url = process.env.RESX_LINT_URL ?? 'http://localhost:7990';
const workDir = join(process.env.DEMO_WORK_DIR ?? 'C:/tmp', 'TrailNotes');

// Shot at 1280 CSS px and 2x density, then stored 1600 px wide: readable at README size, still small.
const viewport = { width: 1280, height: 760 };
const storedWidth = 1600;
const gifWidth = 960;

mkdirSync(out, { recursive: true });
const resetDemo = () => cpSync(join(root, 'docs/demo/TrailNotes'), workDir, { recursive: true, force: true });
resetDemo();

const browser = await chromium.launch({ channel: 'chrome' });

// Answers of the AI in the pictures, so that taking them needs no key and always gives the same result.
// They go only to the page: the check of placeholders on the server is not involved.
const texts = [...readFileSync(join(root, 'docs/demo/TrailNotes/Resources/AppResources.resx'), 'utf8')
  .matchAll(/<data name="\w+"[^>]*>\s*<value>([^<]*)/g)].map(m => m[1].replace('&amp;', '&'));
const italian = ['TrailNotes', 'Bentornato, {0}!', 'La tua prossima escursione', 'Nessuna escursione in programma', 'Distanza: {0:N1} km',
  'Dislivello', 'Difficoltà', 'Facile', 'Media', 'Difficile', 'Inizia escursione', 'Termina escursione', 'Aggiungi nota', 'Allega una foto',
  'Nota salvata alle {0:t}', 'Eliminare questa nota?', 'Meteo sul sentiero', 'Pioggia prevista dopo le {0:t}', 'Scarica mappa offline',
  'Mappa pronta per l’uso offline', 'Lingua', 'Unità', 'Termini e privacy', 'Annulla', 'Salva'];
const answers = {
  it: Object.fromEntries(texts.map((text, i) => [text, italian[i]])),
  de: { 'Hard': 'Schwer', 'Finish hike': 'Wanderung beenden', 'Attach a photo': 'Foto anhängen', 'Note saved at {0:t}': 'Notiz um {0:t} gespeichert',
    'Rain expected after {0:t}': 'Regen ab {0:t} erwartet', 'Map ready to use offline': 'Karte offline verfügbar' },
  es: { 'Finish hike': 'Terminar ruta', 'Attach a photo': 'Adjuntar una foto', 'Rain expected after {0:t}': 'Lluvia prevista después de las {0:t}' },
};

/** Opens the UI with the demo project already added. */
async function openApp(theme, { scale = 2, motion = 'reduce' } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: motion });
  await context.addInitScript(([t, path]) => {
    const values = { theme: t, sfx: 'off', 'default-lang': 'en-US', projects: JSON.stringify([{ name: 'TrailNotes', path }]) };
    for (const [name, value] of Object.entries(values)) localStorage.setItem(`resx-lint-${name}`, value);
    sessionStorage.setItem('resx-lint-ai-key', 'demo');
  }, [theme, workDir]);
  await context.route('**/api/translate/ai', async route => {
    const { texts: asked, targetLang } = route.request().postDataJSON();
    await new Promise(done => setTimeout(done, 700));
    await route.fulfill({ json: { success: true, translations: asked.map(text => answers[targetLang.slice(0, 2)][text] ?? null) } });
  });
  const page = await context.newPage();
  await page.goto(url);
  await page.locator('.file .meter').first().waitFor();
  return page;
}

/** Messages would cover part of the screen, so they are hidden in the pictures (not in the GIF). */
async function shoot(page, name) {
  await page.addStyleTag({ content: '#toast { display: none !important }' });
  await page.waitForTimeout(500);
  const png = join(mkdtempSync(join(tmpdir(), 'resx-lint-')), 'shot.png');
  await page.screenshot({ path: png });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', `scale=${storedWidth}:-2:flags=lanczos`,
    '-q:v', '3', join(out, `${name}.jpg`)]);
  console.log(`${name}.jpg`);
}

const openTexts = async page => {
  await page.locator('.file .btn.main').click();
  await page.locator('#detail textarea').first().waitFor();
};
const openTab = (page, name) => page.locator('.tabs a', { hasText: name }).click();
const translateAll = async page => {
  await page.locator('#translate button').click();
  await page.locator('dialog [value=yes]').click();
  await page.locator('#toast', { hasText: 'translated' }).waitFor({ state: 'attached' });
};

let bannerShot;
for (const theme of ['dark', 'light']) {
  resetDemo();
  const page = await openApp(theme);
  await shoot(page, `projects-${theme}`);

  await openTexts(page);
  await shoot(page, `texts-${theme}`);
  if (theme === 'dark') bannerShot = await page.screenshot();

  await openTab(page, 'Check');
  await page.getByText('TRANS001').first().waitFor();
  await shoot(page, `check-${theme}`);

  await openTab(page, 'Texts');
  await translateAll(page);
  await openTab(page, 'Review');
  await page.locator('#review-text').waitFor();
  await shoot(page, `review-${theme}`);

  await openTab(page, 'Texts');
  await page.locator('[data-act=add-language]').click();
  await page.fill('#find-language', 'ital');
  await page.locator('[data-act=pick-language]').first().click();
  await page.locator('#continue').click();
  await page.locator('#wizard-next').click();
  await page.locator('.pairs').waitFor();
  await shoot(page, `language-${theme}`);
  await page.context().close();
}

// GIF: translate everything that is missing, then review it with the keyboard. Animations are on, and the texts are
// really saved in the copy in workDir. Pictures are taken one after the other while the steps run; each one stays
// on the GIF for the time that really passed.
resetDemo();
{
  const page = await openApp('dark', { scale: 1, motion: 'no-preference' });
  const frames = mkdtempSync(join(tmpdir(), 'resx-lint-gif-'));
  const shots = [];
  let recording = true;
  const recorder = (async () => {
    while (recording) {
      const file = join(frames, `${String(shots.length).padStart(4, '0')}.jpg`).replaceAll('\\', '/');
      shots.push({ file, at: Date.now() });
      await page.screenshot({ path: file, type: 'jpeg', quality: 95 });
    }
  })();
  const pause = ms => page.waitForTimeout(ms);
  await pause(1000);
  await openTexts(page);
  await pause(1200);
  await translateAll(page);
  await pause(1800);
  await openTab(page, 'Review');
  await pause(1500);
  for (let i = 0; i < 9; i++) {
    await page.keyboard.press('a');
    await pause(i < 3 ? 1000 : 450);
  }
  await pause(2200);
  recording = false;
  await recorder;
  const listFile = join(frames, 'frames.txt');
  const last = shots.at(-1);
  const list = shots.slice(0, -1).map((shot, i) => `file '${shot.file}'\nduration ${(shots[i + 1].at - shot.at) / 1000}`);
  writeFileSync(listFile, `${list.join('\n')}\nfile '${last.file}'\nduration 1\nfile '${last.file}'\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-filter_complex',
    `fps=12,scale=${gifWidth}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
    join(out, 'translate-and-review.gif')]);
  console.log(`translate-and-review.gif (${shots.length} pictures)`);
  await page.context().close();
}

// Banner and GitHub social preview come from the same HTML, which shows the screenshot taken above.
for (const [file, width, height] of [['banner.png', 1600, 800], ['docs/images/social-preview.png', 1280, 640]]) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 800 }, deviceScaleFactor: width / 1600 });
  const dataUri = bytes => `data:image/png;base64,${bytes.toString('base64')}`;
  const html = readFileSync(join(import.meta.dirname, 'banner.html'), 'utf8')
    .replace('{{icon}}', dataUri(readFileSync(join(root, 'icon.png'))))
    .replace('{{shot}}', dataUri(bannerShot));
  await page.setContent(html, { waitUntil: 'networkidle' });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(root, file) });
  console.log(`${file} (${width}x${height})`);
  await page.close();
}

await browser.close();

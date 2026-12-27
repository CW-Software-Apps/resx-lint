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

/** Opens the UI with the demo project already added. */
async function openApp(theme, scale = 2) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, reducedMotion: 'reduce' });
  await context.addInitScript(t => {
    localStorage.setItem('resx-lint-theme', t);
    localStorage.setItem('resx-lint-sfx', 'off');
    localStorage.setItem('resx-lint-default-lang', 'en-US');
  }, theme);
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(async dir => {
    openAddProjectPopup();
    document.getElementById('addProjectPath').value = dir;
    await addProject();
  }, workDir);
  return page;
}

/** Toasts would cover part of the screen, so they are hidden before each picture. */
async function shoot(page, name, target = page) {
  await page.addStyleTag({ content: '[class*="toast"] { visibility: hidden !important }' });
  await page.waitForTimeout(500);
  const png = join(mkdtempSync(join(tmpdir(), 'resx-lint-')), 'shot.png');
  await target.screenshot({ path: png });
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', png, '-vf', `scale=${storedWidth}:-2:flags=lanczos`,
    '-q:v', '3', join(out, `${name}.jpg`)]);
  console.log(`${name}.jpg`);
}

const openMatrix = async page => {
  await page.evaluate(async dir => {
    discoveredProjects = await api(`/api/project/resx-files?dir=${encodeURIComponent(dir)}`);
    currentActiveProjectDir = dir;
    updateHeaderProjectSelector();
    updateSelectOptions(discoveredProjects);
    quickEdit(encodeURIComponent(discoveredProjects[0].resxFile));
  }, workDir);
  await page.waitForSelector('#editorTbody textarea');
};

let bannerShot;
for (const theme of ['dark', 'light']) {
  const page = await openApp(theme);
  await shoot(page, `projects-${theme}`);

  await page.evaluate(dir => quickLint(encodeURIComponent(dir)), workDir);
  await page.getByText('TRANS001').first().waitFor();
  await shoot(page, `audit-${theme}`);

  await openMatrix(page);
  await page.evaluate(() => setFilterMode('missing'));
  await shoot(page, `matrix-${theme}`);
  if (theme === 'dark') {
    // Only the table, for the banner: the shortcut hint floats over it and is hidden here.
    await page.addStyleTag({ content: '[class*="shortcut"], [class*="kbd"] { visibility: hidden !important }' });
    bannerShot = await page.locator('#editorGrid').screenshot();
  }

  await page.evaluate(() => openAiConfig());
  await shoot(page, `ai-${theme}`);
  await page.context().close();
}

// GIF: show only what is missing, type a translation, save. The real save runs against the copy in workDir.
resetDemo();
{
  const page = await openApp('dark', 1);
  await openMatrix(page);
  const frames = mkdtempSync(join(tmpdir(), 'resx-lint-gif-'));
  const list = [];
  const frame = async seconds => {
    const file = join(frames, `${String(list.length).padStart(3, '0')}.png`);
    await page.screenshot({ path: file });
    list.push(`file '${file.replaceAll('\\', '/')}'\nduration ${seconds}`);
  };
  await frame(1.2);
  await page.evaluate(() => setFilterMode('missing'));
  await page.waitForTimeout(200);
  await frame(1.2);
  for (const [key, text] of [['TrailFinish', 'Terminar ruta'], ['NotePhoto', 'Adjuntar una foto']]) {
    const cell = page.locator(`textarea[data-key="${key}"][data-lang="es-ES"]`);
    await cell.evaluate(el => el.focus({ preventScroll: true }));
    for (const char of text) {
      await page.keyboard.type(char);
      await frame(0.07);
    }
    await frame(0.7);
  }
  await page.evaluate(() => saveEditor());
  await page.waitForTimeout(700);
  await frame(2.5);
  const listFile = join(frames, 'frames.txt');
  // The concat format ignores the last duration unless the last file is repeated.
  writeFileSync(listFile, `${list.join('\n')}\n${list.at(-1).split('\n')[0]}\n`);
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', listFile, '-filter_complex',
    `fps=14,scale=${gifWidth}:-2:flags=lanczos,split[a][b];[a]palettegen=max_colors=96[p];[b][p]paletteuse=dither=none:diff_mode=rectangle`,
    join(out, 'fill-missing.gif')]);
  console.log('fill-missing.gif');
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

// Records the README animations into ../docs/media/<scene>.gif: Playwright drives Chrome
// through the scenes (scenes.mjs) with a visible pointer, and ffmpeg turns each video into
// an optimised GIF (same settings as the Radish and labber-pve demos). Needs Chrome + ffmpeg.
//   npm install && npm run record            every scene
//   npm run record -- board claude-sync      just these
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { SCENES } from './scenes.mjs';
import { startWorld } from './world.mjs';

const OUT = path.join(import.meta.dirname, '..', 'docs', 'media');
const TMP = path.join(import.meta.dirname, 'out');
const SIZE = { width: 1600, height: 900 };

// A pointer the viewer can follow, drawn into the page.
const POINTER = () => document.addEventListener('DOMContentLoaded', () => {
  const dot = Object.assign(document.createElement('div'), { id: 'demo-pointer' });
  Object.assign(dot.style, { position: 'fixed', width: '18px', height: '18px', borderRadius: '50%', background: 'rgba(15,23,42,.55)', border: '2px solid #fff', pointerEvents: 'none', zIndex: 2147483647, transform: 'translate(-50%,-50%)', left: '-40px' });
  document.body.append(dot);
  document.addEventListener('mousemove', (e) => { dot.style.left = `${e.clientX}px`; dot.style.top = `${e.clientY}px`; }, true);
});

function toGif(video, name, seconds) {
  const filter = 'fps=10,scale=1200:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=96:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=5:diff_mode=rectangle';
  const gif = path.join(OUT, `${name}.gif`);
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-ss', '0.6', '-t', String(Math.max(seconds - 0.4, 1)), '-i', video, '-vf', filter, gif]);
  console.log(`${name}: ${gif} (${(fs.statSync(gif).size / 1e6).toFixed(1)} MB)`);
}

const wanted = process.argv.slice(2);
const browser = await chromium.launch({ channel: 'chrome' });
fs.mkdirSync(OUT, { recursive: true });
try {
  for (const [name, scene] of Object.entries(SCENES)) {
    if (wanted.length && !wanted.includes(name)) continue;
    const world = await startWorld(); // a fresh world per scene, so scenes do not affect each other
    fs.rmSync(TMP, { recursive: true, force: true });
    const context = await browser.newContext({ baseURL: world.base, viewport: SIZE, recordVideo: { dir: TMP, size: SIZE } });
    if (name !== 'sign-in') await context.addCookies([world.cookieFor('priya')]);
    await context.addInitScript(POINTER);
    const page = await context.newPage();
    const started = Date.now();
    try {
      await scene(page, world);
    } finally {
      const seconds = (Date.now() - started) / 1000;
      const video = await page.video().path();
      await context.close();
      await world.stop();
      toGif(video, name, seconds);
    }
  }
} finally {
  await browser.close();
  fs.rmSync(TMP, { recursive: true, force: true });
}

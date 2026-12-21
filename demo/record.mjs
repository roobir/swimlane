// Records the README animations into ../docs/media/<scene>.gif: Playwright drives Chrome
// against the demo world (world.mjs) with a visible pointer, and ffmpeg turns each video into
// an optimised GIF (same settings as the Radish and labber-pve demos). Needs Chrome + ffmpeg.
//   npm install && npm run record            every scene
//   npm run record -- board claude-sync      just these
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { chromium } from 'playwright';
import { startWorld } from './world.mjs';

const OUT = path.join(import.meta.dirname, '..', 'docs', 'media');
const TMP = path.join(import.meta.dirname, 'out');
const SIZE = { width: 1600, height: 900 };
const pause = (page, ms) => page.waitForTimeout(ms);

// Moves the real mouse (and so the drawn pointer) to the centre of an element, slowly.
async function glide(page, locator, steps = 18) {
  const box = await locator.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps });
  return box;
}

async function drag(page, from, to) {
  await glide(page, from);
  await page.mouse.down();
  const target = await to.boundingBox();
  await page.mouse.move(target.x + target.width / 2, target.y + 60, { steps: 30 });
  await pause(page, 300);
  await page.mouse.up();
}

const SCENES = {
  // Sign-in screen: SSO first, then the break-glass administrator form.
  async 'sign-in'(page) {
    await page.goto('/'); await pause(page, 1500);
    await glide(page, page.getByText('Sign in with single sign-on')); await pause(page, 1200);
    await glide(page, page.getByText(/Administrator sign-in/)); await page.getByText(/Administrator sign-in/).click(); await pause(page, 700);
    await page.getByLabel('Password').pressSequentially('Demo-Admin-Pass-1', { delay: 45 }); await pause(page, 300);
    await glide(page, page.getByRole('button', { name: 'Sign in', exact: true })); await page.getByRole('button', { name: 'Sign in', exact: true }).click();
    await pause(page, 2500);
  },
  // The board by stage, then by engineer.
  async board(page) {
    await page.goto('/'); await pause(page, 2500);
    await glide(page, page.getByText('Stable egress IPs for the payments namespace')); await pause(page, 1200);
    await glide(page, page.getByText('WAF policy for the onboarding portal')); await pause(page, 1200);
    await glide(page, page.getByRole('radio', { name: 'By engineer' })); await page.getByRole('radio', { name: 'By engineer' }).click(); await pause(page, 2800);
    await page.getByRole('radio', { name: 'By stage' }).click(); await pause(page, 1500);
  },
  // Drag your own card to another column, then add a new card.
  async 'drag-and-drop'(page) {
    await page.goto('/'); await pause(page, 1500);
    await drag(page, page.getByText('ADR: event schema versioning'), page.getByRole('heading', { name: 'Exploring' })); await pause(page, 1500);
    await glide(page, page.getByLabel('Add a card to Testing')); await page.getByLabel('Add a card to Testing').click(); await pause(page, 600);
    await page.getByLabel(/^Title/).pressSequentially('Load test the new checkout flow', { delay: 40 });
    await page.getByLabel(/^Summary/).pressSequentially('Target 300 orders per second', { delay: 30 }); await pause(page, 400);
    await glide(page, page.getByRole('button', { name: 'Add card' })); await page.getByRole('button', { name: 'Add card' }).click(); await pause(page, 2200);
  },
  // Claude keeps cards up to date over MCP: they appear and move live.
  async 'claude-sync'(page, world) {
    await page.goto('/'); await pause(page, 1500);
    await world.mcp('priya', 'board_sync_focus', { workstream_key: 'docs:onboarding', stage: 'exploring', title: 'Onboarding guide for new engineers', summary: 'Outline the first-week setup' }); await pause(page, 2200);
    await world.mcp('priya', 'board_sync_focus', { workstream_key: 'docs:onboarding', stage: 'building', title: 'Onboarding guide for new engineers', summary: 'Writing the setup and first-task sections' }); await pause(page, 2200);
    await world.mcp('marcus', 'board_sync_focus', { workstream_key: 'waf-policy', stage: 'testing', title: 'WAF policy for the onboarding portal', summary: 'Approved; validating in staging' }); await pause(page, 2200);
    await world.mcp('priya', 'board_close_focus', { workstream_key: 'payments-api:retry', outcome: 'Merged and deployed' }); await pause(page, 2600);
  },
  async privacy(page) {
    await page.goto('/'); await pause(page, 1000);
    const button = page.getByRole('button', { name: /How this protects your privacy/ });
    await glide(page, button); await button.click(); await pause(page, 2600);
    await page.mouse.move(640, 420); await page.mouse.wheel(0, 380); await pause(page, 2000);
    await page.mouse.wheel(0, 500); await pause(page, 2200);
  },
  async tokens(page) {
    await page.goto('/'); await pause(page, 1000);
    await glide(page, page.getByRole('button', { name: 'Tokens' })); await page.getByRole('button', { name: 'Tokens' }).click(); await pause(page, 1200);
    const label = page.getByLabel('Label'); await label.fill(''); await label.pressSequentially('laptop', { delay: 60 });
    await glide(page, page.getByRole('button', { name: 'Create token' })); await page.getByRole('button', { name: 'Create token' }).click(); await pause(page, 2500);
    for (const tab of ['Windows · PowerShell', 'VS Code', 'macOS / Linux']) {
      const button = page.getByRole('tab', { name: tab });
      await glide(page, button, 12); await button.click(); await pause(page, 1800);
    }
    const copy = page.getByRole('button', { name: 'Copy' }).nth(1);
    await glide(page, copy, 12); await copy.click(); await pause(page, 1500);
  },
  // Per-person theme: system -> light -> dark, then the board and a card editor in dark mode.
  async 'dark-mode'(page) {
    await page.goto('/'); await pause(page, 1200);
    const theme = page.getByRole('button', { name: /^Theme:/ });
    await glide(page, theme); await theme.click(); await pause(page, 900);
    await theme.click(); await pause(page, 1800);
    await glide(page, page.getByText('Stable egress IPs for the payments namespace')); await pause(page, 1000);
    await glide(page, page.getByText('ADR: event schema versioning')); await page.getByText('ADR: event schema versioning').click(); await pause(page, 2000);
    await page.keyboard.press('Escape'); await pause(page, 600);
    await glide(page, page.getByRole('radio', { name: 'By engineer' })); await page.getByRole('radio', { name: 'By engineer' }).click(); await pause(page, 2200);
  },
  // Pause MCP sync: Claude's calls still succeed, nothing is stored.
  async pause(page, world) {
    await page.goto('/'); await pause(page, 1000);
    const button = page.getByRole('button', { name: /Pause MCP sync/ });
    await glide(page, button); await button.click(); await pause(page, 1500);
    await world.mcp('priya', 'board_sync_focus', { workstream_key: 'private-spike', stage: 'exploring', title: 'This will not appear' }); await pause(page, 1500);
    const resume = page.getByRole('button', { name: /resume/ });
    await glide(page, resume); await resume.click(); await pause(page, 1500);
  },
};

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

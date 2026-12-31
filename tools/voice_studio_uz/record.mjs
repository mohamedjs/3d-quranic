#!/usr/bin/env node
import { chromium } from 'playwright-core';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CDP_URL = 'http://127.0.0.1:9222';
const STUDIO_URL = 'https://aistudio.google.com/generate-speech';
const TARGET_MODEL_NAME = 'Gemini 3.8 Flash TTS';
const TARGET_MODEL_ID = 'gemini-3.8-flash-tts';

const BATCHES_PATH = path.join(__dirname, 'batches.json');
const TAKES_DIR = path.join(__dirname, 'takes');
const LOG_PATH = path.join(__dirname, 'record.log');

const BETWEEN_TAKES_MS = 5000;
const MAX_RETRIES = 2; // up to 2 more attempts on page error (3 total)
const GENERATE_TIMEOUT_MS = 240_000;

class QuotaError extends Error {
  constructor(message) {
    super(message);
    this.name = 'QuotaError';
  }
}

class BlockerError extends Error {
  constructor(message) {
    super(message);
    this.name = 'BlockerError';
  }
}

class PageError extends Error {
  constructor(message) {
    super(message);
    this.name = 'PageError';
  }
}

class AccountError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AccountError';
  }
}

function logLine(line) {
  const ts = new Date().toISOString();
  fs.appendFileSync(LOG_PATH, `[${ts}] ${line}\n`, 'utf8');
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function parseArgs(argv) {
  const args = argv.slice(2);
  let runAll = false;
  let attachEmail = null;
  const ids = [];

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--all') {
      runAll = true;
    } else if (arg === '--attach') {
      const next = args[i + 1];
      if (!next || next.startsWith('-')) {
        console.error('Option --attach requires an email address.');
        process.exit(2);
      }
      attachEmail = next.trim();
      i++;
    } else if (arg.startsWith('--attach=')) {
      const val = arg.slice('--attach='.length).trim();
      if (!val) {
        console.error('Option --attach requires an email address.');
        process.exit(2);
      }
      attachEmail = val;
    } else if (arg === '--help' || arg === '-h') {
      console.log(
        'Usage:\n  node record.mjs [--attach <email>] <id> [<id> ...]\n  node record.mjs [--attach <email>] --all'
      );
      process.exit(0);
    } else if (arg.startsWith('-')) {
      console.error(`Unknown option: ${arg}`);
      process.exit(2);
    } else {
      ids.push(arg);
    }
  }

  if (runAll && ids.length > 0) {
    console.error('Use either --all or explicit take IDs, not both.');
    process.exit(2);
  }
  if (!runAll && ids.length === 0) {
    console.error(
      'Usage:\n  node record.mjs [--attach <email>] <id> [<id> ...]\n  node record.mjs [--attach <email>] --all'
    );
    process.exit(2);
  }
  return { runAll, ids, attachEmail };
}

function findExistingTakeFiles(id) {
  if (!fs.existsSync(TAKES_DIR)) return [];
  const prefix = `${id}.`;
  return fs
    .readdirSync(TAKES_DIR)
    .filter(
      (name) =>
        name.startsWith(prefix) &&
        !name.endsWith('.tmp') &&
        !name.endsWith('.part') &&
        !name.endsWith('.crdownload')
    )
    .map((name) => path.join(TAKES_DIR, name));
}

function sniffAudioExtension(filePath, suggestedFilename = '') {
  const fd = fs.openSync(filePath, 'r');
  const buf = Buffer.alloc(16);
  const bytesRead = fs.readSync(fd, buf, 0, 16, 0);
  fs.closeSync(fd);

  if (bytesRead >= 12) {
    const ascii4 = buf.subarray(0, 4).toString('ascii');
    const ascii8_12 = buf.subarray(8, 12).toString('ascii');
    if (ascii4 === 'RIFF' && ascii8_12 === 'WAVE') return '.wav';
    if (ascii4 === 'OggS') return '.ogg';
    if (ascii4 === 'fLaC') return '.flac';
    if (buf.subarray(4, 8).toString('ascii') === 'ftyp') return '.m4a';
    if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) return '.webm';
    if (
      buf.subarray(0, 3).toString('ascii') === 'ID3' ||
      (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0)
    ) {
      return '.mp3';
    }
  }

  const ext = path.extname(suggestedFilename || '').toLowerCase();
  if (ext && /^\.[a-z0-9]{2,5}$/.test(ext)) return ext;
  return '.bin';
}

function probeDurationSeconds(filePath) {
  try {
    const out = execFileSync(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { encoding: 'utf8', timeout: 15_000 }
    ).trim();
    const val = Number.parseFloat(out);
    return Number.isFinite(val) && val > 0 ? val : null;
  } catch {
    return null;
  }
}

async function detectPageState(page) {
  const url = page.url();

  if (
    /accounts\.google\.com|\/ServiceLogin|\/signin|\/challenge\//i.test(url)
  ) {
    return { kind: 'blocker', message: `Redirected to Google sign-in/verification: ${url}` };
  }
  if (/billing|console\.cloud\.google\.com/i.test(url)) {
    return { kind: 'blocker', message: `Redirected to billing/cloud page: ${url}` };
  }

  return await page.evaluate(() => {
    const isVisible = (el) => {
      if (!el) return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    };

    const getVisibleText = (selector) => {
      const els = [...document.querySelectorAll(selector)].filter(isVisible);
      return els
        .map((el) => (el.innerText || el.textContent || '').trim())
        .filter(Boolean);
    };

    const fullText = (document.body?.innerText || '').slice(0, 12000);

    // 1. Auth / CAPTCHA / Terms / Billing / API key creation blockers
    const dialogTexts = getVisibleText(
      'mat-dialog-container, [role="dialog"], [role="alertdialog"]'
    ).join('\n');

    const blockerPatterns = [
      { re: /verify it.?s you|2-step verification|enter your password|sign in to continue/i, label: 'Sign-in / 2FA prompt' },
      { re: /captcha|i.?m not a robot|unusual traffic/i, label: 'CAPTCHA challenge' },
      { re: /terms of service|accept terms|agree to the terms|privacy policy.*consent/i, label: 'Terms of service acceptance prompt' },
      { re: /set up billing|enable billing|upgrade to paid|add a billing account/i, label: 'Billing prompt' },
      { re: /create api key|select a google cloud project/i, label: 'API key / project creation dialog' },
    ];
    for (const { re, label } of blockerPatterns) {
      if (re.test(dialogTexts) || (re.test(fullText) && /captcha|verify it.?s you|enter your password|terms of service/i.test(fullText))) {
        const snippet = (dialogTexts || fullText).replace(/\s+/g, ' ').slice(0, 300);
        return { kind: 'blocker', message: `${label}: ${snippet}` };
      }
    }

    // 2. Collect visible alerts / toasts / snackbars / inline errors
    const alertTexts = [
      ...getVisibleText('[role="alert"]'),
      ...getVisibleText('.mat-mdc-snack-bar-container, .mdc-snackbar__label, simple-snack-bar'),
      ...getVisibleText('ms-toast, .error-message, .error-banner, .warning-banner, .quota-banner'),
    ];
    const combinedAlerts = [...new Set(alertTexts)].join(' | ');

    // Also check main workspace area for quota/error notices (excluding sidebar)
    const mainEl = document.querySelector(
      'main, [role="main"], ms-speech-playground, .playground-container'
    );
    const mainText = (mainEl?.innerText || fullText)
      .replace(/Unlock Gemini[^\n]*\n?Access to higher quota[^\n]*/gi, '')
      .slice(0, 8000);

    const quotaRe =
      /quota|rate\s*limit|too many requests|resource_exhausted|\b429\b|reached your.*limit|exceeded.*limit|daily limit|usage limit|limit reached|try again later/i;

    if (combinedAlerts && quotaRe.test(combinedAlerts)) {
      return { kind: 'quota', message: combinedAlerts.slice(0, 400) };
    }
    const quotaMatch = mainText.match(
      /[^\n]*(?:quota|rate\s*limit|too many requests|resource_exhausted|reached your[^\n]*limit|exceeded[^\n]*limit|daily limit|usage limit|limit reached)[^\n]*/i
    );
    if (quotaMatch) {
      return { kind: 'quota', message: quotaMatch[0].trim().slice(0, 400) };
    }

    const errorRe =
      /internal error|failed to generate|generation failed|something went wrong|unable to generate|content.*blocked|safety|network error|permission denied|invalid argument|error occurred|could not generate/i;

    if (combinedAlerts && errorRe.test(combinedAlerts)) {
      return { kind: 'error', message: combinedAlerts.slice(0, 400) };
    }
    if (dialogTexts && errorRe.test(dialogTexts)) {
      return { kind: 'error', message: dialogTexts.replace(/\s+/g, ' ').slice(0, 400) };
    }

    // Check audio footer & run button state
    const downloadBtn = document.querySelector(
      'ms-audio-footer button.download-button, ms-audio-footer button[aria-label="Download"]'
    );
    const downloadReady =
      isVisible(downloadBtn) &&
      !downloadBtn.disabled &&
      downloadBtn.getAttribute('aria-disabled') !== 'true';

    const runBtn = document.querySelector('ms-run-button button');
    const runText = (runBtn?.innerText || '').trim().replace(/\s+/g, ' ');
    const runDisabled =
      Boolean(runBtn?.disabled) || runBtn?.getAttribute('aria-disabled') === 'true';
    const isGenerating =
      /\bstop\b|cancel|generating|running/i.test(runText) ||
      Boolean(document.querySelector('ms-run-button mat-progress-spinner, ms-audio-footer mat-progress-spinner, ms-audio-footer mat-progress-bar'));

    const audio = document.querySelector('ms-audio-footer audio, audio');
    const audioInfo = audio
      ? {
          hasSrc: Boolean(audio.src),
          duration: Number.isFinite(audio.duration) ? audio.duration : null,
          readyState: audio.readyState,
        }
      : null;

    return {
      kind: 'ok',
      downloadReady,
      runText,
      runDisabled,
      isGenerating,
      audioInfo,
      alerts: combinedAlerts || null,
    };
  });
}

async function ensureModelSelected(page) {
  const card = page.locator('button.model-selector-card').first();
  await card.waitFor({ state: 'visible', timeout: 25_000 });
  const cardText = (await card.innerText()).replace(/\s+/g, ' ').trim();
  if (
    cardText.toLowerCase().includes(TARGET_MODEL_NAME.toLowerCase()) ||
    cardText.toLowerCase().includes(TARGET_MODEL_ID)
  ) {
    return cardText;
  }

  // Open model selection modal and pick Gemini 3.8 Flash TTS
  await card.click();
  await page.waitForSelector('mat-dialog-container', { state: 'visible', timeout: 10_000 });
  const search = page.locator('mat-dialog-container input').first();
  if (await search.isVisible().catch(() => false)) {
    await search.fill(TARGET_MODEL_NAME);
    await sleep(600);
  }
  const modelOption = page
    .locator('mat-dialog-container button, mat-dialog-container [role="option"], mat-dialog-container .model-card, mat-dialog-container ms-model-card')
    .filter({ hasText: TARGET_MODEL_ID })
    .first();
  if (await modelOption.isVisible().catch(() => false)) {
    await modelOption.click();
  } else {
    await page.locator('mat-dialog-container').getByText(TARGET_MODEL_NAME, { exact: true }).first().click();
  }
  await page.locator('mat-dialog-container').waitFor({ state: 'detached', timeout: 10_000 }).catch(async () => {
    await page.keyboard.press('Escape');
  });
  await sleep(600);

  const updated = (await card.innerText()).replace(/\s+/g, ' ').trim();
  if (
    !updated.toLowerCase().includes(TARGET_MODEL_NAME.toLowerCase()) &&
    !updated.toLowerCase().includes(TARGET_MODEL_ID)
  ) {
    throw new PageError(`Could not select model ${TARGET_MODEL_NAME}; card shows: ${updated}`);
  }
  return updated;
}

async function getAccountLabels(page) {
  try {
    return await page.evaluate(() =>
      [...document.querySelectorAll('[aria-label*="@"]')]
        .map((el) => (el.getAttribute('aria-label') || '').trim())
        .concat([...document.querySelectorAll('button, a, span, div')]   // newer layout: the account chip shows the email as text
          .filter((el) => !el.children.length && /^\S+@\S*$/.test((el.textContent || '').trim()))
          .map((el) => el.textContent.trim()))
        .filter(Boolean)
    );
  } catch {
    return [];
  }
}

async function findAttachedPage(context, email) {
  const needle = email.toLowerCase();
  const pages = context.pages();
  for (const p of pages) {
    const url = p.url();
    if (!url.startsWith('https://aistudio.google.com/')) continue;
    const labels = await getAccountLabels(p);
    const matched = labels.find((lbl) => lbl.toLowerCase().includes(needle));
    if (matched) {
      return { page: p, label: matched };
    }
  }
  return null;
}

async function verifyAttachedAccount(page, email, timeoutMs = 15_000) {
  const needle = email.toLowerCase();
  const deadline = Date.now() + timeoutMs;
  let lastLabels = [];
  let mismatchSince = null;

  while (Date.now() < deadline) {
    if (page.isClosed()) {
      throw new AccountError(`Attached tab for ${email} was closed`);
    }
    const url = page.url();
    if (!url.startsWith('https://aistudio.google.com/')) {
      throw new AccountError(`Attached tab navigated away from AI Studio: ${url}`);
    }
    const labels = await getAccountLabels(page);
    lastLabels = labels;
    const matched = labels.find((lbl) => lbl.toLowerCase().includes(needle));
    if (matched) {
      return matched;
    }
    if (labels.length > 0) {
      if (!mismatchSince) mismatchSince = Date.now();
      if (Date.now() - mismatchSince >= 1500) {
        break;
      }
    }
    await sleep(300);
  }

  throw new AccountError(
    `Expected account containing "${email}" on ${page.url()}, found labels: ${
      lastLabels.length ? JSON.stringify(lastLabels) : 'none'
    }`
  );
}

async function dismissOverlays(page) {
  for (let i = 0; i < 3; i++) {
    const backdrop = page.locator('.cdk-overlay-backdrop.cdk-overlay-backdrop-showing').first();
    if (!(await backdrop.isVisible().catch(() => false))) return;
    await backdrop.click({ position: { x: 10, y: 10 }, force: true }).catch(() => {});
    await sleep(300);
    if (!(await backdrop.isVisible().catch(() => false))) return;
    await page.keyboard.press('Escape').catch(() => {});
    await sleep(300);
  }
}

async function selectVoice(page, voice) {
  const chip = page.locator('button.voice-chip').first();
  await chip.waitFor({ state: 'visible', timeout: 15_000 });
  const currentChip = (await chip.innerText()).replace(/\s+/g, ' ').trim();
  const voiceWordRe = new RegExp(`(^|[^a-z])${voice}([^a-z]|$)`, 'i');
  if (voiceWordRe.test(currentChip)) {
    return;
  }

  const openVoiceBtn = page.locator('button[aria-label="Open voice settings"]').first();
  if (await openVoiceBtn.isVisible().catch(() => false)) {
    await openVoiceBtn.click();
  } else {
    await chip.click();
  }

  const searchInput = page.locator('input[aria-label="Search voices"]').first();
  await searchInput.waitFor({ state: 'visible', timeout: 10_000 });
  await searchInput.fill(voice);
  await sleep(600);

  let voiceBtn = page.locator(`button.voice-card-content[aria-label="${voice}"]`).first();
  if (!(await voiceBtn.isVisible().catch(() => false))) {
    // Fallback: exact .voice-name match
    voiceBtn = page
      .locator('button.voice-card-content')
      .filter({ has: page.locator('.voice-name', { hasText: new RegExp(`^${voice}$`, 'i') }) })
      .first();
  }
  await voiceBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await voiceBtn.click();
  await sleep(400);

  // Close Speaker settings drawer
  const closeDrawer = page
    .locator('.cdk-overlay-container button[aria-label*="Close"], .cdk-overlay-container button')
    .filter({ hasText: /^close$/ })
    .first();
  if (await closeDrawer.isVisible().catch(() => false)) {
    await closeDrawer.click();
  }
  await searchInput.waitFor({ state: 'detached', timeout: 5_000 }).catch(async () => {
    await dismissOverlays(page);
  });
  await dismissOverlays(page);

  const afterChip = (await chip.innerText()).replace(/\s+/g, ' ').trim();
  if (!afterChip.toLowerCase().includes(voice.toLowerCase())) {
    throw new PageError(`Failed to switch voice to "${voice}" (chip shows "${afterChip}")`);
  }
}

async function setStyle(page, style) {
  const styleBtn = page.locator('button.attribute-chip[aria-label="Style"]').first();
  await styleBtn.waitFor({ state: 'visible', timeout: 10_000 });
  await styleBtn.click();

  const styleTextarea = page.locator('textarea[aria-label="Describe the voice style"]').first();
  await styleTextarea.waitFor({ state: 'visible', timeout: 10_000 });
  await styleTextarea.fill(style);
  const actual = await styleTextarea.inputValue();
  if (actual !== style) {
    throw new PageError(`Style text mismatch (expected ${style.length} chars, got ${actual.length})`);
  }

  // Give Angular a moment to commit the input value before dismissing the overlay
  await styleTextarea.blur().catch(() => {});
  await sleep(300);

  // Close style dropdown via backdrop click so Angular commits and clears overlay
  await dismissOverlays(page);
  await styleTextarea.waitFor({ state: 'detached', timeout: 5_000 }).catch(async () => {
    await page.keyboard.press('Escape');
  });

  if (style.trim().length > 0) {
    let hasStyle = false;
    for (let i = 0; i < 10; i++) {
      const cls = (await styleBtn.getAttribute('class')) || '';
      if (cls.includes('has-style')) {
        hasStyle = true;
        break;
      }
      await sleep(150);
    }
    if (!hasStyle) {
      throw new PageError('Style chip did not retain custom style (missing has-style class)');
    }
  }
}

async function setText(page, text) {
  const textareas = page.locator('textarea[aria-label="Speech block text"]');
  await textareas.first().waitFor({ state: 'visible', timeout: 10_000 });
  const count = await textareas.count();
  if (count !== 1) {
    throw new PageError(`Expected 1 speech block (single speaker), found ${count}`);
  }
  await textareas.first().fill(text);
  const actual = await textareas.first().inputValue();
  if (actual !== text) {
    throw new PageError(`Speech text mismatch (expected ${text.length} chars, got ${actual.length})`);
  }
}

async function recordSingleAttempt(page, take, attachEmail = null, downloadGuard = null) {
  let networkQuotaMsg = null;
  let networkErrorMsg = null;
  let sawStyleInPost = null;

  const onRequest = (req) => {
    if (req.method() !== 'POST') return;
    if (!/GenerateContent|generativelanguage|alkalimakersuite/i.test(req.url())) return;
    const body = req.postData();
    if (body && body.includes(take.text.slice(0, 24))) {
      sawStyleInPost = body.includes(take.style.slice(0, 40));
    }
  };

  const onResponse = async (res) => {
    const status = res.status();
    if (status < 400) return;
    if (!/GenerateContent|generativelanguage|alkalimakersuite|aistudio/i.test(res.url())) return;
    if (status === 429) {
      networkQuotaMsg = `HTTP 429 Too Many Requests from ${new URL(res.url()).hostname}`;
      return;
    }
    try {
      const text = (await res.text()).slice(0, 800);
      if (/RESOURCE_EXHAUSTED|quota|rate.?limit|too many requests/i.test(text)) {
        networkQuotaMsg = `HTTP ${status}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`;
      } else if (status >= 500 || /INVALID_ARGUMENT|FAILED_PRECONDITION|INTERNAL/i.test(text)) {
        networkErrorMsg = `HTTP ${status}: ${text.replace(/\s+/g, ' ').slice(0, 300)}`;
      }
    } catch {
      // ignore unreadable response bodies
    }
  };

  page.on('request', onRequest);
  page.on('response', onResponse);

  const tmpPath = path.join(TAKES_DIR, `.${take.id}.${Date.now()}.tmp`);

  try {
    // Load fresh generate-speech page in the reused tab so no stale audio or blocks persist
    await page.goto(STUDIO_URL, { waitUntil: 'domcontentloaded', timeout: 30_000 });
    await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});

    // Check immediately for login/CAPTCHA/terms/quota blockers
    const initState = await detectPageState(page);
    if (initState.kind === 'blocker') throw new BlockerError(initState.message);
    if (initState.kind === 'quota') throw new QuotaError(initState.message);

    if (attachEmail) {
      await verifyAttachedAccount(page, attachEmail, 15_000);
    }

    // Ensure target model is active
    await ensureModelSelected(page);

    // Click "Create new dialog" if on landing cards
    const createBtn = page.getByText('Create new dialog', { exact: true }).first();
    const blockTa = page.locator('textarea[aria-label="Speech block text"]').first();
    await Promise.race([
      createBtn.waitFor({ state: 'visible', timeout: 20_000 }),
      blockTa.waitFor({ state: 'visible', timeout: 20_000 }),
    ]);

    if (await createBtn.isVisible().catch(() => false)) {
      await createBtn.click();
      await blockTa.waitFor({ state: 'visible', timeout: 15_000 });
    }

    // Configure single-speaker voice, style, and exact text (temperature left at default)
    await selectVoice(page, take.voice);
    await setStyle(page, take.style);
    await setText(page, take.text);
    await dismissOverlays(page);

    // Click Run
    const runBtn = page.locator('ms-run-button button').first();
    await runBtn.waitFor({ state: 'visible', timeout: 10_000 });
    await sleep(300);

    const runDisabled = await runBtn.evaluate(
      (el) => Boolean(el.disabled) || el.getAttribute('aria-disabled') === 'true'
    );
    if (runDisabled) {
      throw new PageError('Run button is disabled after filling text');
    }

    await runBtn.click();

    // Poll until generation finishes and Download button is ready
    const startMs = Date.now();
    let sawRunningOrAudio = false;
    let readySince = null;

    while (Date.now() - startMs < GENERATE_TIMEOUT_MS) {
      await sleep(600);

      if (networkQuotaMsg) throw new QuotaError(networkQuotaMsg);

      const state = await detectPageState(page);
      if (state.kind === 'blocker') throw new BlockerError(state.message);
      if (state.kind === 'quota') throw new QuotaError(state.message);
      if (state.kind === 'error') throw new PageError(state.message);

      if (state.isGenerating) {
        sawRunningOrAudio = true;
        readySince = null;
        continue;
      }

      if (networkErrorMsg && !state.downloadReady) {
        throw new PageError(networkErrorMsg);
      }

      if (state.downloadReady) {
        sawRunningOrAudio = true;
        const durOk =
          state.audioInfo?.hasSrc &&
          state.audioInfo.duration !== null &&
          state.audioInfo.duration > 0;
        if (durOk) {
          if (!readySince) readySince = Date.now();
          if (Date.now() - readySince >= 800) break;
        } else {
          if (!readySince) readySince = Date.now();
          if (Date.now() - readySince >= 2000) break;
        }
      }
    }

    const finalState = await detectPageState(page);
    if (finalState.kind === 'blocker') throw new BlockerError(finalState.message);
    if (finalState.kind === 'quota') throw new QuotaError(finalState.message);
    if (finalState.kind === 'error') throw new PageError(finalState.message);
    if (!finalState.downloadReady) {
      throw new PageError(
        `Timed out waiting for audio generation (${Math.round((Date.now() - startMs) / 1000)}s; sawRunning=${sawRunningOrAudio})`
      );
    }

    // Download via the page's own Download button
    const downloadBtn = page
      .locator('ms-audio-footer button.download-button, ms-audio-footer button[aria-label="Download"]')
      .first();

    const applyDownloadBehavior = async () => {
      if (!downloadGuard?.browserCdp || !downloadGuard.pwDownloadsDir) return;
      await downloadGuard.browserCdp
        .send('Browser.setDownloadBehavior', {
          behavior: 'allowAndName',
          downloadPath: downloadGuard.pwDownloadsDir,
          eventsEnabled: true,
        })
        .catch(() => {});
    };

    const runDownloadOnce = async () => {
      await applyDownloadBehavior();
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 30_000 }),
        downloadBtn.click(),
      ]);
      const failure = await dl.failure();
      if (failure) {
        throw new PageError(`Browser download failed: ${failure}`);
      }
      const dlPath = await dl.path().catch(() => null);
      if (dlPath && downloadGuard) {
        downloadGuard.pwDownloadsDir = path.dirname(dlPath);
      }
      return { dl, dlPath };
    };

    let { dl: download, dlPath } = await runDownloadOnce();
    try {
      if (dlPath && !fs.existsSync(dlPath)) {
        throw Object.assign(new Error(`Missing download artifact at ${dlPath}`), { code: 'ENOENT' });
      }
      await download.saveAs(tmpPath);
    } catch (err) {
      const isMissingArtifact =
        err?.code === 'ENOENT' || /ENOENT/i.test(String(err?.message || ''));
      if (isMissingArtifact && downloadGuard?.browserCdp && downloadGuard.pwDownloadsDir) {
        // Chrome's download behavior may have been reset (e.g. another CDP client disconnected);
        // re-assert Playwright's artifact directory and re-click Download on the already-generated audio.
        logLine(`DOWNLOAD_REASSERT ${take.id} dir=${downloadGuard.pwDownloadsDir}`);
        ({ dl: download, dlPath } = await runDownloadOnce());
        await download.saveAs(tmpPath);
      } else {
        throw err;
      }
    }

    const stat = fs.statSync(tmpPath);
    if (stat.size < 1024) {
      throw new PageError(`Downloaded file too small (${stat.size} bytes)`);
    }

    const suggested = download.suggestedFilename();
    const ext = sniffAudioExtension(tmpPath, suggested);
    const finalPath = path.join(TAKES_DIR, `${take.id}${ext}`);

    // Remove any previous file for this take ID (e.g. if re-recording explicitly)
    for (const oldFile of findExistingTakeFiles(take.id)) {
      if (oldFile !== finalPath) {
        fs.unlinkSync(oldFile);
      }
    }
    fs.renameSync(tmpPath, finalPath);

    const probedSeconds = probeDurationSeconds(finalPath);
    const audioSeconds =
      probedSeconds ??
      (finalState.audioInfo?.duration && finalState.audioInfo.duration > 0
        ? finalState.audioInfo.duration
        : null);

    return {
      filePath: finalPath,
      ext,
      suggested,
      bytes: stat.size,
      audioSeconds,
      elapsedSeconds: (Date.now() - startMs) / 1000,
      sawStyleInPost,
    };
  } finally {
    page.off('request', onRequest);
    page.off('response', onResponse);
    if (fs.existsSync(tmpPath)) {
      try {
        fs.unlinkSync(tmpPath);
      } catch {
        // ignore
      }
    }
  }
}

// The owner wants recording to be silent on this computer: every sound of our tab is muted in the page (the system volume
// and other tabs are untouched). The downloaded WAV is the server's audio, so it stays at full volume.
function muteTab() {
  if (window.__rehlaMuted) return;
  window.__rehlaMuted = true;
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...a) { this.muted = true; return play.apply(this, a); };
  document.addEventListener('play', (e) => { e.target.muted = true; }, true);
  document.querySelectorAll('audio, video').forEach((el) => { el.muted = true; });
  const connect = window.AudioNode?.prototype.connect;
  if (!connect) return;
  const sinks = new WeakMap();
  window.AudioNode.prototype.connect = function (to, ...a) {
    if (to instanceof window.AudioDestinationNode) {
      let g = sinks.get(this.context);
      if (!g) { g = this.context.createGain(); g.gain.value = 0; connect.call(g, to); sinks.set(this.context, g); }
      return connect.call(this, g, ...a);
    }
    return connect.call(this, to, ...a);
  };
}

async function main() {
  const { runAll, ids, attachEmail } = parseArgs(process.argv);

  if (!fs.existsSync(BATCHES_PATH)) {
    console.error(`Missing ${BATCHES_PATH}`);
    process.exit(2);
  }
  fs.mkdirSync(TAKES_DIR, { recursive: true });

  const batches = JSON.parse(fs.readFileSync(BATCHES_PATH, 'utf8'));
  const byId = new Map(batches.map((b) => [b.id, b]));

  let queue;
  if (runAll) {
    queue = batches.filter((b) => findExistingTakeFiles(b.id).length === 0);
  } else {
    queue = [];
    for (const id of ids) {
      const take = byId.get(id);
      if (!take) {
        console.error(`Unknown take id: ${id}`);
        process.exit(2);
      }
      queue.push(take);
    }
  }

  logLine(
    `RUN START mode=${runAll ? '--all' : 'ids'} count=${queue.length} model=${TARGET_MODEL_NAME}${
      attachEmail ? ` account=${attachEmail}` : ''
    }`
  );

  if (queue.length === 0) {
    console.log('Nothing to record (all takes already exist in takes/).');
    logLine('RUN END nothing to record');
    return;
  }

  let browser;
  let page;
  let exitCode = 0;
  let succeeded = 0;
  let failed = 0;

  const cleanupPage = async () => {
    if (attachEmail) {
      // Keep the attached tab open when --attach is used.
      return;
    }
    if (page && !page.isClosed()) {
      await page.close().catch(() => {});
    }
  };

  const onSignal = async (sig) => {
    logLine(
      `SIGNAL ${sig} received, ${attachEmail ? 'keeping attached tab open' : 'closing our tab'} and exiting`
    );
    await cleanupPage();
    process.exit(130);
  };
  process.once('SIGINT', onSignal);
  process.once('SIGTERM', onSignal);

  try {
    browser = await chromium.connectOverCDP(CDP_URL);
    const browserCdp = await browser.newBrowserCDPSession().catch(() => null);
    const downloadGuard = { browserCdp, pwDownloadsDir: null };
    const context = browser.contexts()[0];
    if (!context) {
      throw new Error('No existing browser context found on CDP port 9222');
    }

    if (attachEmail) {
      let match = null;
      for (const c of browser.contexts()) { match = await findAttachedPage(c, attachEmail); if (match) break; }   // other Chrome profiles show up as their own contexts
      if (!match) {
        const msg = `No existing https://aistudio.google.com/ tab found for account "${attachEmail}".`;
        console.error(msg);
        logLine(`ATTACH_NOT_FOUND account=${attachEmail}`);
        exitCode = 2;
        return;
      }
      page = match.page;
      logLine(`ATTACHED account=${attachEmail} label=${JSON.stringify(match.label)} url=${page.url()}`);
    } else {
      page = await context.newPage();
    }
    await page.addInitScript(muteTab);
    await page.evaluate(muteTab).catch(() => {});

    for (let i = 0; i < queue.length; i++) {
      const take = queue[i];
      let done = false;
      let lastErr = null;

      if (attachEmail) {
        try {
          await verifyAttachedAccount(page, attachEmail, 10_000);
        } catch (err) {
          console.error(`Account check failed before ${take.id}: ${err.message}`);
          console.log(`✗ ${take.id} account-mismatch: ${err.message}`);
          logLine(`ACCOUNT_STOP ${take.id} msg=${err.message}`);
          exitCode = 2;
          break;
        }
      }

      for (let attempt = 1; attempt <= MAX_RETRIES + 1; attempt++) {
        try {
          const res = await recordSingleAttempt(page, take, attachEmail, downloadGuard);
          const secStr =
            res.audioSeconds !== null
              ? res.audioSeconds.toFixed(1)
              : res.elapsedSeconds.toFixed(1);
          console.log(`✓ ${take.id} ${secStr}s`);
          logLine(
            `OK ${take.id} file=${path.basename(res.filePath)} bytes=${res.bytes} audio=${secStr}s elapsed=${res.elapsedSeconds.toFixed(1)}s attempt=${attempt} voice=${take.voice} suggested=${res.suggested} styleInPost=${res.sawStyleInPost}`
          );
          succeeded++;
          done = true;
          break;
        } catch (err) {
          lastErr = err;
          if (err instanceof AccountError) {
            console.error(`Account check failed during ${take.id}: ${err.message}`);
            console.log(`✗ ${take.id} account-mismatch: ${err.message}`);
            logLine(`ACCOUNT_STOP ${take.id} msg=${err.message}`);
            exitCode = 2;
            done = false;
            break;
          }
          if (err instanceof QuotaError) {
            console.error(`Quota / rate limit reached: ${err.message}`);
            console.log(`✗ ${take.id} quota/rate-limit: ${err.message}`);
            logLine(`QUOTA_STOP ${take.id} msg=${err.message}`);
            exitCode = 3;
            done = false;
            break;
          }
          if (err instanceof BlockerError) {
            console.error(`Stopped due to browser blocker: ${err.message}`);
            console.log(`✗ ${take.id} blocker: ${err.message}`);
            logLine(`BLOCKER_STOP ${take.id} msg=${err.message}`);
            exitCode = 4;
            done = false;
            break;
          }

          logLine(
            `RETRY ${take.id} attempt=${attempt}/${MAX_RETRIES + 1} err=${err?.message || err}`
          );
          if (attempt <= MAX_RETRIES) {
            await sleep(3000);
          }
        }
      }

      if (exitCode === 2 || exitCode === 3 || exitCode === 4) {
        break;
      }

      if (!done) {
        const reason = (lastErr?.message || 'unknown error').replace(/\s+/g, ' ');
        console.log(`✗ ${take.id} ${reason}`);
        logLine(`FAIL ${take.id} reason=${reason}`);
        failed++;
      }

      if (i < queue.length - 1) {
        await sleep(BETWEEN_TAKES_MS);
      }
    }
  } catch (err) {
    console.error(`Fatal error: ${err?.message || err}`);
    logLine(`FATAL ${err?.message || err}`);
    exitCode = exitCode || 1;
  } finally {
    await cleanupPage();
    // NEVER call browser.close() — keep Mohamed's Chrome and all other tabs untouched.
    if (exitCode === 0 && failed > 0) {
      exitCode = 1;
    }
    logLine(`RUN END succeeded=${succeeded} failed=${failed} exitCode=${exitCode}`);
    process.exit(exitCode);
  }
}

main();

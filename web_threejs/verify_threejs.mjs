#!/usr/bin/env node
/**
 * Automated Headless Chromium (CDP) Verification & Visual Screenshot Suite
 * for Capture the Flag v9 (Three.js + Blender 4.0 WebGL Engine — 4 Maps, Origami River Water,
 * 20% Slower Calibrated Pace, Fixed & Differentiated CPU Difficulty).
 *
 * Uses Node 22 built-in http, child_process, and WebSocket (zero external deps).
 * Follows the SwiftShader fast-step rule: setLoopPaused(true), step(0.033, false)
 * during simulation ticks, and renderNow() only right before canvas readPixels / screenshots.
 */

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, 'dist');
const SCREENSHOT_DIR = path.join(__dirname, 'screenshots');

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wav': 'audio/wav',
  '.mp3': 'audio/mpeg',
  '.ttf': 'font/ttf',
  '.woff2': 'font/woff2',
};

function findChromeBinary() {
  const candidates = [
    '/opt/ms-playwright/chromium-1255/chrome-linux64/chrome',
    '/opt/ms-playwright/chromium-1255/chrome-linux/chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/usr/bin/google-chrome',
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) return p;
  }
  throw new Error(`No headless Chromium binary found in: ${candidates.join(', ')}`);
}

function startStaticServer(rootDir) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const cleanUrl = (req.url || '/').split('?')[0];
      let relPath = decodeURIComponent(cleanUrl);
      if (relPath === '/' || relPath === '') relPath = '/index.html';
      const filePath = path.resolve(rootDir, '.' + relPath);
      if (!filePath.startsWith(rootDir)) {
        res.writeHead(403);
        res.end('Forbidden');
        return;
      }
      fs.stat(filePath, (err, stat) => {
        if (err || !stat.isFile()) {
          res.writeHead(404);
          res.end(`Not Found: ${relPath}`);
          return;
        }
        const ext = path.extname(filePath).toLowerCase();
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
          'Cache-Control': 'no-store',
        });
        fs.createReadStream(filePath).pipe(res);
      });
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, port: addr.port, url: `http://127.0.0.1:${addr.port}/` });
    });
  });
}

class CDPClient {
  constructor(wsUrl) {
    this.wsUrl = wsUrl;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws = new WebSocket(this.wsUrl);
      this.ws.addEventListener('open', () => resolve());
      this.ws.addEventListener('error', (err) => reject(err));
      this.ws.addEventListener('message', (evt) => {
        const msg = JSON.parse(typeof evt.data === 'string' ? evt.data : evt.data.toString());
        if (msg.id && this.pending.has(msg.id)) {
          const { resolve: res, reject: rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(`CDP ${msg.error.code}: ${msg.error.message}`));
          else res(msg.result);
        } else if (msg.method) {
          const handlers = this.listeners.get(msg.method);
          if (handlers) {
            for (const fn of handlers) fn(msg.params || {});
          }
        }
      });
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      const desc = res.exceptionDetails.exception?.description || res.exceptionDetails.text;
      throw new Error(`Page eval error: ${desc}`);
    }
    return res.result?.value;
  }

  async screenshot(outPath) {
    const { data } = await this.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(outPath, Buffer.from(data, 'base64'));
  }

  close() {
    try {
      this.ws?.close();
    } catch {}
  }
}

async function launchChrome(chromePath, width, height) {
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-gl=angle',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--enable-webgl',
    '--ignore-gpu-blocklist',
    '--autoplay-policy=no-user-gesture-required',
    `--window-size=${width},${height}`,
    '--remote-debugging-port=0',
    'about:blank',
  ];

  const proc = spawn(chromePath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  let stderrBuf = '';

  const wsBrowserUrl = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      reject(new Error(`Timed out waiting for Chrome DevTools URL. stderr:\n${stderrBuf}`));
    }, 15000);

    proc.stderr.on('data', (chunk) => {
      stderrBuf += chunk.toString();
      const match = stderrBuf.match(/DevTools listening on (ws:\/\/[^\s]+)/);
      if (match) {
        clearTimeout(timeout);
        resolve(match[1]);
      }
    });
    proc.on('exit', (code) => {
      clearTimeout(timeout);
      reject(new Error(`Chrome exited early with code ${code}. stderr:\n${stderrBuf}`));
    });
  });

  const parsed = new URL(wsBrowserUrl);
  const targetsRes = await fetch(`http://127.0.0.1:${parsed.port}/json/list`);
  const targets = await targetsRes.json();
  const pageTarget = targets.find((t) => t.type === 'page') || targets[0];
  if (!pageTarget?.webSocketDebuggerUrl) {
    throw new Error('Could not find CDP page target');
  }

  const client = new CDPClient(pageTarget.webSocketDebuggerUrl);
  await client.connect();
  return { proc, client };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`ASSERTION FAILED: ${msg}`);
}

function rectsOverlap(a, b, margin = 0) {
  return !(
    a.right - margin <= b.left ||
    b.right - margin <= a.left ||
    a.bottom - margin <= b.top ||
    b.bottom - margin <= a.top
  );
}

function assertZeroHudOverlaps(metrics, keys, label) {
  for (let i = 0; i < keys.length; i++) {
    for (let j = i + 1; j < keys.length; j++) {
      const ka = keys[i];
      const kb = keys[j];
      const a = metrics[ka];
      const b = metrics[kb];
      assert(a && a.width > 0 && a.height > 0, `${label}: HUD element ${ka} missing or collapsed: ${JSON.stringify(a)}`);
      assert(b && b.width > 0 && b.height > 0, `${label}: HUD element ${kb} missing or collapsed: ${JSON.stringify(b)}`);
      assert(!rectsOverlap(a, b, 0), `${label}: HUD overlap between ${ka} (${JSON.stringify(a)}) and ${kb} (${JSON.stringify(b)})`);
    }
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForGameReady(client) {
  let ready = false;
  for (let i = 0; i < 120; i++) {
    ready = await client.eval(`Boolean(window.__CTF_DEBUG && window.__CTF_DEBUG.ready && document.getElementById('loading-overlay')?.hidden)`);
    if (ready) break;
    await sleep(200);
  }
  assert(ready, 'Timed out waiting for Three.js game to finish loading!');
  // CRITICAL SwiftShader rule: pause RAF loop immediately & step deterministically without per-tick renders
  await client.eval(`window.__CTF_DEBUG.setLoopPaused(true);`);
}

async function checkNonBlankCanvas(client, label, skipRender = false) {
  const check = await client.eval(`(() => {
    if (!${Boolean(skipRender)}) window.__CTF_DEBUG.renderNow();
    const c = document.getElementById('game-canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { ok: false, reason: 'No WebGL context' };
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const buf = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, buf);
    const colors = new Set();
    let nonBlack = 0;
    let sumR = 0, sumG = 0, sumB = 0;
    for (let gx = 1; gx <= 9; gx++) {
      for (let gy = 1; gy <= 9; gy++) {
        const x = Math.floor((w * gx) / 10);
        const y = Math.floor((h * gy) / 10);
        const idx = (y * w + x) * 4;
        const r = buf[idx], g = buf[idx + 1], b = buf[idx + 2];
        if (r + g + b > 20) nonBlack++;
        sumR += r; sumG += g; sumB += b;
        colors.add((r >> 3) + ',' + (g >> 3) + ',' + (b >> 3));
      }
    }
    return {
      ok: nonBlack >= 70 && colors.size >= 12,
      w,
      h,
      nonBlack,
      distinctBuckets: colors.size,
      avgRGB: [Math.round(sumR / 81), Math.round(sumG / 81), Math.round(sumB / 81)],
    };
  })()`);
  assert(check.ok, `${label} WebGL canvas appeared blank or flat: ${JSON.stringify(check)}`);
  return check;
}

async function main() {
  if (!fs.existsSync(DIST_DIR)) {
    throw new Error(`Missing build directory: ${DIST_DIR}`);
  }
  fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

  const chromePath = findChromeBinary();
  const { server, url } = await startStaticServer(DIST_DIR);
  console.log(`[verify_threejs] Serving dist at ${url}`);
  console.log(`[verify_threejs] Chrome binary: ${chromePath}`);

  const { proc, client } = await launchChrome(chromePath, 1280, 720);

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    await client.send('Page.enable');
    await client.send('Runtime.enable');
    await client.send('Network.enable');

    client.on('Runtime.consoleAPICalled', (params) => {
      if (params.type === 'error') {
        const text = (params.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });
    client.on('Runtime.exceptionThrown', (params) => {
      const desc = params.exceptionDetails?.exception?.description || params.exceptionDetails?.text || 'Unknown exception';
      pageErrors.push(desc);
    });
    client.on('Network.responseReceived', (params) => {
      if (params.response.status >= 400) {
        failedRequests.push(`${params.response.status} ${params.response.url}`);
      }
    });
    client.on('Network.loadingFailed', (params) => {
      if (!params.canceled) {
        failedRequests.push(`FAILED (${params.errorText}) ${params.requestId}`);
      }
    });

    const t0 = Date.now();
    const logPass = (msg) => console.log(`[+${((Date.now() - t0) / 1000).toFixed(1)}s] PASS: ${msg}`);

    // =========================================================================
    // 1. DESKTOP (1280x720): Boot, v9 Version, 17 GLBs + 13 PBR Textures,
    //    20% Slower Speeds, Auto-Aim/Fire OFF, 4-Map & Difficulty Title UI
    // =========================================================================
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await client.send('Page.navigate', { url });
    await waitForGameReady(client);

    const bootInfo = await client.eval(`(() => ({
      version: window.__CTF_DEBUG.version,
      pillText: document.querySelector('.title-card .pill')?.textContent || '',
      state: window.__CTF_DEBUG.getState(),
      constants: window.__CTF_DEBUG.constants,
    }))()`);

    assert(bootInfo.version === 'v10-threejs-blender', `Expected version 'v10-threejs-blender', got '${bootInfo.version}'`);
    assert(bootInfo.pillText.includes('v10'), `Expected title pill to mention v10, got '${bootInfo.pillText}'`);
    assert(bootInfo.state.autoAimEnabled === false && bootInfo.state.autoFireEnabled === false,
      `Auto-aim/fire MUST be OFF! autoAim=${bootInfo.state.autoAimEnabled}, autoFire=${bootInfo.state.autoFireEnabled}`);
    logPass(`Booted v10 Three.js + Blender engine on Desktop 1280x720 (version=${bootInfo.version}, autoAim=false, autoFire=false)`);

    // Verify all 17 Blender .glb models & all 13 PBR .png textures loaded
    const models = await client.eval(`window.__CTF_DEBUG.getLoadedModels()`);
    const textures = await client.eval(`window.__CTF_DEBUG.getLoadedTextures()`);
    const requiredModels = [
      'fighter_papercraft.glb', 'diorama_tray.glb', 'flag_base.glb', 'flag_entity.glb',
      'cover_cardboard_wall.glb', 'cover_paper_crates.glb', 'cover_origami_rock.glb',
      'center_monument.glb', 'prop_origami_tree.glb', 'prop_paper_bush.glb',
      'prop_fence_section.glb', 'prop_craft_pencil.glb', 'prop_tape_roll.glb',
      'prop_bunting_banner.glb', 'prop_powerup_star.glb', 'prop_craft_ruler.glb',
      'prop_paint_pot.glb',
    ];
    for (const m of requiredModels) {
      assert(models.includes(m), `Missing required Blender GLB model: ${m}`);
    }
    const requiredTextures = [
      'arena_ground_albedo.png', 'cardboard_albedo.png', 'cardboard_normal.png',
      'contact_shadow.png', 'craft_cutting_mat_albedo.png', 'craft_table_albedo.png',
      'craft_table_normal.png', 'paint_splat_0.png', 'paint_splat_1.png',
      'paint_splat_2.png', 'paper_grain_albedo.png', 'paper_grain_normal.png',
      'paper_roughness.png',
    ];
    for (const tex of requiredTextures) {
      assert(textures.includes(tex), `Missing required PBR texture: ${tex}`);
    }
    logPass(`All ${requiredModels.length} Blender GLB models & ${requiredTextures.length} PBR textures loaded`);

    // Verify v10 calibrated gameplay speeds (+25% faster movement speed, calmer 14.4 paintball speed)
    const c = bootInfo.constants;
    assert(Math.abs(c.BASE_MOVE_SPEED - 5.71) < 0.01, `Expected BASE_MOVE_SPEED=5.71, got ${c.BASE_MOVE_SPEED}`);
    assert(Math.abs(c.DASH_SPEED - 13.46) < 0.01, `Expected DASH_SPEED=13.46, got ${c.DASH_SPEED}`);
    assert(Math.abs(c.PAINTBALL_SPEED - 14.4) < 0.01, `Expected PAINTBALL_SPEED=14.4, got ${c.PAINTBALL_SPEED}`);
    assert(Math.abs(c.WATER_SPEED_MULT - 0.55) < 0.01, `Expected WATER_SPEED_MULT=0.55, got ${c.WATER_SPEED_MULT}`);
    assert(Math.abs(c.WATER_DASH_MULT - 0.65) < 0.01, `Expected WATER_DASH_MULT=0.65, got ${c.WATER_DASH_MULT}`);
    assert(Math.abs(c.OBSTACLE_JUMP_SPEED - 9.12) < 0.02, `Expected OBSTACLE_JUMP_SPEED=9.12, got ${c.OBSTACLE_JUMP_SPEED}`);
    assert(Math.abs(c.FIGHTER_HIT_RADIUS - 0.78) < 0.02, `Expected FIGHTER_HIT_RADIUS=0.78, got ${c.FIGHTER_HIT_RADIUS}`);
    logPass(`v10 calibrated gameplay constants verified (move=${c.BASE_MOVE_SPEED}, dash=${c.DASH_SPEED}, paintball=${c.PAINTBALL_SPEED}, waterMult=${c.WATER_SPEED_MULT})`);

    // Verify Title UI 4-Map Selector + Difficulty Selector + Descriptions & capture v9_title.png
    const titleUiCheck = await client.eval(`(() => {
      const mapBtns = Array.from(document.querySelectorAll('[data-role="map-row"] [data-map]'));
      const diffBtns = Array.from(document.querySelectorAll('[data-role="diff-row"] [data-diff]'));
      const mapIds = mapBtns.map((b) => b.dataset.map);
      // Click CHILL then STANDARD to verify description updates
      diffBtns[0]?.click();
      const chillDesc = document.querySelector('[data-role="diff-desc"]')?.textContent?.trim() || '';
      diffBtns[2]?.click();
      const proDesc = document.querySelector('[data-role="diff-desc"]')?.textContent?.trim() || '';
      diffBtns[1]?.click();
      const stdDesc = document.querySelector('[data-role="diff-desc"]')?.textContent?.trim() || '';
      // Click Origami River so Title screenshot showcases the water map selector & turquoise diorama
      const riverBtn = document.querySelector('[data-role="map-row"] [data-map="river"]');
      riverBtn?.click();
      const riverDesc = document.querySelector('[data-role="map-desc"]')?.textContent?.trim() || '';
      for (let i = 0; i < 16; i++) window.__CTF_DEBUG.step(0.033, false);
      const card = document.querySelector('[data-role="title-card"]');
      const rect = card.getBoundingClientRect();
      return {
        mapIds,
        diffCount: diffBtns.length,
        chillDesc,
        stdDesc,
        proDesc,
        riverDesc,
        activeMap: window.__CTF_DEBUG.getMap().id,
        cardRect: { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right, width: rect.width, height: rect.height },
      };
    })()`);
    assert(JSON.stringify(titleUiCheck.mapIds) === JSON.stringify(['courtyard', 'river', 'fortress', 'grove']),
      `Expected 4 map buttons [courtyard, river, fortress, grove], got ${JSON.stringify(titleUiCheck.mapIds)}`);
    assert(titleUiCheck.diffCount === 3, `Expected 3 difficulty buttons, got ${titleUiCheck.diffCount}`);
    assert(titleUiCheck.chillDesc.length > 8 && titleUiCheck.stdDesc.length > 8 && titleUiCheck.proDesc.length > 8 &&
           titleUiCheck.chillDesc !== titleUiCheck.proDesc,
      `Expected distinct difficulty descriptions, got ${JSON.stringify({ chill: titleUiCheck.chillDesc, std: titleUiCheck.stdDesc, pro: titleUiCheck.proDesc })}`);
    assert(titleUiCheck.riverDesc.toLowerCase().includes('river') && titleUiCheck.activeMap === 'river',
      `Clicking river button did not update active map & caption: ${JSON.stringify(titleUiCheck)}`);

    const desktopCanvasCheck = await checkNonBlankCanvas(client, 'Desktop Title 1280x720');
    await sleep(30);
    await client.screenshot(path.join(SCREENSHOT_DIR, 'v9_title.png'));
    logPass(`Title 4-map + difficulty UI verified (${desktopCanvasCheck.nonBlack}/81 lit, ${desktopCanvasCheck.distinctBuckets} buckets) & captured v9_title.png`);

    // =========================================================================
    // 2. ALL 4 MAPS SWITCHING, DISTINCT RENDERS & 3 OVERVIEW SCREENSHOTS (1280x720)
    // =========================================================================
    const mapsMeta = await client.eval(`window.__CTF_DEBUG.getMaps()`);
    assert(mapsMeta.length === 4, `Expected 4 maps from getMaps(), got ${mapsMeta.length}`);

    const mapPowerups = {
      courtyard: [],
      river: [
        ['TWIN_SHOT', -6.6, -8.4],
        ['OBSTACLE_JUMP', 6.6, 8.4],
        ['IMMUNITY', -5.6, 0.0],
      ],
      fortress: [
        ['TWIN_SHOT', 0.0, 0.0],
        ['TURBO', -6.2, -3.2],
      ],
      grove: [
        ['OBSTACLE_JUMP', 0.0, -4.6],
        ['IMMUNITY', 0.0, 4.6],
      ],
    };

    const mapRenderStats = {};
    for (const mId of ['courtyard', 'river', 'fortress', 'grove']) {
      const spawnsJson = JSON.stringify(mapPowerups[mId]);
      const switched = await client.eval(`(() => {
        const res = window.__CTF_DEBUG.setMap('${mId}');
        window.__CTF_DEBUG.startMatch();
        for (const [ptype, px, pz] of ${spawnsJson}) {
          window.__CTF_DEBUG.spawnPowerup(ptype, px, pz);
        }
        for (let i = 0; i < 18; i++) window.__CTF_DEBUG.step(0.033, false);
        document.getElementById('ui-layer').style.visibility = 'hidden';
        document.getElementById('fs-btn').style.visibility = 'hidden';
        window.__CTF_DEBUG.setOverviewMode(true); // renders once
        const st = window.__CTF_DEBUG.getState();
        return { res, mapId: st.mapId, activePowerups: st.activePowerups };
      })()`);
      assert(switched.res?.id === mId && switched.mapId === mId, `setMap('${mId}') failed: ${JSON.stringify(switched)}`);
      const canvasStat = await checkNonBlankCanvas(client, `Map Overview (${mId})`, true);
      mapRenderStats[mId] = canvasStat;

      if (mId === 'river' || mId === 'fortress' || mId === 'grove') {
        await sleep(30);
        await client.screenshot(path.join(SCREENSHOT_DIR, `v9_map_${mId}_overview.png`));
      }
      logPass(`Map '${mId}' verified (avgRGB=[${canvasStat.avgRGB.join(',')}], ${canvasStat.distinctBuckets} buckets${mId !== 'courtyard' ? `, captured v9_map_${mId}_overview.png` : ''})`);
    }

    // Restore UI visibility & overview off
    await client.eval(`(() => {
      document.getElementById('ui-layer').style.visibility = 'visible';
      document.getElementById('fs-btn').style.visibility = 'visible';
      window.__CTF_DEBUG.setOverviewMode(false);
    })()`);

    // =========================================================================
    // 3. FIXED & DISTINCT CPU DIFFICULTY (PROFILES + LIVE CHILL vs PRO DUEL)
    // =========================================================================
    const profiles = await client.eval(`([
      window.__CTF_DEBUG.getDifficultyProfile(0),
      window.__CTF_DEBUG.getDifficultyProfile(1),
      window.__CTF_DEBUG.getDifficultyProfile(2),
    ])`);
    const [pChill, pStd, pPro] = profiles;
    assert(pChill.id === 'CHILL' && pStd.id === 'STANDARD' && pPro.id === 'PRO',
      `Unexpected difficulty profile IDs: ${JSON.stringify(profiles.map(p => p.id))}`);
    // Strictly increasing
    for (const key of ['moveSpeedMult', 'damageMult', 'engageRange', 'leadMult']) {
      assert(pChill[key] < pStd[key] && pStd[key] < pPro[key],
        `Difficulty profile '${key}' must strictly increase CHILL < STD < PRO: ${pChill[key]} / ${pStd[key]} / ${pPro[key]}`);
    }
    // Strictly decreasing
    for (const key of ['fireCooldownMult', 'aimSpreadRad', 'reactionDelay']) {
      assert(pChill[key] > pStd[key] && pStd[key] > pPro[key],
        `Difficulty profile '${key}' must strictly decrease CHILL > STD > PRO: ${pChill[key]} / ${pStd[key]} / ${pPro[key]}`);
    }
    logPass(
      `CPU Difficulty profiles strictly monotonic — moveMult ${pChill.moveSpeedMult}/${pStd.moveSpeedMult}/${pPro.moveSpeedMult}, ` +
      `fireCdMult ${pChill.fireCooldownMult}/${pStd.fireCooldownMult}/${pPro.fireCooldownMult}, ` +
      `dmgMult ${pChill.damageMult}/${pStd.damageMult}/${pPro.damageMult}, ` +
      `reactionDelay ${pChill.reactionDelay}/${pStd.reactionDelay}/${pPro.reactionDelay}s`
    );

    // Live deterministic simulation comparing CHILL (0) vs PRO (2) enemy bot on open mid-arena (fortress z=0)
    const runDifficultySim = async (diff) => {
      return await client.eval(`(() => {
        window.__CTF_DEBUG.setMap('fortress');
        window.__CTF_DEBUG.setDifficulty(${diff});
        window.__CTF_DEBUG.startMatch();
        window.__CTF_DEBUG.setTouchControls(false);
        window.__CTF_DEBUG.setPlayerMove(0, 0, false);
        window.__CTF_DEBUG.setPlayerAim(1, 0, false);

        // Expire spawn shields cleanly while fighters are separated
        for (let i = 0; i < 65; i++) {
          window.__CTF_DEBUG.setPlayerPos(-14.0, -10.5);
          window.__CTF_DEBUG.setEnemyPos(0, 14.0, 10.5);
          window.__CTF_DEBUG.setEnemyPos(1, 14.5, 11.2);
          window.__CTF_DEBUG.setEnemyPos(2, 14.5, -11.2);
          window.__CTF_DEBUG.step(0.033, false);
        }

        // Now place player stationary at (-4.2, 0.0) and Enemy 0 facing player in wide-open center lane at (4.8, 0.0)
        window.__CTF_DEBUG.setPlayerPos(-4.2, 0.0);
        window.__CTF_DEBUG.setEnemyPos(0, 4.8, 0.0);
        let prevX = 4.8, prevZ = 0.0;
        let totalMoveDist = 0;
        let firstFireTick = -1;
        let firstHitTick = -1;
        let totalDamage = 0;
        let prevHp = window.__CTF_DEBUG.getState().player.hp;
        let maxEffSpeed = 0;
        let enemyMeta = null;

        for (let t = 1; t <= 120; t++) {
          // Keep player stationary & other two enemies out of sightline so we isolate Enemy 0
          window.__CTF_DEBUG.setPlayerPos(-4.2, 0.0);
          window.__CTF_DEBUG.setEnemyPos(1, 14.8, 11.2);
          window.__CTF_DEBUG.setEnemyPos(2, 14.8, -11.2);
          const beforeProj = window.__CTF_DEBUG.getState().activeProjectiles;
          window.__CTF_DEBUG.step(0.033, false);
          const st = window.__CTF_DEBUG.getState();
          const e0 = st.fighters.find((f) => f.team === 1);
          if (!enemyMeta) {
            enemyMeta = { aiSpeedMult: e0.aiSpeedMult, aiFireCdMult: e0.aiFireCdMult, aiDamageMult: e0.aiDamageMult };
          }
          maxEffSpeed = Math.max(maxEffSpeed, e0.effectiveSpeed || 0);
          const stepD = Math.hypot(e0.x - prevX, e0.z - prevZ);
          if (t <= 45) totalMoveDist += stepD;
          prevX = e0.x;
          prevZ = e0.z;

          if (firstFireTick < 0 && st.activeProjectiles > beforeProj) {
            firstFireTick = t;
          }
          if (st.player.hp < prevHp) {
            const dmg = prevHp - st.player.hp;
            totalDamage += dmg;
            if (firstHitTick < 0) firstHitTick = t;
          }
          prevHp = st.player.hp;
        }
        return {
          diff: ${diff},
          enemyMeta,
          maxEffSpeed,
          totalMoveDist,
          firstFireTick,
          firstHitTick,
          totalDamage,
        };
      })()`);
    };

    const simChill = await runDifficultySim(0);
    const simPro = await runDifficultySim(2);
    console.log('Live Difficulty Duel CHILL:', JSON.stringify(simChill));
    console.log('Live Difficulty Duel PRO:  ', JSON.stringify(simPro));

    assert(simPro.enemyMeta.aiSpeedMult > simChill.enemyMeta.aiSpeedMult,
      `PRO aiSpeedMult (${simPro.enemyMeta.aiSpeedMult}) must exceed CHILL (${simChill.enemyMeta.aiSpeedMult})`);
    assert(simPro.maxEffSpeed > simChill.maxEffSpeed * 1.25,
      `PRO effective speed (${simPro.maxEffSpeed.toFixed(2)}) must be >1.25x CHILL (${simChill.maxEffSpeed.toFixed(2)})`);
    assert(simPro.totalMoveDist > simChill.totalMoveDist * 1.15,
      `PRO bot did not move meaningfully faster than CHILL! PRO=${simPro.totalMoveDist.toFixed(2)}m vs CHILL=${simChill.totalMoveDist.toFixed(2)}m`);
    assert(simPro.firstFireTick > 0 && (simChill.firstFireTick < 0 || simPro.firstFireTick < simChill.firstFireTick),
      `PRO bot should open fire faster than CHILL! PRO tick=${simPro.firstFireTick} vs CHILL tick=${simChill.firstFireTick}`);
    assert(simPro.firstHitTick > 0 && (simChill.firstHitTick < 0 || simPro.firstHitTick < simChill.firstHitTick) && simPro.totalDamage > simChill.totalDamage,
      `PRO bot should hit earlier & deal more damage than CHILL! PRO hitTick=${simPro.firstHitTick} dmg=${simPro.totalDamage} vs CHILL hitTick=${simChill.firstHitTick} dmg=${simChill.totalDamage}`);
    logPass(
      `Live CHILL vs PRO duel verified: move ${simChill.totalMoveDist.toFixed(2)}m vs ${simPro.totalMoveDist.toFixed(2)}m (+${Math.round(((simPro.totalMoveDist / simChill.totalMoveDist) - 1) * 100)}%), ` +
      `firstFire tick ${simChill.firstFireTick} vs ${simPro.firstFireTick}, firstHit tick ${simChill.firstHitTick} vs ${simPro.firstHitTick}, dmg ${simChill.totalDamage} vs ${simPro.totalDamage}`
    );

    // =========================================================================
    // 4. ORIGAMI RIVER WATER SLOWDOWN, DRY BRIDGES, HUD BANNER & OBSTACLE_JUMP
    // =========================================================================
    const waterTest = await client.eval(`(() => {
      window.__CTF_DEBUG.setMap('river');
      window.__CTF_DEBUG.setDifficulty(1);
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(false);

      const wfDry = window.__CTF_DEBUG.getWaterFactor(-10, 0);
      const wfRiver = window.__CTF_DEBUG.getWaterFactor(0, 0);
      const wfNorthBridge = window.__CTF_DEBUG.getWaterFactor(0, -8.4);
      const wfSouthBridge = window.__CTF_DEBUG.getWaterFactor(0, 8.4);

      const driveRun = (startX, startZ, ticks = 24) => {
        window.__CTF_DEBUG.startMatch();
        window.__CTF_DEBUG.setTouchControls(false);
        window.__CTF_DEBUG.setPlayerPos(startX, startZ);
        window.__CTF_DEBUG.setPlayerMove(1, 0, true);
        let sawInWater = false;
        let sawNotInWater = false;
        let bannerVisible = false;
        let bannerText = '';
        for (let i = 0; i < ticks; i++) {
          window.__CTF_DEBUG.step(0.033, false);
          const p = window.__CTF_DEBUG.getState().player;
          if (p.inWater) sawInWater = true;
          else sawNotInWater = true;
          const el = document.querySelector('[data-role="water-banner"]');
          if (el && !el.hidden) {
            bannerVisible = true;
            bannerText = el.textContent.trim();
          }
        }
        window.__CTF_DEBUG.setPlayerMove(0, 0, false);
        const endP = window.__CTF_DEBUG.getState().player;
        return {
          startX,
          endX: endP.x,
          dx: endP.x - startX,
          endInWater: endP.inWater,
          effSpeed: endP.effectiveSpeed,
          sawInWater,
          sawNotInWater,
          bannerVisible,
          bannerText,
        };
      };

      // Dry land: x=-10.0, z=-6.0 is 100% dry & obstacle-free moving +X
      const dryRun = driveRun(-10.0, -6.0, 24);
      // Inside river: x=-2.2, z=0.0 stays inside [-3.2, +3.2] river corridor
      const riverRun = driveRun(-2.2, 0.0, 24);
      // North bridge deck: spans x=[-5.6, +3.0] at z=-8.4; start x=-3.8 moving +X stays on dry bridge
      const bridgeRun = driveRun(-3.8, -8.4, 24);

      // OBSTACLE_JUMP over water stays at full jump speed with inWater === false
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setPlayerPos(-2.5, 0.0);
      window.__CTF_DEBUG.applyPlayerPowerup('OBSTACLE_JUMP');
      window.__CTF_DEBUG.setPlayerAim(1, 0, false);
      window.__CTF_DEBUG.step(0.02, false);
      window.__CTF_DEBUG.triggerDash();
      let jumpPeakY = 0;
      let inWaterWhileJumping = false;
      for (let i = 0; i < 28; i++) {
        window.__CTF_DEBUG.step(0.033, false);
        const p = window.__CTF_DEBUG.getState().player;
        if (p.isJumping) {
          jumpPeakY = Math.max(jumpPeakY, p.jumpHeight, p.y);
          if (p.inWater) inWaterWhileJumping = true;
        }
      }
      const jumpEnd = window.__CTF_DEBUG.getState().player;

      return {
        wfDry, wfRiver, wfNorthBridge, wfSouthBridge,
        dryRun, riverRun, bridgeRun,
        jump: {
          startX: -2.5,
          endX: jumpEnd.x,
          dx: jumpEnd.x - (-2.5),
          peakY: jumpPeakY,
          inWaterWhileJumping,
        },
      };
    })()`);

    assert(waterTest.wfDry === 0, `Expected getWaterFactor(-10, 0) === 0, got ${waterTest.wfDry}`);
    assert(waterTest.wfRiver === 1, `Expected getWaterFactor(0, 0) === 1, got ${waterTest.wfRiver}`);
    assert(waterTest.wfNorthBridge === 0, `Expected getWaterFactor(0, -8.4) === 0, got ${waterTest.wfNorthBridge}`);
    assert(waterTest.wfSouthBridge === 0, `Expected getWaterFactor(0, 8.4) === 0, got ${waterTest.wfSouthBridge}`);

    const riverRatio = waterTest.riverRun.dx / waterTest.dryRun.dx;
    const bridgeRatio = waterTest.bridgeRun.dx / waterTest.dryRun.dx;
    assert(riverRatio >= 0.45 && riverRatio <= 0.68,
      `River movement ratio expected 0.45..0.68 (~0.55), got ${riverRatio.toFixed(3)} (river=${waterTest.riverRun.dx.toFixed(2)}m, dry=${waterTest.dryRun.dx.toFixed(2)}m)`);
    assert(waterTest.riverRun.endInWater === true && waterTest.riverRun.bannerVisible &&
           waterTest.riverRun.bannerText.toUpperCase().includes('WADING IN WATER'),
      `River wading state/HUD banner failed: ${JSON.stringify(waterTest.riverRun)}`);
    assert(waterTest.bridgeRun.endInWater === false && !waterTest.bridgeRun.sawInWater && !waterTest.bridgeRun.bannerVisible && bridgeRatio >= 0.90,
      `North bridge should allow full dry speed with inWater=false! ${JSON.stringify(waterTest.bridgeRun)} ratio=${bridgeRatio.toFixed(3)}`);
    assert(!waterTest.jump.inWaterWhileJumping && waterTest.jump.peakY >= 2.2 && waterTest.jump.dx >= 4.5,
      `OBSTACLE_JUMP should clear river at full speed with inWater=false! ${JSON.stringify(waterTest.jump)}`);
    logPass(
      `Origami River verified: waterFactor dry=${waterTest.wfDry}/river=${waterTest.wfRiver}/N-bridge=${waterTest.wfNorthBridge}, ` +
      `wade ratio=${riverRatio.toFixed(2)}x (${waterTest.riverRun.dx.toFixed(2)}m vs dry ${waterTest.dryRun.dx.toFixed(2)}m, bridge=${bridgeRatio.toFixed(2)}x), ` +
      `banner="${waterTest.riverRun.bannerText}", OBSTACLE_JUMP cleared ${waterTest.jump.dx.toFixed(2)}m (peakY=${waterTest.jump.peakY.toFixed(2)}m, inWaterWhileJumping=false)`
    );

    // =========================================================================
    // 5. MOBILE LANDSCAPE (932x430): Title Card Fit, >=155px Wheels, Zero HUD
    //    Overlaps (incl. Water Banner), Pointer Controls, Combat + Killboard,
    //    All 4 Superpowers, Comfort Settings & localStorage Persistence
    // =========================================================================
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 932,
      height: 430,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    // 5a. Verify Title card fits completely inside 932x430 with ZERO clipping!
    const mobileTitleFit = await client.eval(`(() => {
      window.dispatchEvent(new Event('resize'));
      window.__CTF_DEBUG.returnToTitle();
      window.__CTF_DEBUG.step(0.033, false);
      const card = document.querySelector('[data-role="title-card"]');
      const r = card.getBoundingClientRect();
      return {
        top: r.top,
        bottom: r.bottom,
        left: r.left,
        right: r.right,
        width: r.width,
        height: r.height,
        scrollHeight: card.scrollHeight,
        clientHeight: card.clientHeight,
      };
    })()`);
    assert(
      mobileTitleFit.top >= 0 && mobileTitleFit.bottom <= 430 &&
      mobileTitleFit.left >= 0 && mobileTitleFit.right <= 932 &&
      mobileTitleFit.scrollHeight <= mobileTitleFit.clientHeight + 2,
      `Mobile 932x430 Title card clipped or overflowed! ${JSON.stringify(mobileTitleFit)}`
    );
    logPass(`Mobile 932x430 Title card fits cleanly with 0 clipping (${Math.round(mobileTitleFit.width)}x${Math.round(mobileTitleFit.height)}px, top=${Math.round(mobileTitleFit.top)}, bottom=${Math.round(mobileTitleFit.bottom)})`);

    // 5b. Switch to Courtyard for core regression checks + huge wheels + zero overlaps
    await client.eval(`(() => {
      window.__CTF_DEBUG.setMap('courtyard');
      window.__CTF_DEBUG.setDifficulty(1);
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.step(0.033, false);
    })()`);

    const mobileCanvasCheck = await checkNonBlankCanvas(client, 'Mobile 932x430');
    logPass(`Non-blank Mobile 932x430 WebGL render verified (${mobileCanvasCheck.w}x${mobileCanvasCheck.h}, ${mobileCanvasCheck.nonBlack}/81 lit)`);

    const metrics = await client.eval(`window.__CTF_DEBUG.getWheelMetrics()`);
    assert(metrics.moveWheel.width >= 155 && metrics.moveWheel.height >= 155,
      `Move wheel < 155px on 932x430: ${metrics.moveWheel.width}x${metrics.moveWheel.height}`);
    assert(metrics.aimWheel.width >= 155 && metrics.aimWheel.height >= 155,
      `Aim wheel < 155px on 932x430: ${metrics.aimWheel.width}x${metrics.aimWheel.height}`);
    assertZeroHudOverlaps(
      metrics,
      ['moveWheel', 'aimWheel', 'dashBtn', 'hpCard', 'killboard', 'statsCard', 'minimap'],
      'Mobile 932x430 (LARGE)'
    );
    const minimapClearance = metrics.moveWheel.top - metrics.minimap.bottom;
    const dashClearance = metrics.aimWheel.top - metrics.dashBtn.bottom;
    assert(minimapClearance >= 20, `Minimap clearance above moveWheel < 20px (${minimapClearance.toFixed(1)}px)`);
    assert(dashClearance >= 8, `DASH button clearance above aimWheel < 8px (${dashClearance.toFixed(1)}px)`);
    logPass(`Mobile 932x430 wheels (${Math.round(metrics.moveWheel.width)}px) & 7 HUD boxes have ZERO overlap (minimap gap=${minimapClearance.toFixed(1)}px, dash gap=${dashClearance.toFixed(1)}px)`);

    // 5c. Synthetic Pointer Events on Move Wheel & Aim Wheel (auto-aim/fire OFF)
    const moveRes = await client.eval(`(() => {
      window.__CTF_DEBUG.setPlayerPos(-6.0, -3.5);
      const beforeX = window.__CTF_DEBUG.getState().player.x;
      const m = window.__CTF_DEBUG.getWheelMetrics().moveWheel;
      const cx = m.left + m.width / 2, cy = m.top + m.height / 2;
      const target = document.elementFromPoint(cx, cy);
      target.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx, clientY: cy, isPrimary: true
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx + 65, clientY: cy, isPrimary: true
      }));
      for (let i = 0; i < 18; i++) window.__CTF_DEBUG.step(0.033, false);
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx + 65, clientY: cy, isPrimary: true
      }));
      return window.__CTF_DEBUG.getState().player.x - beforeX;
    })()`);
    assert(moveRes > 1.0, `Synthetic pointer drag on Move wheel did not move player +X! dx=${moveRes.toFixed(2)}`);

    const autoAimCheck = await client.eval(`(() => {
      window.__CTF_DEBUG.setPlayerPos(-6.0, -4.0);
      window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.0);
      const m = window.__CTF_DEBUG.getWheelMetrics().aimWheel;
      const cx = m.left + m.width / 2, cy = m.top + m.height / 2;
      const target = document.elementFromPoint(cx, cy);
      const ang = (35 * Math.PI) / 180;
      const dx = Math.cos(ang) * 65, dy = Math.sin(ang) * 65;
      target.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch', clientX: cx, clientY: cy, isPrimary: false
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch', clientX: cx + dx, clientY: cy + dy, isPrimary: false
      }));
      for (let i = 0; i < 10; i++) window.__CTF_DEBUG.step(0.033, false);
      const st = window.__CTF_DEBUG.getState();
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 22, pointerType: 'touch', clientX: cx + dx, clientY: cy + dy, isPrimary: false
      }));
      return { autoAimEnabled: st.autoAimEnabled, autoFireEnabled: st.autoFireEnabled, aimDir: st.player.aimDir };
    })()`);
    assert(autoAimCheck.autoAimEnabled === false && autoAimCheck.autoFireEnabled === false && autoAimCheck.aimDir.z > 0.35,
      `Manual aim/no-auto-aim check failed: ${JSON.stringify(autoAimCheck)}`);
    logPass(`Synthetic pointer controls verified (Move +${moveRes.toFixed(2)}m, manual Aim 35deg aimDir.z=${autoAimCheck.aimDir.z.toFixed(2)}, autoAim/Fire=OFF)`);

    // 5d. Manual Aim Combat -> HP drops, floating damage tags + KO!, live 6-player killboard
    const combatResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.setPlayerPos(-5.0, -4.2);
      window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.2);
      const m = window.__CTF_DEBUG.getWheelMetrics().aimWheel;
      const cx = m.left + m.width / 2, cy = m.top + m.height / 2;
      const target = document.elementFromPoint(cx, cy);
      target.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 33, pointerType: 'touch', clientX: cx, clientY: cy
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 33, pointerType: 'touch', clientX: cx + 68, clientY: cy
      }));
      let hpAfterHit = 100;
      let koAchieved = false;
      const seenTags = new Set();
      for (let i = 0; i < 105; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
        document.querySelectorAll('[data-role="damage-tag"]').forEach((el) => seenTags.add(el.textContent.trim()));
        const st = window.__CTF_DEBUG.getState();
        const enemy = st.fighters.find((f) => f.team === 1);
        if (enemy.hp < 100 && hpAfterHit === 100) hpAfterHit = enemy.hp;
        if (st.playerTags >= 1) {
          koAchieved = true;
          break;
        }
      }
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 33, pointerType: 'touch', clientX: cx + 68, clientY: cy
      }));
      const st = window.__CTF_DEBUG.getState();
      const kbText = document.querySelector('.killboard-strip')?.textContent || '';
      return { hpAfterHit, koAchieved, seenTags: Array.from(seenTags), playerTags: st.playerTags, redRoster: st.redRoster, kbText };
    })()`);
    assert(combatResult.hpAfterHit < 100 && combatResult.koAchieved && combatResult.redRoster[0].kills >= 1,
      `Combat/KO failed: ${JSON.stringify(combatResult)}`);
    assert(combatResult.seenTags.some((t) => t.startsWith('-')) && combatResult.seenTags.includes('KO!'),
      `Expected damage tags (-XX & KO!), got ${JSON.stringify(combatResult.seenTags)}`);
    assert(['YOU', 'Pip', 'Bram', 'Zed', 'Nori', 'Tuck'].every((n) => combatResult.kbText.includes(n)),
      `6-player killboard missing names: "${combatResult.kbText}"`);
    logPass(`Combat verified: hit HP 100->${combatResult.hpAfterHit}, tags [${combatResult.seenTags.join(', ')}], KO incremented 6-player killboard`);

    // 5e. All 4 Superpowers (IMMUNITY, TWIN_SHOT, OBSTACLE_JUMP, TURBO)
    const powers = await client.eval(`(() => {
      // 1. IMMUNITY
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      for (let i = 0; i < 48; i++) {
        window.__CTF_DEBUG.setPlayerPos(-16.0, -9.0);
        window.__CTF_DEBUG.step(0.033, false);
      }
      window.__CTF_DEBUG.applyPlayerPowerup('IMMUNITY');
      const immTimer = window.__CTF_DEBUG.getState().player.powerupTimer;
      const immHpBefore = window.__CTF_DEBUG.getState().player.hp;
      for (let i = 0; i < 45; i++) {
        window.__CTF_DEBUG.setPlayerPos(-3.0, -4.2);
        window.__CTF_DEBUG.setEnemyPos(0, 2.0, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
      }
      const immHpAfter = window.__CTF_DEBUG.getState().player.hp;

      // 2. TWIN_SHOT
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setPlayerPos(-4.0, -4.2);
      window.__CTF_DEBUG.setEnemyPos(0, 1.5, -4.2);
      window.__CTF_DEBUG.step(0.02, false);
      const beforeProj = window.__CTF_DEBUG.getState().activeProjectiles;
      window.__CTF_DEBUG.applyPlayerPowerup('TWIN_SHOT');
      window.__CTF_DEBUG.setPlayerAim(1, 0, true);
      window.__CTF_DEBUG.step(0.02, false);
      const twinDeltaProj = window.__CTF_DEBUG.getState().activeProjectiles - beforeProj;
      window.__CTF_DEBUG.setPlayerAim(1, 0, false);
      let twinMinEnemyHp = 100;
      for (let i = 0; i < 24; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 1.5, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
        twinMinEnemyHp = Math.min(twinMinEnemyHp, window.__CTF_DEBUG.getState().fighters.find((f) => f.team === 1).hp);
      }

      // 3. OBSTACLE_JUMP over center monument
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.applyPlayerPowerup('OBSTACLE_JUMP');
      window.__CTF_DEBUG.setPlayerPos(-2.6, 0.0);
      window.__CTF_DEBUG.setPlayerAim(1, 0, false);
      window.__CTF_DEBUG.step(0.02, false);
      const dashBtnText = document.querySelector('.dash-btn')?.textContent?.trim() || '';
      window.__CTF_DEBUG.triggerDash();
      let peakY = 0;
      for (let i = 0; i < 30; i++) {
        window.__CTF_DEBUG.step(0.033, false);
        const p = window.__CTF_DEBUG.getState().player;
        peakY = Math.max(peakY, p.jumpHeight, p.y);
      }
      const jumpEnd = window.__CTF_DEBUG.getState().player;

      // 4. TURBO
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.applyPlayerPowerup('TURBO');
      window.__CTF_DEBUG.step(0.02, false);
      const turboP = window.__CTF_DEBUG.getState().player;
      const turboPill = document.querySelector('.powerup-pill')?.textContent?.trim() || '';

      return {
        imm: { immTimer, immHpBefore, immHpAfter },
        twin: { twinDeltaProj, twinMinEnemyHp },
        jump: { dashBtnText, peakY, endX: jumpEnd.x, endY: jumpEnd.y, isJumping: jumpEnd.isJumping },
        turbo: { timer: turboP.powerupTimer, pill: turboPill },
      };
    })()`);
    assert(Math.abs(powers.imm.immTimer - 5.0) < 0.15 && powers.imm.immHpAfter === powers.imm.immHpBefore,
      `IMMUNITY failed: ${JSON.stringify(powers.imm)}`);
    assert(powers.twin.twinDeltaProj >= 2 && powers.twin.twinMinEnemyHp <= 65,
      `TWIN_SHOT failed: ${JSON.stringify(powers.twin)}`);
    assert(powers.jump.dashBtnText.includes('JUMP!') && powers.jump.peakY >= 2.2 && powers.jump.endX > 1.2 && !powers.jump.isJumping,
      `OBSTACLE_JUMP failed: ${JSON.stringify(powers.jump)}`);
    assert(powers.turbo.timer > 6.0 && powers.turbo.pill.toUpperCase().includes('TURBO'),
      `TURBO failed: ${JSON.stringify(powers.turbo)}`);
    logPass(`All 4 superpowers verified (IMMUNITY 5s, TWIN_SHOT ${powers.twin.twinDeltaProj} shots -> ${powers.twin.twinMinEnemyHp} HP, OBSTACLE_JUMP peakY=${powers.jump.peakY.toFixed(2)}m, TURBO ${powers.turbo.timer.toFixed(1)}s)`);

    // 5f. Comfort Settings Modal (XL > LARGE > COMPACT), Pause Live Difficulty, & localStorage Persistence
    const settingsRes = await client.eval(`(() => {
      const clickPause = () => document.querySelector('[aria-label="Pause Match"]').click();
      const clickResume = () => Array.from(document.querySelectorAll('.pause-card button')).find(b => b.textContent.trim() === 'RESUME').click();
      const setSize = (val) => {
        clickPause();
        document.querySelector('[data-role="pause-settings-btn"]').click();
        const dlg = document.querySelector('[data-role="settings-modal"]');
        dlg.querySelector(\`[data-setting="wheelSize"][data-value="\${val}"]\`).click();
        dlg.querySelector('[data-role="settings-done"]').click();
        clickResume();
        window.__CTF_DEBUG.step(0.016, false);
        return window.__CTF_DEBUG.getWheelMetrics();
      };
      const xl = setSize('xl');
      const compact = setSize('compact');
      const large = setSize('large');

      // Test Pause live difficulty switch + persist XL / 1.3 / eco
      clickPause();
      document.querySelector('[data-role="pause-diff-row"] [data-diff="2"]').click();
      const pauseDiffAfter = window.__CTF_DEBUG.getState().difficulty;
      document.querySelector('[data-role="pause-settings-btn"]').click();
      const dlg = document.querySelector('[data-role="settings-modal"]');
      dlg.querySelector('[data-setting="wheelSize"][data-value="xl"]').click();
      dlg.querySelector('[data-setting="aimSensitivity"][data-value="1.3"]').click();
      dlg.querySelector('[data-setting="graphics"][data-value="eco"]').click();
      dlg.querySelector('[data-role="settings-done"]').click();
      return { xl, large, compact, pauseDiffAfter, storedRaw: window.localStorage.getItem('ctf_papercraft_settings_v8') };
    })()`);
    assert(settingsRes.pauseDiffAfter === 2, `Pause menu live difficulty switch failed: ${settingsRes.pauseDiffAfter}`);
    assert(settingsRes.xl.moveWheel.width > settingsRes.large.moveWheel.width &&
           settingsRes.large.moveWheel.width > settingsRes.compact.moveWheel.width,
      `Expected XL > LARGE > COMPACT moveWheel widths`);
    assertZeroHudOverlaps(settingsRes.xl, ['moveWheel', 'aimWheel', 'dashBtn', 'hpCard', 'killboard', 'statsCard', 'minimap'], 'Mobile 932x430 (XL)');

    await client.send('Page.reload', { ignoreCache: true });
    await waitForGameReady(client);
    const persisted = await client.eval(`(() => {
      const before = window.__CTF_DEBUG.getSettings();
      document.querySelector('[data-role="settings-btn"]').click();
      const dlg = document.querySelector('[data-role="settings-modal"]');
      dlg.querySelector('[data-setting="wheelSize"][data-value="large"]').click();
      dlg.querySelector('[data-setting="aimSensitivity"][data-value="1.0"]').click();
      dlg.querySelector('[data-setting="graphics"][data-value="high"]').click();
      dlg.querySelector('[data-role="settings-done"]').click();
      return { before, after: window.__CTF_DEBUG.getSettings() };
    })()`);
    assert(persisted.before.wheelSize === 'xl' && Math.abs(persisted.before.aimSensitivity - 1.3) < 0.01 && persisted.before.graphics === 'eco',
      `Settings failed to persist across reload: ${JSON.stringify(persisted.before)}`);
    logPass(`Comfort Settings verified (XL ${Math.round(settingsRes.xl.moveWheel.width)}px > LARGE ${Math.round(settingsRes.large.moveWheel.width)}px > COMPACT ${Math.round(settingsRes.compact.moveWheel.width)}px, Pause live diff, localStorage reload persistence)`);

    // =========================================================================
    // 6. CAPTURE SHOWCASE SCREENSHOT 5: v9_river_mobile_gameplay.png (932x430)
    //    Wading in Origami River with water ripples, WADING IN WATER • SLOW pill,
    //    river/bridges on minimap, huge Move & Aim wheels, manual aim laser!
    // =========================================================================
    const riverMobile = await client.eval(`(() => {
      window.dispatchEvent(new Event('resize'));
      window.__CTF_DEBUG.setMap('river');
      window.__CTF_DEBUG.setDifficulty(0); // CHILL
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.setPlayerPos(-1.6, 0.2);
      window.__CTF_DEBUG.setEnemyPos(0, 4.2, -0.3);
      window.__CTF_DEBUG.spawnPowerup('OBSTACLE_JUMP', -5.6, 0.0);
      window.__CTF_DEBUG.spawnPowerup('TWIN_SHOT', -0.8, -4.0);
      // Wade forward in water to generate crisp ripples + keep WADING IN WATER pill active
      window.__CTF_DEBUG.setPlayerMove(0.85, -0.1, true);
      window.__CTF_DEBUG.setPlayerAim(1.0, -0.08, true);
      for (let i = 0; i < 22; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 4.2, -0.3);
        window.__CTF_DEBUG.step(0.033, false);
      }
      window.__CTF_DEBUG.renderNow();
      const st = window.__CTF_DEBUG.getState();
      const m = window.__CTF_DEBUG.getWheelMetrics();
      const wbEl = document.querySelector('[data-role="water-banner"]');
      return {
        inWater: st.player.inWater,
        waterBannerVisible: Boolean(wbEl && !wbEl.hidden),
        waterBannerText: wbEl?.textContent?.trim() || '',
        playerX: st.player.x,
        playerZ: st.player.z,
        metrics: m,
      };
    })()`);
    assert(riverMobile.inWater && riverMobile.waterBannerVisible && riverMobile.waterBannerText.toUpperCase().includes('WADING IN WATER'),
      `River mobile showcase failed to wade in water with visible banner: ${JSON.stringify(riverMobile)}`);
    assertZeroHudOverlaps(
      riverMobile.metrics,
      ['moveWheel', 'aimWheel', 'dashBtn', 'hpCard', 'waterBanner', 'killboard', 'statsCard', 'minimap'],
      'Mobile 932x430 (Origami River w/ Water Banner)'
    );
    await sleep(40);
    await client.screenshot(path.join(SCREENSHOT_DIR, 'v9_river_mobile_gameplay.png'));
    logPass(`Verified 8-box ZERO HUD overlap (incl. "${riverMobile.waterBannerText}") & captured v9_river_mobile_gameplay.png (932x430)`);

    // =========================================================================
    // 7. ZERO ERRORS & ZERO 404s ASSERTION
    // =========================================================================
    if (consoleErrors.length > 0) {
      throw new Error(`Console errors detected:\n  - ${consoleErrors.join('\n  - ')}`);
    }
    if (pageErrors.length > 0) {
      throw new Error(`Uncaught page errors detected:\n  - ${pageErrors.join('\n  - ')}`);
    }
    if (failedRequests.length > 0) {
      throw new Error(`Failed/404 network requests detected:\n  - ${failedRequests.join('\n  - ')}`);
    }

    console.log('\n=== ALL THREE.JS + BLENDER v9 CHECKS PASSED (0 console errors, 0 page errors, 0 404s) ===');
  } finally {
    client.close();
    proc.kill('SIGTERM');
    server.close();
  }
}

main().catch((err) => {
  console.error('\n[verify_threejs] FAILED:', err);
  process.exit(1);
});

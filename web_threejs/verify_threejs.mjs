#!/usr/bin/env node
/**
 * Automated Headless Chromium (CDP) Verification & Visual Screenshot Suite
 * for Capture the Flag v8 (Three.js + Blender 4.0 WebGL Engine).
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

async function checkNonBlankCanvas(client, label) {
  const check = await client.eval(`(() => {
    window.__CTF_DEBUG.renderNow();
    const c = document.getElementById('game-canvas');
    const gl = c.getContext('webgl2') || c.getContext('webgl');
    if (!gl) return { ok: false, reason: 'No WebGL context' };
    const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    const colors = new Set();
    let nonBlack = 0;
    for (let gx = 1; gx <= 9; gx++) {
      for (let gy = 1; gy <= 9; gy++) {
        const x = Math.floor((w * gx) / 10);
        const y = Math.floor((h * gy) / 10);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        const sum = px[0] + px[1] + px[2];
        if (sum > 20) nonBlack++;
        colors.add((px[0] >> 3) + ',' + (px[1] >> 3) + ',' + (px[2] >> 3));
      }
    }
    return { ok: nonBlack >= 70 && colors.size >= 12, w, h, nonBlack, distinctBuckets: colors.size };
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
    // 1. DESKTOP (1280x720): Boot, v8 Version, 17 GLBs + 13 PBR Textures,
    //    Speed Constants, Non-Blank Canvas, Title, Overview & Desktop Gameplay
    // =========================================================================
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });

    await client.send('Page.navigate', { url });
    await waitForGameReady(client);

    const version = await client.eval(`window.__CTF_DEBUG.version`);
    assert(version === 'v8-threejs-blender', `Expected version 'v8-threejs-blender', got '${version}'`);
    const pillText = await client.eval(`document.querySelector('.title-card .pill')?.textContent || ''`);
    assert(pillText.includes('v8'), `Expected title pill to mention v8, got '${pillText}'`);
    logPass(`Booted v8 Three.js + Blender engine on Desktop 1280x720 (version=${version})`);

    // Verify all 17 Blender .glb models & all 13 PBR .png textures loaded
    const models = await client.eval(`window.__CTF_DEBUG.getLoadedModels()`);
    const textures = await client.eval(`window.__CTF_DEBUG.getLoadedTextures()`);
    console.log(`Loaded models (${models.length}): ${models.join(', ')}`);
    console.log(`Loaded textures (${textures.length}): ${textures.join(', ')}`);

    const requiredModels = [
      'fighter_papercraft.glb',
      'diorama_tray.glb',
      'flag_base.glb',
      'flag_entity.glb',
      'cover_cardboard_wall.glb',
      'cover_paper_crates.glb',
      'cover_origami_rock.glb',
      'center_monument.glb',
      'prop_origami_tree.glb',
      'prop_paper_bush.glb',
      'prop_fence_section.glb',
      'prop_craft_pencil.glb',
      'prop_tape_roll.glb',
      'prop_bunting_banner.glb',
      'prop_powerup_star.glb',
      'prop_craft_ruler.glb',
      'prop_paint_pot.glb',
    ];
    for (const m of requiredModels) {
      assert(models.includes(m), `Missing required Blender GLB model: ${m}`);
    }
    const requiredTextures = [
      'arena_ground_albedo.png',
      'cardboard_albedo.png',
      'cardboard_normal.png',
      'contact_shadow.png',
      'craft_cutting_mat_albedo.png',
      'craft_table_albedo.png',
      'craft_table_normal.png',
      'paint_splat_0.png',
      'paint_splat_1.png',
      'paint_splat_2.png',
      'paper_grain_albedo.png',
      'paper_grain_normal.png',
      'paper_roughness.png',
    ];
    for (const tex of requiredTextures) {
      assert(textures.includes(tex), `Missing required PBR texture: ${tex}`);
    }
    logPass(`All ${requiredModels.length} Blender GLB models & ${requiredTextures.length} PBR textures loaded`);

    // Verify calibrated 20% slower v7 constants intact
    const constants = await client.eval(`window.__CTF_DEBUG.constants`);
    assert(Math.abs(constants.BASE_MOVE_SPEED - 5.71) < 0.02, `Expected BASE_MOVE_SPEED=5.71, got ${constants.BASE_MOVE_SPEED}`);
    assert(Math.abs(constants.DASH_SPEED - 13.46) < 0.02, `Expected DASH_SPEED=13.46, got ${constants.DASH_SPEED}`);
    assert(Math.abs(constants.PAINTBALL_SPEED - 18.0) < 0.02, `Expected PAINTBALL_SPEED=18.0, got ${constants.PAINTBALL_SPEED}`);
    assert(Math.abs(constants.FIGHTER_HIT_RADIUS - 0.78) < 0.02, `Expected FIGHTER_HIT_RADIUS=0.78, got ${constants.FIGHTER_HIT_RADIUS}`);
    logPass('Calibrated v7 gameplay speeds verified (5.71 / 13.46 / 18.0)');

    // Step title skirmish without per-tick render, then renderNow() once + verify non-blank WebGL canvas
    await client.eval(`(() => {
      for (let i = 0; i < 16; i++) window.__CTF_DEBUG.step(0.033, false);
    })()`);
    const desktopCanvasCheck = await checkNonBlankCanvas(client, 'Desktop 1280x720');
    logPass(`Non-blank Desktop WebGL render verified (${desktopCanvasCheck.w}x${desktopCanvasCheck.h}, ${desktopCanvasCheck.nonBlack}/81 lit, ${desktopCanvasCheck.distinctBuckets} color buckets)`);

    // Capture Screenshot 1: Title Screen (1280x720)
    await client.screenshot(path.join(SCREENSHOT_DIR, 'threejs_title.png'));
    logPass('Captured threejs_title.png (1280x720)');

    // Capture Screenshot 4: Full Diorama Overview (1280x720) — frames bases, lanterns, ruler, pencil, tape, paint pots
    await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.spawnPowerup('TWIN_SHOT', -4.5, 4.5);
      window.__CTF_DEBUG.spawnPowerup('IMMUNITY', 4.5, -4.5);
      window.__CTF_DEBUG.spawnPowerup('OBSTACLE_JUMP', 0.0, 5.8);
      for (let i = 0; i < 20; i++) window.__CTF_DEBUG.step(0.033, false);
      document.getElementById('ui-layer').style.visibility = 'hidden';
      document.getElementById('fs-btn').style.visibility = 'hidden';
      window.__CTF_DEBUG.setOverviewMode(true);
    })()`);
    await sleep(40);
    await client.screenshot(path.join(SCREENSHOT_DIR, 'threejs_overview.png'));
    logPass('Captured threejs_overview.png (1280x720)');

    // Desktop Gameplay Check & Screenshot 3 (1280x720)
    const desktopGameplay = await client.eval(`(() => {
      document.getElementById('ui-layer').style.visibility = 'visible';
      document.getElementById('fs-btn').style.visibility = 'visible';
      window.__CTF_DEBUG.setOverviewMode(false);
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(false);
      window.__CTF_DEBUG.setPlayerPos(-5.2, -3.5);
      window.__CTF_DEBUG.setEnemyPos(0, 1.2, -3.5);
      window.__CTF_DEBUG.spawnPowerup('OBSTACLE_JUMP', -2.5, -0.8);
      window.__CTF_DEBUG.setPlayerAim(1, 0, true);
      let hitSawTag = false;
      for (let i = 0; i < 24; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 1.2, -3.5);
        window.__CTF_DEBUG.step(0.033, false);
        if (document.querySelectorAll('[data-role="damage-tag"]').length > 0) {
          hitSawTag = true;
          break;
        }
      }
      const m = window.__CTF_DEBUG.getWheelMetrics();
      const mmRect = window.__CTF_DEBUG.getMinimapRect();
      const st = window.__CTF_DEBUG.getState();
      const mmCanvas = document.querySelector('[data-role="minimap"]');
      const mmCtx = mmCanvas.getContext('2d');
      const img = mmCtx.getImageData(0, 0, mmCanvas.width, mmCanvas.height).data;
      let paintedPixels = 0;
      for (let k = 3; k < img.length; k += 4) if (img[k] > 200) paintedPixels++;
      window.__CTF_DEBUG.renderNow();
      return {
        metrics: m,
        mmRect,
        paintedPixels,
        hitSawTag,
        autoAimEnabled: st.autoAimEnabled,
        autoFireEnabled: st.autoFireEnabled,
        enemyHp: st.fighters.find(f => f.team === 1).hp,
      };
    })()`);
    assert(desktopGameplay.autoAimEnabled === false && desktopGameplay.autoFireEnabled === false,
      `Desktop auto-aim/fire must be OFF! ${JSON.stringify(desktopGameplay)}`);
    assertZeroHudOverlaps(desktopGameplay.metrics, ['hpCard', 'killboard', 'statsCard', 'minimap'], 'Desktop 1280x720');
    assert(desktopGameplay.mmRect.width >= 118 && desktopGameplay.mmRect.height >= 78 && desktopGameplay.paintedPixels > 1000,
      `Desktop minimap invalid: ${JSON.stringify(desktopGameplay.mmRect)} painted=${desktopGameplay.paintedPixels}`);
    assert(desktopGameplay.hitSawTag && desktopGameplay.enemyHp < 100,
      `Desktop manual aim shot failed to land hit + damage tag: ${JSON.stringify(desktopGameplay)}`);
    await sleep(40);
    await client.screenshot(path.join(SCREENSHOT_DIR, 'threejs_gameplay_desktop.png'));
    logPass('Verified Desktop 1280x720 HUD/minimap/combat & captured threejs_gameplay_desktop.png');

    // =========================================================================
    // 2. MOBILE LANDSCAPE (932x430): >=155px Wheels, Zero Overlap Across ALL
    //    7 HUD Boxes (incl. minimap & statsCard), Pointer Events, Combat + Damage
    //    Tags + Hitmarker + Killboard, 4 Superpowers, Settings Modal & Storage
    // =========================================================================
    await client.send('Emulation.setDeviceMetricsOverride', {
      width: 932,
      height: 430,
      deviceScaleFactor: 1,
      mobile: true,
    });
    await client.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });

    await client.eval(`(() => {
      window.dispatchEvent(new Event('resize'));
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.step(0.033, false);
    })()`);

    const mobileCanvasCheck = await checkNonBlankCanvas(client, 'Mobile 932x430');
    logPass(`Non-blank Mobile 932x430 WebGL render verified (${mobileCanvasCheck.w}x${mobileCanvasCheck.h}, ${mobileCanvasCheck.nonBlack}/81 lit)`);

    // 2a. Check >= 155px wheels & zero bounding-box overlap among ALL 7 HUD boxes
    const metrics = await client.eval(`window.__CTF_DEBUG.getWheelMetrics()`);
    console.log('Mobile 932x430 HUD metrics (LARGE default):', JSON.stringify(metrics));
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

    // 2b. Synthetic Pointer Events on Move Wheel
    const moveBefore = await client.eval(`(() => {
      window.__CTF_DEBUG.setPlayerPos(-6.0, -3.5);
      const s = window.__CTF_DEBUG.getState();
      return { x: s.player.x, z: s.player.z };
    })()`);
    await client.eval(`(() => {
      const m = window.__CTF_DEBUG.getWheelMetrics().moveWheel;
      const cx = m.left + m.width / 2;
      const cy = m.top + m.height / 2;
      const target = document.elementFromPoint(cx, cy);
      if (!target) throw new Error('No element at move wheel center');
      target.dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx, clientY: cy, isPrimary: true
      }));
      window.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx + 65, clientY: cy, isPrimary: true
      }));
      for (let i = 0; i < 16; i++) window.__CTF_DEBUG.step(0.033, false);
      window.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: 11, pointerType: 'touch', clientX: cx + 65, clientY: cy, isPrimary: true
      }));
    })()`);
    const moveAfter = await client.eval(`window.__CTF_DEBUG.getState().player`);
    const movedDx = moveAfter.x - moveBefore.x;
    assert(movedDx > 1.2, `Synthetic pointer drag on Move wheel did not move player +X! dx=${movedDx.toFixed(2)}`);
    logPass(`Synthetic PointerEvent drag on Move wheel moved player (+${movedDx.toFixed(2)}m)`);

    // 2c. Synthetic Pointer Events on Aim Wheel & verify Auto-Aim/Auto-Fire OFF
    const autoAimCheck = await client.eval(`(() => {
      window.__CTF_DEBUG.setPlayerPos(-6.0, -4.0);
      window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.0);
      const m = window.__CTF_DEBUG.getWheelMetrics().aimWheel;
      const cx = m.left + m.width / 2;
      const cy = m.top + m.height / 2;
      const target = document.elementFromPoint(cx, cy);
      if (!target) throw new Error('No element at aim wheel center');
      const ang = (35 * Math.PI) / 180;
      const dx = Math.cos(ang) * 65;
      const dy = Math.sin(ang) * 65;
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
      return {
        autoAimEnabled: st.autoAimEnabled,
        autoFireEnabled: st.autoFireEnabled,
        aimDir: st.player.aimDir,
      };
    })()`);
    assert(autoAimCheck.autoAimEnabled === false && autoAimCheck.autoFireEnabled === false,
      `Auto-aim/fire must be OFF! got ${JSON.stringify(autoAimCheck)}`);
    assert(autoAimCheck.aimDir.z > 0.35,
      `Aim wheel snapped to enemy instead of manual 35deg! aimDir=${JSON.stringify(autoAimCheck.aimDir)}`);
    logPass(`Auto-aim & auto-fire OFF verified via synthetic Aim wheel drag (aimDir.z=${autoAimCheck.aimDir.z.toFixed(2)})`);

    // 2d. Manual Aim shot hits enemy, reduces HP, spawns HUD damage tag & KO increments top 6-player killboard!
    const combatResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.setPlayerPos(-5.0, -4.2);
      window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.2);
      const m = window.__CTF_DEBUG.getWheelMetrics().aimWheel;
      const cx = m.left + m.width / 2;
      const cy = m.top + m.height / 2;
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
      let reticleHitPixels = 0;
      for (let i = 0; i < 80; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 0.5, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
        const tags = document.querySelectorAll('[data-role="damage-tag"]');
        tags.forEach((el) => {
          seenTags.add(el.textContent.trim());
        });
        if (tags.length > 0 && reticleHitPixels === 0) {
          const rc = document.querySelector('.hud-reticle-canvas');
          const rctx = rc?.getContext('2d');
          if (rctx) {
            const d = rctx.getImageData(0, 0, rc.width, rc.height).data;
            for (let k = 3; k < d.length; k += 16) if (d[k] > 80) reticleHitPixels++;
          }
        }
        const st = window.__CTF_DEBUG.getState();
        const enemy = st.fighters.find(f => f.team === 1);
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
      return { hpAfterHit, koAchieved, reticleHitPixels, seenTags: Array.from(seenTags), playerTags: st.playerTags, redRoster: st.redRoster, kbText };
    })()`);
    assert(combatResult.hpAfterHit < 100, `Manual aim failed to reduce enemy HP! ${JSON.stringify(combatResult)}`);
    assert(combatResult.seenTags.some((t) => t.startsWith('-')) && combatResult.seenTags.includes('KO!'),
      `Expected HUD damage tags (hit + KO!), got ${JSON.stringify(combatResult.seenTags)}`);
    assert(combatResult.reticleHitPixels > 10, `Expected reticle hitmarker pixels on hit, got ${combatResult.reticleHitPixels}`);
    assert(combatResult.koAchieved && combatResult.playerTags >= 1 && combatResult.redRoster[0].kills >= 1,
      `KO did not increment top killboard! ${JSON.stringify(combatResult)}`);
    assert(combatResult.kbText.includes('YOU') && combatResult.kbText.includes('Pip') && combatResult.kbText.includes('Bram') &&
           combatResult.kbText.includes('Zed') && combatResult.kbText.includes('Nori') && combatResult.kbText.includes('Tuck'),
      `Top 6-player killboard missing player names: "${combatResult.kbText}"`);
    logPass(`Manual aim hit (${combatResult.seenTags.join(', ')}, hitmarker=${combatResult.reticleHitPixels}px), KO'd enemy, & updated 6-player killboard`);

    // 2e. Enemy paintballs reduce player HP when not immune
    const playerDmgResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      let minHp = 100;
      for (let i = 0; i < 100; i++) {
        window.__CTF_DEBUG.setPlayerPos(-3.0, -4.2);
        window.__CTF_DEBUG.setEnemyPos(0, 2.0, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
        const hp = window.__CTF_DEBUG.getState().player.hp;
        if (hp < minHp) {
          minHp = hp;
          break;
        }
      }
      return { minHp };
    })()`);
    assert(playerDmgResult.minHp < 100, `Enemy AI paintballs failed to reduce player HP! minHp=${playerDmgResult.minHp}`);
    logPass(`Enemy paintball reduced player HP (100 -> ${playerDmgResult.minHp})`);

    // 2f. All 4 Superpowers (IMMUNITY, TWIN_SHOT, OBSTACLE_JUMP incl. JUMP!, TURBO)
    const immResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      for (let i = 0; i < 42; i++) {
        window.__CTF_DEBUG.setPlayerPos(-16.0, -9.0);
        window.__CTF_DEBUG.step(0.033, false);
      }
      window.__CTF_DEBUG.applyPlayerPowerup('IMMUNITY');
      const initTimer = window.__CTF_DEBUG.getState().player.powerupTimer;
      const hpBefore = window.__CTF_DEBUG.getState().player.hp;
      for (let i = 0; i < 42; i++) {
        window.__CTF_DEBUG.setPlayerPos(-3.0, -4.2);
        window.__CTF_DEBUG.setEnemyPos(0, 2.0, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
      }
      const st = window.__CTF_DEBUG.getState();
      return { initTimer, hpBefore, hpAfter: st.player.hp };
    })()`);
    assert(Math.abs(immResult.initTimer - 5.0) < 0.15, `IMMUNITY duration should be 5.0s, got ${immResult.initTimer}`);
    assert(immResult.hpAfter === immResult.hpBefore, `IMMUNITY failed to block enemy paintballs! ${immResult.hpBefore} -> ${immResult.hpAfter}`);
    logPass(`Superpower 1/4 IMMUNITY (5.0s) blocked all enemy damage (HP stayed ${immResult.hpAfter})`);

    const twinResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setPlayerPos(-4.0, -4.2);
      window.__CTF_DEBUG.setEnemyPos(0, 1.5, -4.2);
      window.__CTF_DEBUG.step(0.02, false);
      const beforeProj = window.__CTF_DEBUG.getState().activeProjectiles;
      window.__CTF_DEBUG.applyPlayerPowerup('TWIN_SHOT');
      window.__CTF_DEBUG.setPlayerAim(1, 0, true);
      window.__CTF_DEBUG.step(0.02, false);
      const afterProj = window.__CTF_DEBUG.getState().activeProjectiles;
      window.__CTF_DEBUG.setPlayerAim(1, 0, false);
      let minEnemyHp = 100;
      for (let i = 0; i < 20; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 1.5, -4.2);
        window.__CTF_DEBUG.step(0.033, false);
        const enemy = window.__CTF_DEBUG.getState().fighters.find(f => f.team === 1);
        minEnemyHp = Math.min(minEnemyHp, enemy.hp);
      }
      return { deltaProj: afterProj - beforeProj, minEnemyHp };
    })()`);
    assert(twinResult.deltaProj >= 2, `TWIN_SHOT did not spawn 2 paintballs! deltaProj=${twinResult.deltaProj}`);
    assert(twinResult.minEnemyHp <= 65, `TWIN_SHOT did not deal ~36 dmg! enemyHp=${twinResult.minEnemyHp}`);
    logPass(`Superpower 2/4 TWIN_SHOT fired ${twinResult.deltaProj} parallel paintballs (enemy HP 100 -> ${twinResult.minEnemyHp})`);

    const jumpResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.applyPlayerPowerup('OBSTACLE_JUMP');
      window.__CTF_DEBUG.setPlayerPos(-2.6, 0.0);
      window.__CTF_DEBUG.setPlayerAim(1, 0, false);
      window.__CTF_DEBUG.step(0.02, false);
      const dashBtnText = document.querySelector('.dash-btn')?.textContent?.trim() || '';
      window.__CTF_DEBUG.triggerDash();
      let peakY = 0;
      for (let i = 0; i < 26; i++) {
        window.__CTF_DEBUG.step(0.033, false);
        const p = window.__CTF_DEBUG.getState().player;
        peakY = Math.max(peakY, p.jumpHeight, p.y);
      }
      const endP = window.__CTF_DEBUG.getState().player;
      return { dashBtnText, peakY, endX: endP.x, endY: endP.y, isJumping: endP.isJumping };
    })()`);
    assert(jumpResult.dashBtnText.includes('JUMP!'), `DASH button did not change to JUMP! got "${jumpResult.dashBtnText}"`);
    assert(jumpResult.peakY >= 2.2, `OBSTACLE_JUMP did not soar >=2.2m! peakY=${jumpResult.peakY.toFixed(2)}`);
    assert(jumpResult.endX > 1.2 && Math.abs(jumpResult.endY) < 0.05 && !jumpResult.isJumping,
      `OBSTACLE_JUMP failed to cross Center Monument & land! ${JSON.stringify(jumpResult)}`);
    logPass(`Superpower 3/4 OBSTACLE_JUMP soared (peakY=${jumpResult.peakY.toFixed(2)}m, landed x=${jumpResult.endX.toFixed(2)}m, btn="${jumpResult.dashBtnText}")`);

    const turboResult = await client.eval(`(() => {
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.applyPlayerPowerup('TURBO');
      window.__CTF_DEBUG.step(0.02, false);
      const st = window.__CTF_DEBUG.getState();
      const bannerText = document.querySelector('.powerup-pill')?.textContent?.trim() || '';
      return { activePowerup: st.player.activePowerup, timer: st.player.powerupTimer, bannerText };
    })()`);
    assert(turboResult.timer > 6.0 && turboResult.bannerText.toUpperCase().includes('TURBO'),
      `TURBO superpower failed to activate! ${JSON.stringify(turboResult)}`);
    logPass(`Superpower 4/4 TURBO verified (timer=${turboResult.timer.toFixed(2)}s, pill="${turboResult.bannerText}")`);

    // 2g. Settings Modal (Pause + Title), Wheel Size (XL > LARGE > COMPACT), Zero Overlap in XL, & localStorage Persistence
    const wheelSizes = await client.eval(`(() => {
      const clickPause = () => document.querySelector('[aria-label="Pause Match"]').click();
      const clickResume = () => {
        const btns = Array.from(document.querySelectorAll('.pause-card button'));
        btns.find(b => b.textContent.trim() === 'RESUME').click();
      };
      const setSizeViaModal = (val) => {
        clickPause();
        document.querySelector('[data-role="pause-settings-btn"]').click();
        const dlg = document.querySelector('[data-role="settings-modal"]');
        if (!dlg || !dlg.open) throw new Error('Settings modal did not open from Pause');
        dlg.querySelector(\`[data-setting="wheelSize"][data-value="\${val}"]\`).click();
        dlg.querySelector('[data-role="settings-done"]').click();
        clickResume();
        window.__CTF_DEBUG.step(0.016, false);
        return window.__CTF_DEBUG.getWheelMetrics();
      };
      const xl = setSizeViaModal('xl');
      const compact = setSizeViaModal('compact');
      const large = setSizeViaModal('large');

      // Now persist XL + 1.3x + eco to test localStorage across reload
      clickPause();
      document.querySelector('[data-role="pause-settings-btn"]').click();
      const dlg = document.querySelector('[data-role="settings-modal"]');
      dlg.querySelector('[data-setting="wheelSize"][data-value="xl"]').click();
      dlg.querySelector('[data-setting="aimSensitivity"][data-value="1.3"]').click();
      dlg.querySelector('[data-setting="graphics"][data-value="eco"]').click();
      dlg.querySelector('[data-role="settings-done"]').click();
      const storedRaw = window.localStorage.getItem('ctf_papercraft_settings_v8');
      return { xl, large, compact, storedRaw };
    })()`);

    assert(wheelSizes.xl.moveWheel.width > wheelSizes.large.moveWheel.width &&
           wheelSizes.large.moveWheel.width > wheelSizes.compact.moveWheel.width,
      `Expected Move wheel XL > LARGE > COMPACT, got xl=${wheelSizes.xl.moveWheel.width}, large=${wheelSizes.large.moveWheel.width}, compact=${wheelSizes.compact.moveWheel.width}`);
    assert(wheelSizes.xl.aimWheel.width > wheelSizes.large.aimWheel.width &&
           wheelSizes.large.aimWheel.width > wheelSizes.compact.aimWheel.width,
      `Expected Aim wheel XL > LARGE > COMPACT, got xl=${wheelSizes.xl.aimWheel.width}, large=${wheelSizes.large.aimWheel.width}, compact=${wheelSizes.compact.aimWheel.width}`);
    assertZeroHudOverlaps(
      wheelSizes.xl,
      ['moveWheel', 'aimWheel', 'dashBtn', 'hpCard', 'killboard', 'statsCard', 'minimap'],
      'Mobile 932x430 (XL)'
    );
    assert(wheelSizes.xl.moveWheel.top - wheelSizes.xl.minimap.bottom >= 20,
      `XL preset minimap clearance < 20px (${(wheelSizes.xl.moveWheel.top - wheelSizes.xl.minimap.bottom).toFixed(1)}px)`);
    const storedObj = JSON.parse(wheelSizes.storedRaw || '{}');
    assert(storedObj.wheelSize === 'xl' && Math.abs(storedObj.aimSensitivity - 1.3) < 0.01 && storedObj.graphics === 'eco',
      `localStorage ctf_papercraft_settings_v8 did not persist expected values: ${wheelSizes.storedRaw}`);
    logPass(`Settings modal tested: XL (${Math.round(wheelSizes.xl.moveWheel.width)}px) > LARGE (${Math.round(wheelSizes.large.moveWheel.width)}px) > COMPACT (${Math.round(wheelSizes.compact.moveWheel.width)}px), 0 XL overlap`);

    // Reload page to verify true localStorage persistence across reload, plus Title Settings button!
    await client.send('Page.reload', { ignoreCache: true });
    await waitForGameReady(client);
    const persistedAfterReload = await client.eval(`(() => {
      const s = window.__CTF_DEBUG.getSettings();
      // Open Settings from Title button and restore defaults for showcase screenshot
      document.querySelector('[data-role="settings-btn"]').click();
      const dlg = document.querySelector('[data-role="settings-modal"]');
      if (!dlg || !dlg.open) throw new Error('Settings modal did not open from Title button');
      dlg.querySelector('[data-setting="wheelSize"][data-value="large"]').click();
      dlg.querySelector('[data-setting="aimSensitivity"][data-value="1.0"]').click();
      dlg.querySelector('[data-setting="minimap"][data-value="true"]').click();
      dlg.querySelector('[data-setting="haptics"][data-value="true"]').click();
      dlg.querySelector('[data-setting="graphics"][data-value="high"]').click();
      dlg.querySelector('[data-role="settings-done"]').click();
      return {
        beforeRestore: s,
        afterRestore: window.__CTF_DEBUG.getSettings(),
        rawAfterRestore: window.localStorage.getItem('ctf_papercraft_settings_v8'),
      };
    })()`);
    assert(persistedAfterReload.beforeRestore.wheelSize === 'xl' &&
           Math.abs(persistedAfterReload.beforeRestore.aimSensitivity - 1.3) < 0.01 &&
           persistedAfterReload.beforeRestore.graphics === 'eco',
      `Settings did not survive page reload! ${JSON.stringify(persistedAfterReload.beforeRestore)}`);
    assert(persistedAfterReload.afterRestore.wheelSize === 'large' &&
           persistedAfterReload.afterRestore.graphics === 'high',
      `Failed to restore default LARGE/high settings on Title modal`);
    logPass('Settings persistence across reload verified via localStorage (ctf_papercraft_settings_v8) & Title Settings modal');

    // =========================================================================
    // 3. CAPTURE SHOWCASE MOBILE LANDSCAPE SCREENSHOT (932x430)
    //    Shows BIG wheels + minimap + top 6-player killboard + manual aim laser
    //    + floating damage tag + active TWIN_SHOT superpower!
    // =========================================================================
    await client.eval(`(() => {
      window.dispatchEvent(new Event('resize'));
      window.__CTF_DEBUG.startMatch();
      window.__CTF_DEBUG.setTouchControls(true);
      window.__CTF_DEBUG.setPlayerPos(-5.2, -3.2);
      window.__CTF_DEBUG.setEnemyPos(0, 0.8, -3.2);
      window.__CTF_DEBUG.spawnPowerup('OBSTACLE_JUMP', -2.2, -0.4);
      window.__CTF_DEBUG.spawnPowerup('IMMUNITY', -6.8, 1.4);
      window.__CTF_DEBUG.setPlayerAim(1, 0, true);
      for (let i = 0; i < 24; i++) {
        window.__CTF_DEBUG.setEnemyPos(0, 0.8, -3.2);
        window.__CTF_DEBUG.step(0.033, false);
        if (document.querySelectorAll('[data-role="damage-tag"]').length > 0) {
          break;
        }
      }
      window.__CTF_DEBUG.applyPlayerPowerup('TWIN_SHOT');
      window.__CTF_DEBUG.setEnemyPos(1, 0.4, -2.5);
      window.__CTF_DEBUG.setPlayerAim(5.6, 0.7, true);
      for (let i = 0; i < 5; i++) {
        window.__CTF_DEBUG.step(0.033, false);
      }
      window.__CTF_DEBUG.renderNow();
    })()`);
    await sleep(40);
    await client.screenshot(path.join(SCREENSHOT_DIR, 'threejs_gameplay_mobile.png'));
    logPass('Captured threejs_gameplay_mobile.png (932x430)');

    // =========================================================================
    // 4. ZERO ERRORS & ZERO 404s ASSERTION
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

    console.log('\n=== ALL THREE.JS + BLENDER v8 CHECKS PASSED (0 console errors, 0 page errors, 0 404s) ===');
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

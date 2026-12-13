import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const webRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(webRoot, '..');
const publicDir = path.join(webRoot, 'public');

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function purgeImportFiles(dir) {
  if (!fs.existsSync(dir)) return;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      purgeImportFiles(full);
    } else if (entry.name.endsWith('.import')) {
      fs.unlinkSync(full);
    }
  }
}

purgeImportFiles(publicDir);

function copyFiltered(srcDir, dstDir, ext) {
  if (!fs.existsSync(srcDir)) return 0;
  ensureDir(dstDir);
  let count = 0;
  for (const entry of fs.readdirSync(srcDir)) {
    if (!entry.toLowerCase().endsWith(ext)) continue;
    const src = path.join(srcDir, entry);
    const dst = path.join(dstDir, entry);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dst);
      count++;
    }
  }
  return count;
}

function copySingle(srcPath, dstPath) {
  if (!fs.existsSync(srcPath)) return false;
  ensureDir(path.dirname(dstPath));
  fs.copyFileSync(srcPath, dstPath);
  return true;
}

const modelsCount = copyFiltered(
  path.join(repoRoot, 'assets', 'models'),
  path.join(publicDir, 'assets', 'models'),
  '.glb'
);
const texturesCount = copyFiltered(
  path.join(repoRoot, 'assets', 'textures'),
  path.join(publicDir, 'assets', 'textures'),
  '.png'
);
const audioCount = copyFiltered(
  path.join(repoRoot, 'assets', 'audio'),
  path.join(publicDir, 'assets', 'audio'),
  '.wav'
);
const fontsCount = copyFiltered(
  path.join(repoRoot, 'assets', 'fonts'),
  path.join(publicDir, 'assets', 'fonts'),
  '.ttf'
);

copySingle(path.join(repoRoot, 'assets', 'icon.png'), path.join(publicDir, 'assets', 'icon.png'));
copySingle(path.join(repoRoot, 'web', 'icon-192.png'), path.join(publicDir, 'icon-192.png'));
copySingle(path.join(repoRoot, 'web', 'apple-touch-icon.png'), path.join(publicDir, 'apple-touch-icon.png'));

// Write an asset manifest JSON so optional props/textures (like prop_craft_ruler.glb & paper_roughness.png)
// are discovered cleanly without 404 console errors!
const modelsList = fs.existsSync(path.join(publicDir, 'assets', 'models'))
  ? fs.readdirSync(path.join(publicDir, 'assets', 'models')).filter((f) => f.endsWith('.glb')).sort()
  : [];
const texturesList = fs.existsSync(path.join(publicDir, 'assets', 'textures'))
  ? fs.readdirSync(path.join(publicDir, 'assets', 'textures')).filter((f) => f.endsWith('.png')).sort()
  : [];

fs.writeFileSync(
  path.join(publicDir, 'assets', 'manifest.json'),
  JSON.stringify({ models: modelsList, textures: texturesList }, null, 2) + '\n'
);

console.log(
  `[sync-assets] Synced ${modelsCount} .glb models, ${texturesCount} .png textures, ${audioCount} .wav audio, ${fontsCount} .ttf fonts.`
);

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');

const FILES = ['index.html', 'styles.css', 'game.js'];
const DIRS = ['icons'];

fs.rmSync(DIST, { recursive: true, force: true });
fs.mkdirSync(DIST, { recursive: true });

for (const file of FILES) {
  const src = path.join(ROOT, file);
  const dest = path.join(DIST, file);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing required build file: ${file}`);
  }
  fs.copyFileSync(src, dest);
}

for (const dir of DIRS) {
  const srcDir = path.join(ROOT, dir);
  const destDir = path.join(DIST, dir);
  if (!fs.existsSync(srcDir)) {
    throw new Error(`Missing required asset directory: ${dir}`);
  }
  fs.cpSync(srcDir, destDir, { recursive: true });
}

// Verify all local asset references in index.html exist in dist/
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
const assetMatches = [...html.matchAll(/(?:href|src)=["'](\/[^"']+)["']/g)];
for (const match of assetMatches) {
  const relPath = match[1].replace(/^\/+/, '');
  const target = path.join(DIST, relPath);
  if (!fs.existsSync(target)) {
    throw new Error(`Broken asset reference in index.html: ${match[1]}`);
  }
}

console.log(`Production build complete -> dist/ (${FILES.length} root files + ${DIRS.length} asset directory verified)`);

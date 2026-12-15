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

// Verify all build outputs and local asset references in dist/index.html
const html = fs.readFileSync(path.join(DIST, 'index.html'), 'utf8');
if (!html.includes('<div class="app"') || !html.includes('href="/styles.css"') || !html.includes('src="/game.js"')) {
  throw new Error('dist/index.html is missing required application entry markup or root asset links');
}

for (const file of FILES) {
  const stat = fs.statSync(path.join(DIST, file));
  if (stat.size === 0) {
    throw new Error(`Built file is empty: dist/${file}`);
  }
}

const iconFiles = fs.readdirSync(path.join(DIST, 'icons'));
if (iconFiles.length === 0) {
  throw new Error('dist/icons/ contains no icon assets');
}
for (const icon of iconFiles) {
  const stat = fs.statSync(path.join(DIST, 'icons', icon));
  if (stat.size === 0) {
    throw new Error(`Icon asset is empty: dist/icons/${icon}`);
  }
}

const assetMatches = [...html.matchAll(/(?:href|src)=["'](\/[^"']+)["']/g)];
for (const match of assetMatches) {
  const relPath = match[1].replace(/^\/+/, '');
  const target = path.join(DIST, relPath);
  if (!fs.existsSync(target)) {
    throw new Error(`Broken asset reference in index.html: ${match[1]}`);
  }
}

console.log(`Production build complete -> dist/ (${FILES.length} root files + ${iconFiles.length} icons verified)`);

const path = require('path');
const express = require('express');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';
const ROOT = __dirname;

app.use((req, res, next) => {
  const blocked = ['/server.js', '/package.json', '/package-lock.json', '/bun.lock', '/vercel.json', '/README.md', '/LICENSE'];
  const baseName = path.posix.basename(req.path);
  if (blocked.includes(req.path) || baseName.startsWith('.') || req.path.startsWith('/scripts/') || req.path.startsWith('/dist/')) {
    return res.status(404).end();
  }
  next();
});

app.use(express.static(ROOT, {
  index: 'index.html'
}));

app.get('*', (_req, res) => {
  res.sendFile(path.join(ROOT, 'index.html'));
});

app.listen(PORT, HOST, () => {
  console.log(`Server listening on http://${HOST}:${PORT}`);
});

#!/usr/bin/env node
/**
 * Node-GEngine — Server
 *
 * A dependency-free static + API server built on Node's built-in `http` module.
 * It serves the editor, the hosted game "player", and a small REST API for
 * saving / loading projects on disk.
 *
 * The desktop app (electron/main.js) embeds this server in-process via
 * `start()` and shows the editor in a native window. It can also run
 * headless for development / self-hosting:
 *
 * Run with:  node server.js   (or `npm run serve`)
 * Env:       PORT (default 8080), HOST (default 0.0.0.0),
 *            GENGINE_DATA_DIR (override where projects are stored)
 */
const http = require('node:http');
const fs = require('node:fs').promises;
const fsSync = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');

const PUBLIC_DIR = path.join(__dirname, 'public');
const EXAMPLES_DIR = path.join(__dirname, 'examples');

// Resolve a writable data directory.
//  - GENGINE_DATA_DIR always wins. The desktop app (electron/main.js) sets it
//    to the OS per-user app-data folder before loading this module.
//  - Plain `node server.js` keeps data next to the source (./data) when that
//    is writable (e.g. a git checkout), otherwise falls back to a per-user dir
//    (e.g. a global npm install into a root-owned prefix).
function userDataDir() {
  return process.platform === 'win32'
    ? path.join(process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming'), 'Node-GEngine')
    : process.platform === 'darwin'
      ? path.join(os.homedir(), 'Library', 'Application Support', 'Node-GEngine')
      : path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local', 'share'), 'node-gengine');
}

function resolveDataDir() {
  if (process.env.GENGINE_DATA_DIR) return process.env.GENGINE_DATA_DIR;
  for (const dir of [path.join(__dirname, 'data'), userDataDir()]) {
    try {
      fsSync.mkdirSync(dir, { recursive: true });
      // Probe writability (the dir may exist on a read-only mount).
      const probe = path.join(dir, '.write-probe');
      fsSync.writeFileSync(probe, '');
      fsSync.unlinkSync(probe);
      return dir;
    } catch {
      /* not writable — try the next candidate */
    }
  }
  return userDataDir();
}
const DATA_DIR = resolveDataDir();
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');

const PORT = Number(process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.map': 'application/json'
};

function send(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    ...headers
  });
  res.end(body);
}

function sendJSON(res, status, obj) {
  send(res, status, JSON.stringify(obj, null, 2), {
    'Content-Type': 'application/json; charset=utf-8'
  });
}

async function ensureDirs() {
  await fs.mkdir(PROJECTS_DIR, { recursive: true });
  await seedExamples();
}

// Copy any project JSON from ./examples into the data store on first boot so
// that demos (e.g. /play/demo) are immediately available.
async function seedExamples() {
  try {
    const files = await fs.readdir(EXAMPLES_DIR);
    for (const f of files) {
      if (!f.endsWith('.json')) continue;
      const id = f.replace(/\.json$/, '');
      const dest = path.join(PROJECTS_DIR, `${id}.json`);
      try {
        await fs.access(dest);
        continue; // already present
      } catch {
        const raw = await fs.readFile(path.join(EXAMPLES_DIR, f), 'utf8');
        await fs.writeFile(dest, raw);
      }
    }
  } catch {
    /* no examples dir — optional */
  }
}

async function readBody(req, limit = 5 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    let data = '';
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

function safeName(name) {
  return /^[a-zA-Z0-9_-]{1,64}$/.test(name);
}

async function serveStatic(req, res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel === '/' || rel === '') rel = '/index.html';
  if (rel.endsWith('/')) rel += 'index.html';

  const filePath = path.normalize(path.join(PUBLIC_DIR, rel));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    return send(res, 403, 'Forbidden');
  }
  try {
    const stat = await fs.stat(filePath);
    if (stat.isDirectory()) {
      return serveStatic(req, res, path.join(rel, 'index.html'));
    }
    const ext = path.extname(filePath).toLowerCase();
    const data = await fs.readFile(filePath);
    send(res, 200, data, {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-cache'
    });
  } catch {
    try {
      const html = await fs.readFile(path.join(PUBLIC_DIR, 'index.html'));
      send(res, 200, html, { 'Content-Type': MIME['.html'] });
    } catch {
      send(res, 404, 'Not Found');
    }
  }
}

async function handleApi(req, res, url) {
  const parts = url.pathname.split('/').filter(Boolean);
  if (parts[1] === 'health') return sendJSON(res, 200, { ok: true });

  if (parts[1] === 'projects') {
    const id = parts[2];
    if (req.method === 'OPTIONS') return send(res, 204, '');

    if (!id) {
      if (req.method === 'GET') {
        const files = await fs.readdir(PROJECTS_DIR);
        const list = [];
        for (const f of files) {
          if (!f.endsWith('.json')) continue;
          try {
            const raw = await fs.readFile(path.join(PROJECTS_DIR, f), 'utf8');
            const p = JSON.parse(raw);
            list.push({ id: p.id, name: p.name, updatedAt: p.updatedAt || null });
          } catch {
            /* ignore corrupt */
          }
        }
        return sendJSON(res, 200, { projects: list });
      }
      if (req.method === 'POST') {
        const body = await readBody(req);
        let proj;
        try { proj = JSON.parse(body); } catch { return sendJSON(res, 400, { error: 'Invalid JSON' }); }
        if (!proj.id) proj.id = crypto.randomUUID();
        proj.updatedAt = new Date().toISOString();
        await fs.writeFile(path.join(PROJECTS_DIR, `${proj.id}.json`), JSON.stringify(proj, null, 2));
        return sendJSON(res, 201, proj);
      }
      return sendJSON(res, 405, { error: 'Method not allowed' });
    }

    if (!safeName(id)) return sendJSON(res, 400, { error: 'Bad id' });

    if (req.method === 'GET') {
      try {
        const raw = await fs.readFile(path.join(PROJECTS_DIR, `${id}.json`), 'utf8');
        return send(res, 200, raw, { 'Content-Type': 'application/json; charset=utf-8' });
      } catch { return sendJSON(res, 404, { error: 'Project not found' }); }
    }
    if (req.method === 'PUT' || req.method === 'POST') {
      const body = await readBody(req);
      let proj;
      try { proj = JSON.parse(body); } catch { return sendJSON(res, 400, { error: 'Invalid JSON' }); }
      proj.id = id;
      proj.updatedAt = new Date().toISOString();
      await fs.writeFile(path.join(PROJECTS_DIR, `${id}.json`), JSON.stringify(proj, null, 2));
      return sendJSON(res, 200, proj);
    }
    if (req.method === 'DELETE') {
      try { await fs.unlink(path.join(PROJECTS_DIR, `${id}.json`)); } catch { /* ignore */ }
      return sendJSON(res, 200, { ok: true });
    }
    return sendJSON(res, 405, { error: 'Method not allowed' });
  }

  // Serve the full engine bundle (the same all.js build.mjs produces), so
  // HTML export includes every module (animation, graph, ...).
  if (parts[1] === 'engine') {
    try {
      const engineSrc = await fs.readFile(path.join(PUBLIC_DIR, 'js', 'engine', 'all.js'), 'utf8');
      return send(res, 200, engineSrc, { 'Content-Type': 'text/javascript; charset=utf-8' });
    } catch (e) {
      return sendJSON(res, 500, { error: String(e) });
    }
  }

  return sendJSON(res, 404, { error: 'Unknown API route' });
}

function escapeHtml(s) {
  return String(s || '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])
  );
}

async function buildPlayer(id) {
  const raw = await fs.readFile(path.join(PROJECTS_DIR, `${id}.json`), 'utf8');
  const project = JSON.parse(raw);
  const engineSrc = await fs.readFile(path.join(PUBLIC_DIR, 'js', 'engine', 'all.js'), 'utf8');
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${escapeHtml(project.name || 'Game')} — Node-GEngine</title>
<style>
  html,body{margin:0;height:100%;background:#0b0f17;display:flex;align-items:center;justify-content:center;font-family:system-ui,sans-serif;}
  #wrap{box-shadow:0 10px 40px rgba(0,0,0,.5);border-radius:10px;overflow:hidden;}
  canvas{display:block;background:#000;}
  #hud{position:fixed;top:10px;left:10px;color:#9fb3c8;font-size:12px;}
</style>
</head>
<body>
<div id="wrap"><canvas id="game"></canvas></div>
<div id="hud">${escapeHtml(project.name || 'Game')} · Node-GEngine</div>
<script>
window.__GAME_PROJECT__ = ${JSON.stringify(project)};
</script>
<script>${engineSrc}</script>
<script>
const engine = new GEngine(window.__GAME_PROJECT__, document.getElementById('game'));
engine.start();
</script>
</body>
</html>`;
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    if (url.pathname.startsWith('/play/')) {
      const id = url.pathname.split('/')[2];
      try {
        const html = await buildPlayer(id);
        return send(res, 200, html, { 'Content-Type': MIME['.html'] });
      } catch {
        return send(res, 404, 'Project not found', { 'Content-Type': 'text/plain' });
      }
    }
    return await serveStatic(req, res, url.pathname);
  } catch (err) {
    console.error('Server error:', err);
    sendJSON(res, 500, { error: String(err) });
  }
});

/**
 * Start the server. Resolves with `{ server, url, port }` once listening.
 * Pass `port: 0` to let the OS pick a free port (used by the desktop app).
 */
async function start({ port = PORT, host = HOST } = {}) {
  await ensureDirs();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => {
      server.off('error', reject);
      resolve();
    });
  });
  const actual = server.address().port;
  const shownHost = host === '0.0.0.0' || host === '::' ? 'localhost' : host;
  return { server, port: actual, url: `http://${shownHost}:${actual}` };
}

module.exports = { start, server, DATA_DIR, PROJECTS_DIR };

if (require.main === module) {
  start()
    .then(({ url }) => console.log(`Node-GEngine running at ${url}`))
    .catch((err) => {
      console.error('Failed to start Node-GEngine:', err.message);
      process.exit(1);
    });
}

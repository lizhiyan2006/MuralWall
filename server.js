import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(ROOT, 'public');
const DISPLAY_SCRIPT = path.join(ROOT, 'scripts', 'get-displays.ps1');
const HOST = '127.0.0.1';
const BASE_PORT = Number(process.env.PORT) || 4173;
const OPEN_BROWSER = process.argv.includes('--open');

const MIME = new Map([
  ['.html', 'text/html; charset=utf-8'],
  ['.css', 'text/css; charset=utf-8'],
  ['.js', 'text/javascript; charset=utf-8'],
  ['.mjs', 'text/javascript; charset=utf-8'],
  ['.json', 'application/json; charset=utf-8'],
  ['.svg', 'image/svg+xml'],
  ['.png', 'image/png'],
  ['.jpg', 'image/jpeg'],
  ['.jpeg', 'image/jpeg'],
  ['.webp', 'image/webp'],
  ['.ico', 'image/x-icon'],
  ['.woff2', 'font/woff2'],
  ['.txt', 'text/plain; charset=utf-8']
]);

const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': [
    "default-src 'self'",
    "img-src 'self' blob: data:",
    "style-src 'self' 'unsafe-inline'",
    "script-src 'self'",
    "connect-src 'self'",
    "font-src 'self' data:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ')
};

let displayCache = null;
let displayPending = null;

function powershellCandidates() {
  const systemRoot = process.env.SystemRoot || process.env.windir || 'C:\\Windows';
  return [
    process.env.MURAL_PWSH,
    process.env.PWSH_PATH,
    'pwsh.exe',
    'pwsh',
    path.join(systemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe'),
    'powershell.exe'
  ].filter(Boolean);
}

function runPowerShell(script) {
  return new Promise((resolve, reject) => {
    const candidates = powershellCandidates();
    let index = 0;
    const tryNext = () => {
      if (index >= candidates.length) {
        reject(new Error('PowerShell is not available on this system.'));
        return;
      }
      const exe = candidates[index++];
      execFile(
        exe,
        ['-NoLogo', '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', script],
        { timeout: 15000, windowsHide: true, encoding: 'utf8', maxBuffer: 1024 * 1024 * 4 },
        (error, stdout, stderr) => {
          if (error && error.code === 'ENOENT') {
            tryNext();
            return;
          }
          if (error) {
            reject(new Error((stderr || stdout || error.message || 'Display query failed').trim()));
            return;
          }
          resolve(String(stdout || '').trim());
        }
      );
    };
    tryNext();
  });
}

async function readDisplays({ force = false } = {}) {
  const now = Date.now();
  if (!force && displayCache && now - displayCache.time < 15000) return displayCache.data;
  if (displayPending) return displayPending;

  displayPending = (async () => {
    if (process.platform !== 'win32') {
      return {
        ok: false,
        platform: process.platform,
        error: 'Automatic display detection is currently available on Windows.',
        code: 'UNSUPPORTED_PLATFORM',
        monitors: []
      };
    }
    const raw = await runPowerShell(DISPLAY_SCRIPT);
    const lines = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
    let parsed = null;
    for (let i = lines.length - 1; i >= 0; i -= 1) {
      try {
        parsed = JSON.parse(lines[i]);
        break;
      } catch {
        // PowerShell can prepend non-JSON warnings. Keep looking.
      }
    }
    if (!parsed) throw new Error('Display reader returned an unreadable response.');
    if (!parsed.ok) throw new Error(parsed.error || 'Display reader failed.');
    parsed.monitors = Array.isArray(parsed.monitors) ? parsed.monitors : [];
    parsed.count = parsed.monitors.length;
    parsed.readAt = new Date().toISOString();
    displayCache = { time: Date.now(), data: parsed };
    return parsed;
  })();

  try {
    return await displayPending;
  } finally {
    displayPending = null;
  }
}

function sendJson(res, status, value) {
  const body = Buffer.from(JSON.stringify(value), 'utf8');
  res.writeHead(status, {
    ...securityHeaders,
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': body.length,
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

async function serveStatic(req, res, pathname) {
  let relative = pathname === '/' ? '/index.html' : pathname;
  try {
    relative = decodeURIComponent(relative);
  } catch {
    res.writeHead(400, securityHeaders);
    res.end('Bad request');
    return;
  }
  const filePath = path.resolve(PUBLIC_DIR, `.${relative}`);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403, securityHeaders);
    res.end('Forbidden');
    return;
  }
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    res.writeHead(404, { ...securityHeaders, 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Not found');
    return;
  }
  if (!stat.isFile()) {
    res.writeHead(404, securityHeaders);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  const isHtml = ext === '.html';
  const headers = {
    ...securityHeaders,
    'Content-Type': MIME.get(ext) || 'application/octet-stream',
    'Content-Length': stat.size,
    'Cache-Control': isHtml ? 'no-store' : 'no-cache'
  };
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, securityHeaders);
    res.end();
    return;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    sendJson(res, 405, { ok: false, error: 'Method not allowed' });
    return;
  }

  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || HOST}`);
  } catch {
    sendJson(res, 400, { ok: false, error: 'Bad request' });
    return;
  }

  if (url.pathname === '/api/health') {
    sendJson(res, 200, { ok: true, app: 'mural', version: '1.0.0', platform: process.platform });
    return;
  }

  if (url.pathname === '/api/displays') {
    try {
      const data = await readDisplays({ force: url.searchParams.get('refresh') === '1' });
      sendJson(res, 200, data);
    } catch (error) {
      sendJson(res, 502, {
        ok: false,
        error: error.message || 'Failed to read connected displays.',
        code: 'DISPLAY_READ_FAILED',
        monitors: []
      });
    }
    return;
  }

  if (url.pathname.startsWith('/api/')) {
    sendJson(res, 404, { ok: false, error: 'Unknown endpoint' });
    return;
  }

  await serveStatic(req, res, url.pathname);
});

async function listen(port, attempts = 0) {
  try {
    await new Promise((resolve, reject) => {
      const onError = (error) => {
        server.off('listening', onListening);
        reject(error);
      };
      const onListening = () => {
        server.off('error', onError);
        resolve();
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, HOST);
    });
    const url = `http://${HOST}:${port}`;
    console.log(`\n  MURAL / 幕界  ${url}\n  Press Ctrl+C to stop.\n`);
    if (OPEN_BROWSER) openBrowser(url);
  } catch (error) {
    if (error.code === 'EADDRINUSE' && attempts < 12) {
      await listen(port + 1, attempts + 1);
    } else {
      throw error;
    }
  }
}

function openBrowser(url) {
  const platform = process.platform;
  const command = platform === 'win32' ? 'cmd' : platform === 'darwin' ? 'open' : 'xdg-open';
  const args = platform === 'win32' ? ['/c', 'start', '', url] : [url];
  execFile(command, args, { windowsHide: true }, () => {});
}

listen(BASE_PORT).catch((error) => {
  console.error('MURAL failed to start:', error);
  process.exitCode = 1;
});

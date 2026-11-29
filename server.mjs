// 정적 웹 서버 + 매일 07:00 (KST) 자동 갱신 스케줄러
// 사용법: node server.mjs            → 서버 + 스케줄러
//         node server.mjs --no-schedule → 서버만
// 환경변수: PORT (기본 8080), UPDATE_HOUR (기본 7), UPDATE_MINUTE (기본 0)
import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC = path.join(ROOT, 'public');
const PORT = +(process.env.PORT || 8080);
const HOUR = +(process.env.UPDATE_HOUR ?? 7);
const MINUTE = +(process.env.UPDATE_MINUTE ?? 0);
const SCHEDULE = !process.argv.includes('--no-schedule');

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/healthz') { res.writeHead(200).end('ok'); return; }
    let p = decodeURIComponent(url.pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.normalize(path.join(PUBLIC, p));
    if (!file.startsWith(PUBLIC + path.sep)) { res.writeHead(403).end(); return; }
    const body = await fs.readFile(file);
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': p.startsWith('/data/') ? 'no-cache' : 'public, max-age=300' });
    res.end(body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Not found');
  }
});
server.listen(PORT, () => console.log(`[server] http://localhost:${PORT}`));

let running = false;
function runUpdate() {
  if (running) return;
  running = true;
  console.log(`[update] 시작 ${new Date().toISOString()}`);
  const child = spawn(process.execPath, [path.join(ROOT, 'scripts', 'update.mjs')], { cwd: ROOT, stdio: 'inherit' });
  child.on('exit', code => { running = false; console.log(`[update] 종료 (code ${code})`); });
}

// 다음 07:00 KST 까지 대기 (서버 시간대와 무관하게 KST 기준)
function msUntilNext() {
  const now = Date.now();
  const kst = new Date(now + 9 * 3600e3);
  let target = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate(), HOUR, MINUTE) - 9 * 3600e3;
  if (target <= now) target += 864e5;
  return target - now;
}
function schedule() {
  const ms = msUntilNext();
  console.log(`[scheduler] 다음 갱신: ${new Date(Date.now() + ms + 9 * 3600e3).toISOString().slice(0, 16).replace('T', ' ')} KST`);
  setTimeout(() => { runUpdate(); schedule(); }, ms);
}

if (SCHEDULE) {
  schedule();
  // 데이터가 없거나 오늘(KST) 07시 이후 갱신본이 아니면 즉시 1회 갱신
  fs.stat(path.join(PUBLIC, 'data', 'latest.js')).then(st => {
    if (Date.now() - st.mtimeMs > 24 * 3600e3) runUpdate();
  }).catch(() => runUpdate());
}

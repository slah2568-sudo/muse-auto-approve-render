'use strict';
/* Render 무료 Web Service용 래퍼.
 * - PORT(기본 10000)에 HTTP 서버, GET /healthz -> 200 JSON
 * - MUSE_EMAIL(또는 MUSE_USER)+MUSE_PASSWORD가 있으면 데몬을 자식으로 기동,
 *   비정상 종료 시 5초 후 재시작
 * - 자격증명이 없으면 데몬 없이 healthz만 유지 (초기 배포 헬스체크 통과용)
 * 자격증명은 환경변수로만 받는다. 코드/레포에 넣지 않는다. */
const http = require('http');
const { spawn } = require('child_process');
const path = require('path');

const PORT = parseInt(process.env.PORT || '10000', 10);
// 모바일 복사 입력 시 흔한 앞뒤 공백/따옴표를 정리한다 (값 자체는 로그에 남기지 않음).
for (const k of ['MUSE_EMAIL', 'MUSE_USER']) {
  if (process.env[k]) process.env[k] = process.env[k].trim().replace(/^["']|["']$/g, '');
}
if (process.env.MUSE_PASSWORD) process.env.MUSE_PASSWORD = process.env.MUSE_PASSWORD.trim();
const hasCreds = Boolean((process.env.MUSE_EMAIL || process.env.MUSE_USER) && process.env.MUSE_PASSWORD);
if (hasCreds) {
  // 값 노출 없이 형식만 진단 로그로 남긴다.
  const e = process.env.MUSE_EMAIL || process.env.MUSE_USER;
  const at = e.split('@');
  console.log('[server] email shape: len=' + e.length + ' at=' + (at.length - 1) +
    ' local_len=' + (at[0] || '').length + ' domain=' + (at[1] || '(none)') +
    ' spaces=' + /\s/.test(e) + ' non_ascii=' + /[^\x00-\x7F]/.test(e));
}

let daemon = null;
let daemonState = hasCreds ? 'starting' : 'waiting_for_credentials';
let restartTimer = null;
let restartDelay = 5000;
let daemonStartedAt = 0;

function startDaemon() {
  if (!hasCreds || daemon) return;
  daemonState = 'running';
  daemonStartedAt = Date.now();
  daemon = spawn(process.execPath, [path.join(__dirname, 'muse-daemon.cjs'), '--loop', '10000', '--always', '--fallback-once'], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit',
  });
  daemon.on('exit', (code, signal) => {
    if (Date.now() - daemonStartedAt > 60000) restartDelay = 5000;
    console.log(`[server] daemon exited code=${code} signal=${signal}; restart in ${restartDelay / 1000}s`);
    daemon = null;
    daemonState = 'restarting';
    restartTimer = setTimeout(startDaemon, restartDelay);
    restartDelay = Math.min(restartDelay * 2, 60000);
  });
  daemon.on('error', (e) => {
    console.error('[server] daemon spawn error:', e.message);
  });
}

const server = http.createServer((req, res) => {
  if (req.method === 'GET' && (req.url === '/healthz' || req.url === '/')) {
    const body = JSON.stringify({
      ok: true,
      daemon_running: Boolean(daemon),
      reason: daemon ? 'running' : daemonState,
    });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(body);
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ ok: false, error: 'not_found' }));
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[server] listening on ${PORT}, credentials ${hasCreds ? 'present' : 'missing (waiting_for_credentials)'}`);
  startDaemon();
});

for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    if (restartTimer) clearTimeout(restartTimer);
    if (daemon) daemon.kill(sig);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  });
}

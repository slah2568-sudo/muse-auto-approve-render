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
const hasCreds = Boolean((process.env.MUSE_EMAIL || process.env.MUSE_USER) && process.env.MUSE_PASSWORD);

let daemon = null;
let daemonState = hasCreds ? 'starting' : 'waiting_for_credentials';
let restartTimer = null;

function startDaemon() {
  if (!hasCreds || daemon) return;
  daemonState = 'running';
  daemon = spawn(process.execPath, [path.join(__dirname, 'muse-daemon.cjs'), '--loop', '10000', '--always', '--fallback-once'], {
    cwd: __dirname,
    env: process.env,
    stdio: 'inherit',
  });
  daemon.on('exit', (code, signal) => {
    console.log(`[server] daemon exited code=${code} signal=${signal}; restart in 5s`);
    daemon = null;
    daemonState = 'restarting';
    restartTimer = setTimeout(startDaemon, 5000);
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

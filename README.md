# muse-auto-approve-render

Render 무료 Docker Web Service 배포용 레포.

- 빌드 시 `caichengle666/muse-auto-approve` 고정 커밋 소스를 fetch한다.
- `server.cjs`가 `PORT`(기본 10000)에 HTTP 서버를 띄우고 `GET /healthz`에 200 JSON을 반환한다.
- `MUSE_EMAIL`(또는 `MUSE_USER`)과 `MUSE_PASSWORD` 환경변수가 모두 설정되면
  자동승인 데몬을 자식 프로세스로 기동하고, 비정상 종료 시 5초 후 재시작한다.
- 자격증명이 없으면 데몬 없이 `/healthz`만 `waiting_for_credentials`로 유지한다.

자격증명은 Render 대시보드 환경변수로만 입력한다. 레포/코드에 절대 넣지 않는다.
무료 티어는 유휴 시 수면하므로, 수면 중에는 승인 폴링이 멈춘다.

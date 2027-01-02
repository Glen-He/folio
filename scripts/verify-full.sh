#!/usr/bin/env bash
# 仅在本机回环地址新建随机空库。不会读取开发配置或复用工作区的汇报目录。
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGSERVICE PGSERVICEFILE PGDATABASE PGUSER PGPASSWORD PGOPTIONS
export PGPORT=5432 PGHOST=127.0.0.1
root=$(mktemp -d)
prefix="fl_$(node -p 'crypto.randomBytes(8).toString("hex")')"
databases=()
cleanup() {
  local status=$?
  trap - EXIT
  for name in ${databases[@]+"${databases[@]}"}; do
    dropdb -w --force "$name" || status=1
  done
  rm -rf -- "$root"
  exit "$status"
}
trap cleanup EXIT
trap 'exit 130' INT TERM
mkdir "$root"/{repo,build,e2e}
git ls-files -z --cached --others --exclude-standard | node -e '
  const fs = require("node:fs");
  for (const p of fs.readFileSync(0,"utf8").split("\0")) {
    if (p && !/^(?:workshop|reports(?!\/demo-templates\/)|\.local)\/|^\.env(?!\.example$)/.test(p) && fs.existsSync(p) && fs.lstatSync(p).isFile())
      process.stdout.write(p+"\0");
  }
' | rsync -a --from0 --files-from=- ./ "$root/repo/"
cd "$root/repo"
pnpm install --offline --frozen-lockfile
for suffix in build test e2e; do
  name="${prefix}_$suffix"
  createdb -w "$name"
  databases+=("$name")
done
url="postgresql://$(id -un)@127.0.0.1:5432/$prefix"
export DATABASE_URL="${url}_build" TEST_DATABASE_URL="${url}_test" E2E_DATABASE_URL="${url}_e2e"
export REPORTS_DATA_DIR="$root/build" E2E_REPORTS_DATA_DIR="$root/e2e"
export E2E_PORT="${E2E_PORT:-3217}" BETTER_AUTH_URL="http://127.0.0.1:${E2E_PORT:-3217}" REPORTS_ORIGIN="http://localhost:${E2E_PORT:-3217}"
export SMTP_HOST=localhost SMTP_PORT=465 SMTP_USER=verify@example.test SMTP_PASS=local-only
export TRUSTED_PROXIES="127.0.0.1,::1" NEXT_TELEMETRY_DISABLED=1
for key in BETTER_AUTH_SECRET SHARE_SECRET SHARE_TOKEN_ENCRYPTION_KEY API_TOKEN_ENCRYPTION_KEY OTP_SECRET INVITE_CODE_SECRET MAINTENANCE_SECRET LOG_REDACTION_SECRET; do
  export "$key=$(node -p 'crypto.randomBytes(32).toString("hex")')"
done
pnpm verify
PERF_RUN=1 pnpm exec playwright test --workers=3 "$@"

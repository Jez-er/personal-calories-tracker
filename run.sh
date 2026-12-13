#!/usr/bin/env sh
# Запуск однією командою: ./run.sh        (або ./run.sh --demo — з тестовими даними)
set -e
cd "$(dirname "$0")"
if [ "$1" = "--demo" ]; then export DEMO=1; fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker не запущено. Запустіть Docker Desktop і повторіть." >&2
  exit 1
fi
docker compose up --build -d
URL="http://localhost:${PORT:-3000}"
echo "Чекаю, поки застосунок підніметься…"
i=0
until curl -fs "$URL/api/meta" >/dev/null 2>&1; do
  i=$((i+1)); [ $i -gt 60 ] && break; sleep 1
done
echo "Готово: $URL"
[ -z "$NO_OPEN" ] && { (command -v open >/dev/null && open "$URL") || (command -v xdg-open >/dev/null && xdg-open "$URL") || true; }

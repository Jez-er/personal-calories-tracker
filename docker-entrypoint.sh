#!/bin/sh
set -e
# DEMO=1 — завантажити тестові дані, якщо база ще порожня
if [ "${DEMO:-0}" = "1" ] && [ ! -s "$TRACKER_DB" ]; then
  echo "DEMO=1: імпортую тестові дані з sample_data/ …"
  npx tsx scripts/import.ts sample_data/food_tracker_sample.xlsx || true
fi
exec "$@"

#!/usr/bin/env bash
# Смена русского зеркала, когда текущее внесли в реестр РКН: ./scripts/set-mirror.sh <новый-домен>
# Меняет домен зеркала во всех файлах сайта, CNAME и hosts.env, перегенерирует sitemap.xml.
# Остальное (DNS, счётчик s.<новый>, push, build-hub.py --push, проверка) — по внутренней базе знаний.
set -euo pipefail
cd "$(dirname "$0")/.."
. scripts/hosts.env
NEW="${1:?укажи новый домен зеркала}"; OLD="$MIRROR"
[ "$NEW" != "$OLD" ] || { echo "зеркало уже $NEW"; exit 0; }
mapfile -t FILES < <(grep -rlF --exclude-dir=.git --exclude=README.md --exclude=hosts.env "$OLD" .)
sed -i "s/${OLD//./\\.}/${NEW}/g" "${FILES[@]}"
sed -i "s/^MIRROR=.*/MIRROR=${NEW}/" scripts/hosts.env
echo "$NEW" > CNAME
./scripts/gen-sitemap.sh
echo "зеркало ${OLD} -> ${NEW}: ${#FILES[@]} файлов"

#!/usr/bin/env bash
# Met en ligne le Worker du site : fichiers statiques à l'edge et relais de la manette.
#   bash edge/deployer.sh            → nuitlucide.fr
#   bash edge/deployer.sh preprod    → edge.nuitlucide.fr
# Il faut CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID dans l'environnement, ou un fichier
# d'environnement désigné par NDI_EDGE_ENV (jamais versionné, jamais affiché).
# WRANGLER peut désigner un wrangler déjà installé ; sinon npx prend la version figée.
set -euo pipefail
cd "$(dirname "$0")/.."
if [ -n "${NDI_EDGE_ENV:-}" ]; then
  set -a
  # shellcheck disable=SC1090
  . "$NDI_EDGE_ENV"
  set +a
fi
: "${CLOUDFLARE_API_TOKEN:?jeton Cloudflare absent}"
: "${CLOUDFLARE_ACCOUNT_ID:?compte Cloudflare absent}"
WRANGLER="${WRANGLER:-npx --yes wrangler@4.170.0}"

node edge/construire.js
# Le commit en ligne se lit ensuite dans l'en-tête X-Nuitlucide-Version de chaque page.
VERSION_SITE="$(git rev-parse --short=7 HEAD 2>/dev/null || echo inconnue)"
if [ "${1:-}" = "preprod" ]; then
  $WRANGLER deploy -c edge/wrangler.jsonc --env preprod --var "VERSION_SITE:$VERSION_SITE"
else
  $WRANGLER deploy -c edge/wrangler.jsonc --var "VERSION_SITE:$VERSION_SITE"
fi

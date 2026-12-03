#!/usr/bin/env bash
# Met en ligne tout de suite le commit de origin/main et affiche le résultat.
# Sans ce script, le VPS le fait seul en moins d'une minute après chaque fusion
# (minuteur ndi-deploiement.timer, voir deploy/installer-serveur.sh).
# Le serveur n'est jamais modifié à la main : ~/app y est un clone du dépôt public.
# Si /sante ne répond pas après le redémarrage, il revient tout seul à la version d'avant.
#
# Usage : bash deploy/deployer.sh          (cible : $NDI_SSH, sinon ndi@167.114.182.58)
# Le domaine passe par Cloudflare et ne laisse pas passer SSH : on vise l'adresse IP.
set -euo pipefail

CIBLE="${NDI_SSH:-ndi@167.114.182.58}"
git fetch -q origin main
SHA="$(git rev-parse origin/main)"
echo "Déploiement de ${SHA:0:7} ($(git log -1 --format=%s "$SHA")) sur $CIBLE"
ssh -o BatchMode=yes "$CIBLE" "~/bin/ndi-deployer $SHA"

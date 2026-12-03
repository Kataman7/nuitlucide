#!/usr/bin/env bash
# Installe (ou met à jour) sur le VPS le déploiement automatique :
# ~/bin/ndi-deployer et le minuteur ndi-deploiement.timer de l'utilisateur ndi.
#
# Usage : bash deploy/installer-serveur.sh          (cible : $NDI_SSH, sinon ndi@167.114.182.58)
set -euo pipefail

CIBLE="${NDI_SSH:-ndi@167.114.182.58}"
ICI="$(cd "$(dirname "$0")" && pwd)"

ssh -o BatchMode=yes "$CIBLE" 'mkdir -p ~/bin ~/logs ~/.config/systemd/user'
ssh -o BatchMode=yes "$CIBLE" 'cat > ~/bin/ndi-deployer && chmod 755 ~/bin/ndi-deployer' < "$ICI/serveur/ndi-deployer"
for unite in ndi-deploiement.service ndi-deploiement.timer; do
  ssh -o BatchMode=yes "$CIBLE" "cat > ~/.config/systemd/user/$unite" < "$ICI/serveur/$unite"
done
ssh -o BatchMode=yes "$CIBLE" bash -s <<'DISTANT'
set -euo pipefail
export XDG_RUNTIME_DIR="/run/user/$(id -u)"
# La version en ligne compte comme déjà déployée : pas de redémarrage inutile.
[ -f ~/.ndi-deploye ] || git -C ~/app rev-parse HEAD > ~/.ndi-deploye
systemctl --user daemon-reload
systemctl --user enable --now ndi-deploiement.timer
systemctl --user list-timers ndi-deploiement.timer --no-pager | head -2
DISTANT

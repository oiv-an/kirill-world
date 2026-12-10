#!/bin/zsh
# Downloads a fresh collection copy from the tablet to backups/kidtube-collection.json (overwritten).
# Usage: scripts/pull-backup.sh [tablet IP]
# Restore: curl -X POST --data-binary @backups/kidtube-collection.json http://<IP>:8080/api/backups/import
set -e
TABLET=${1:-192.168.1.124}
DIR="$(dirname "$0")/../backups"
mkdir -p "$DIR"
OUT="$DIR/kidtube-collection.json"
TMP="$OUT.tmp"
curl -sS --fail -o "$TMP" "http://$TABLET:8080/api/backup/download"
# Do not overwrite a good copy with an empty or broken one
python3 -c "import json,sys; d=json.load(open(sys.argv[1])); assert d.get('videos') or d.get('sources'), 'empty collection'; print('Videos:', len(d.get('videos',[])), 'Sources:', len(d.get('sources',[])), 'Playlists:', len(d.get('playlists',[])))" "$TMP"
mv "$TMP" "$OUT"
echo "Saved: $OUT"

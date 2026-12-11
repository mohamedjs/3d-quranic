#!/usr/bin/env bash
# Record the German and French takes, waiting out AI Studio's 429 limit between rounds.
cd "$(dirname "$0")"
for round in $(seq 1 30); do
  left=0
  for L in de fr; do
    n=$(python3 -c "import json,os;b=json.load(open('voice_studio_$L/batches.json'));t=os.listdir('voice_studio_$L/takes');print(sum(1 for x in b if not any(f.startswith(x['id']+'.') for f in t)))")
    echo "$(date -u +%T) round $round $L left=$n"
    [ "$n" -gt 0 ] && { left=$((left+n)); (cd voice_studio_$L && node record.mjs --all >> rec.out 2>&1); }
  done
  [ "$left" -eq 0 ] && { echo "$(date -u +%T) all recorded"; exit 0; }
  sleep 1200
done

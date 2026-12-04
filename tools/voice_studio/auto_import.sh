#!/usr/bin/env bash
# Every 10 minutes: cut the new takes into lines and put them in the game (public/audio + manifest).
# Stops once the recording loop has ended and every take is split.
cd "$(dirname "$0")/../.." || exit 1
LOOPLOG="${1:?path of the recording loop log}"
while :; do
  python3 tools/studio_split.py 2>&1 | grep -v -i warning | tail -3
  for l in ar en ru; do python3 tools/voice_import.py tools/voice_studio/lines --no-post --lang=$l | tail -1; done
  if grep -q "LOOP END" "$LOOPLOG" 2>/dev/null; then echo "recording loop ended"; break; fi
  sleep 600
done

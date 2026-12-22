// Takes out of the built Android app every recording it fetches from the website (all languages but Arabic, and the
// girl's lines): the same rule as isRemote() in src/game/systems/voiceStore.js. After `npx cap sync android`:
//   node tools/android-voices.mjs [android/app/src/main/assets/public]
import fs from 'node:fs';
import path from 'node:path';
import { voiceHeroes, voiceFile } from '../src/pwa/voiceFiles.js';

const root = process.argv[2] ?? 'android/app/src/main/assets/public';
const heroes = voiceHeroes(JSON.parse(fs.readFileSync(path.join(root, 'audio/manifest.json'), 'utf8')));
let out = 0, bytes = 0, kept = 0;
const walk = d => { for (const e of fs.readdirSync(d, { withFileTypes: true })) {
  const p = path.join(d, e.name); if (e.isDirectory()) { walk(p); continue; }
  const f = path.relative(root, p).split(path.sep).join('/'), v = voiceFile(f); if (!v) continue;
  if (v.lang !== 'ar' || heroes.get(f) === 'girl') { bytes += fs.statSync(p).size; fs.rmSync(p); out++; } else kept++;
} };
walk(path.join(root, 'audio'));
console.log(`voices: ${out} files (${(bytes / 1048576).toFixed(1)} MB) left to the website, ${kept} in the app`);

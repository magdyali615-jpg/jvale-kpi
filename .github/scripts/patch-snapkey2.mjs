// One-off step 2: drop the embedded key from both pages and from the sync script.
// The snapshot is now encrypted with the key held in Firestore (cfg/main field k).
import fs from 'node:fs';

const KEYB_LINE = "const KEYB='QtQjMK99+LbgUiyW2vxrlrgzMjvqyTl3MqbIel+2VLc=';let k=null,kb0='';";
const KEYB_LINE_NEW = "let k=null,kb0='';";
const FB_OLD = 'return s||KEYB;';
const FB_NEW = 'return s;';
let failed = false;

for (const f of ['index.html', 'm/index.html']) {
  let h = fs.readFileSync(f, 'utf8');
  if (!h.includes(KEYB_LINE)) { console.log('no embedded key in', f); continue; }
  h = h.replace(KEYB_LINE, KEYB_LINE_NEW).replace(FB_OLD, FB_NEW);
  if (h.includes('QtQjMK99')) { console.error('ABORT: key text still present in', f); failed = true; break; }
  fs.writeFileSync(f, h);
  console.log('cleaned', f, h.length);
}
if (failed) process.exit(1);

const SP = '.github/scripts/snapshot-sync.mjs';
let s = fs.readFileSync(SP, 'utf8');
if (s.includes('KEY_OLD')) {
  s = s.replace(/\/\/ v86:[\s\S]*?let KEY = null;/, 'let KEY = null;');
  s = s.replace(
    "const dec = txt => { try { return decWith(KEY, txt); } catch (e) { if (KEY_OLD && !KEY.equals(KEY_OLD)) return decWith(KEY_OLD, txt); throw e; } };",
    'const dec = txt => decWith(KEY, txt);');
  if (s.includes('KEY_OLD') || s.includes('QtQjMK99')) { console.error('ABORT: sync script still references the old key'); process.exit(1); }
  fs.writeFileSync(SP, s);
  console.log('cleaned sync script');
}
console.log('done');

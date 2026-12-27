// One-off: read the snapshot key from Firestore (cfg/main field k) instead of the embedded constant,
// and stop the cfg/main save from wiping that field. Idempotent: refuses to run twice.
import fs from 'node:fs';

const KEYB = "QtQjMK99+LbgUiyW2vxrlrgzMjvqyTl3MqbIel+2VLc=";
const pairs = [
  [`const KEYB='${KEYB}';let k=null;`,
   `const KEYB='${KEYB}';let k=null,kb0='';`],
  [" async function key(){return k||(k=await crypto.subtle.importKey('raw',b2u(KEYB),'AES-GCM',false,['encrypt','decrypt']));}",
   " function kb(){let s='';try{s=window.__snapKey||localStorage.getItem('jvale_snap_key')||'';}catch(e){s=window.__snapKey||'';}return s||KEYB;}\n" +
   " async function key(){const b=kb();if(k&&b===kb0)return k;kb0=b;k=await crypto.subtle.importKey('raw',b2u(b),'AES-GCM',false,['encrypt','decrypt']);return k;}"],
  ["function onCfg(snap){if(snap.metadata&&snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)CLOUD.fromCache=true;let changed=false;const j=snap.exists?(snap.data()||{}).j:null;",
   "function onCfg(snap){if(snap.metadata&&snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)CLOUD.fromCache=true;let changed=false;const j=snap.exists?(snap.data()||{}).j:null;" +
   "try{const _k=snap.exists?(snap.data()||{}).k:null;if(typeof _k==='string'&&_k){window.__snapKey=_k;localStorage.setItem('jvale_snap_key',_k);}}catch(e){}"],
  ["await CLOUD.db.doc('cfg/main').set({j:cj});",
   "await CLOUD.db.doc('cfg/main').set({j:cj},{merge:true});"],
];

let failed = false;
for (const f of ['index.html', 'm/index.html']) {
  let h = fs.readFileSync(f, 'utf8');
  if (h.includes('jvale_snap_key')) { console.log('already patched, skipping', f); continue; }
  for (const [a, b] of pairs) {
    const n = h.split(a).length - 1;
    if (n !== 1) { console.error('ABORT', f, 'matched', n, 'times:', a.slice(0, 60)); failed = true; break; }
    h = h.replace(a, b);
  }
  if (failed) break;
  fs.writeFileSync(f, h);
  console.log('patched', f, h.length);
}
process.exit(failed ? 1 : 0);

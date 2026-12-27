// Reads Firestore (rows/*, cfg/*) with a service account and refreshes snapshot.enc.json only if something changed.
import fs from 'node:fs';
import crypto from 'node:crypto';
import zlib from 'node:zlib';
import admin from 'firebase-admin';
import { decide } from './guard.mjs';

// v86: the snapshot key now lives in Firestore (cfg/main field k) and is never committed here.
// KEY_OLD only decrypts the pre-v86 snapshot once; remove it after the first v86 sync.
const KEY_OLD = Buffer.from('QtQjMK99+LbgUiyW2vxrlrgzMjvqyTl3MqbIel+2VLc=', 'base64');
let KEY = null;
const FILE = 'snapshot.enc.json';
const hash = s => { s = String(s == null ? '' : s); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return s.length + '.' + h.toString(16); };
const decWith = (key, txt) => { const o = JSON.parse(txt); const ct = Buffer.from(o.ct, 'base64'); const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(o.iv, 'base64')); d.setAuthTag(ct.subarray(-16)); let raw = Buffer.concat([d.update(ct.subarray(0, -16)), d.final()]); if (o.z) raw = zlib.gunzipSync(raw); return JSON.parse(raw.toString('utf8')); };
const dec = txt => { try { return decWith(KEY, txt); } catch (e) { if (KEY_OLD && !KEY.equals(KEY_OLD)) return decWith(KEY_OLD, txt); throw e; } };
const enc = obj => { const raw = zlib.gzipSync(Buffer.from(JSON.stringify(obj), 'utf8')); const iv = crypto.randomBytes(12); const c = crypto.createCipheriv('aes-256-gcm', KEY, iv); const ct = Buffer.concat([c.update(raw), c.final(), c.getAuthTag()]); return JSON.stringify({ v: 1, z: 1, iv: iv.toString('base64'), ct: ct.toString('base64') }); };

admin.initializeApp({ credential: admin.credential.cert(JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT)) });
const db = admin.firestore();
// the key comes from Firestore, so the repo holds no usable key
const mainSnap = await db.doc('cfg/main').get();
const K2 = mainSnap.exists ? (mainSnap.data() || {}).k : null;
if (typeof K2 !== 'string' || !K2) { console.error('ABORT: cfg/main has no field k, nothing written.'); process.exit(1); }
KEY = Buffer.from(K2, 'base64');
const old = dec(fs.readFileSync(FILE, 'utf8'));

const rows = {};
(await db.collection('rows').get()).forEach(d => { const j = (d.data() || {}).j; if (typeof j === 'string') rows['d' + d.id.replace(/^d/, '')] = j; });
const g = async p => { const s = await db.doc(p).get(); return s.exists ? (s.data() || {}).j : null; };
const cfg = await g('cfg/main'), closed = await g('cfg/closed'), plan = await g('cfg/plan'), audit = await g('cfg/audit');

// safety: guard decides write / no-op / abort (never overwrites emergency edits or data Firestore lacks)
const accept = (process.env.ACCEPT_DECREASE || '').split(',').map(s => s.trim()).filter(s => /^d[0-9]+$/.test(s));
if (accept.length) console.log('Accepting a lower row count for:', accept.join(','));
const verdict = decide(old, { rows, cfg, closed, plan, audit }, accept);
// REBUILD_SNAPSHOT=1 (one-off, manual dispatch only): rebuild the snapshot from Firebase even when the guard aborts.
// Needed when the snapshot is left in emergency mode or holds local edits; without it the guard blocks every run forever.
const rebuild = process.env.REBUILD_SNAPSHOT === '1';
if (verdict.action === 'abort') {
  if (!rebuild) { console.error('ABORT, nothing written:', verdict.reason); process.exit(1); }
  console.log('REBUILD (one-off): guard ignored, it said:', verdict.reason);
} else if (verdict.action === 'noop') { console.log('No change, nothing written.'); process.exit(0); }
console.log('Will update:', verdict.action === 'abort' ? 'full rebuild from Firebase' : verdict.changed.join(','));

const base = {};
for (const [k, j] of Object.entries(rows)) base[k] = hash(j);
base['cfg:main'] = hash(cfg); base['cfg:closed'] = hash(closed); base['cfg:plan'] = hash(plan); base['cfg:audit'] = hash(audit);
const next = { v: 1, ts: Date.now(), mode: 'normal', rows, cfg, closed, plan, audit, acc: old.acc, base, edits: {}, synced: Object.assign({}, base) };
fs.writeFileSync(FILE, enc(next));
console.log('Snapshot updated.');

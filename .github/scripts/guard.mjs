// Pure decision logic (no network). Returns {action:'write'|'noop'|'abort', reason?, changed?}
export const hash = s => { s = String(s == null ? '' : s); let h = 0x811c9dc5; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; } return s.length + '.' + h.toString(16); };
const len = j => { try { const a = JSON.parse(j); return Array.isArray(a) ? a.length : -1; } catch (e) { return -1; } };
export const MAX_EMPTY_ROWS = 25;
export function decide(old, fs, accept = []) { // old = decrypted snapshot, fs = {rows, cfg, closed, plan, audit} read from Firestore
  if (old.mode !== 'normal') return { action: 'abort', reason: 'snapshot is in emergency mode' };
  if (old.edits && Object.keys(old.edits).length) return { action: 'abort', reason: 'snapshot holds emergency edits: ' + Object.keys(old.edits).join(',') };
  if (!Object.keys(fs.rows).length || fs.cfg == null || fs.closed == null || fs.plan == null || fs.audit == null) return { action: 'abort', reason: 'Firestore is missing core docs' };
  const base = old.base || {};
  const oldDocs = Object.assign({}, old.rows, { 'cfg:main': old.cfg, 'cfg:closed': old.closed, 'cfg:plan': old.plan, 'cfg:audit': old.audit });
  const fsDocs = Object.assign({}, fs.rows, { 'cfg:main': fs.cfg, 'cfg:closed': fs.closed, 'cfg:plan': fs.plan, 'cfg:audit': fs.audit });
  const changed = [];
  const emptied = [];
  for (const k of Object.keys(oldDocs)) {
    if (!(k in fsDocs) || fsDocs[k] == null) return { action: 'abort', reason: 'snapshot has ' + k + ' but Firestore does not' };
    if (oldDocs[k] === fsDocs[k]) continue;
    // snapshot differs from Firestore: only OK if the snapshot copy is exactly what was last synced (untouched local copy)
    if (base[k] !== undefined && hash(oldDocs[k]) !== base[k]) return { action: 'abort', reason: 'snapshot ' + k + ' has changes not in Firestore' };
    if (k[0] === 'd' && !accept.includes(k) && len(fsDocs[k]) >= 0 && len(oldDocs[k]) >= 0 && len(fsDocs[k]) < len(oldDocs[k])) {
      // narrow exception: ONE whole day emptied on purpose (the site writes an empty day as '[]') and the day held at most MAX_EMPTY_ROWS rows.
      // Anything else that shrinks (partial drops, big days, more than one day) still aborts unless accepted by hand.
      if (len(fsDocs[k]) === 0 && len(oldDocs[k]) <= MAX_EMPTY_ROWS && emptied.length === 0) { emptied.push(k); }
      else return { action: 'abort', reason: k + ' has fewer entries in Firestore than in snapshot' };
    }
    changed.push(k);
  }
  for (const k of Object.keys(fsDocs)) if (!(k in oldDocs)) changed.push(k);
  return changed.length ? { action: 'write', changed } : { action: 'noop' };
}

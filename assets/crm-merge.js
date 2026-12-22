/* Client book: combines changes made on two devices.
   merge(base, mine, theirs) compares both copies with the last one this device saved or loaded ("base"):
   - changed on one side only: that change is kept
   - changed on both: lists are combined, and for a single field this device's version wins
   - removed on one side: it stays removed, unless the other side changed it since
   into(target, value) writes the result into the objects already on screen, so an open client card keeps working. */
(function (root) {
"use strict";
const obj = v => v !== null && typeof v === "object" && !Array.isArray(v);
const str = v => JSON.stringify(v, (k, x) => obj(x) ? Object.keys(x).sort().reduce((o, i) => (o[i] = x[i], o), {}) : x);
const same = (a, b) => a === b || str(a) === str(b);

// One key per list item: its id, or its content when it has none (repeats get a number so none are lost).
function keyed(list) {
  const m = new Map(), n = {};
  for (const x of list) {
    let k = obj(x) && (x.id || x.k && !x.t && x.k) || "=" + str(x);
    n[k] = (n[k] || 0) + 1; if (n[k] > 1) k += "#" + n[k];
    m.set(k, x);
  }
  return m;
}
const byTime = l => l.length && l.every(x => obj(x) && typeof x.t === "string");

function mergeList(b, m, t, path) {
  // Lists where order is the point (pipeline stages, plan steps) are taken whole.
  if (path[0] === "settings" || [...m, ...t].some(Array.isArray)) return m;
  const B = keyed(b), M = keyed(m), T = keyed(t), out = [];
  for (const [k, x] of M) {
    if (T.has(k)) out.push(merge(B.get(k), x, T.get(k), path.concat(k)));
    else if (!B.has(k) || !same(B.get(k), x)) out.push(x);
  }
  const added = [];
  for (const [k, x] of T) if (!M.has(k) && (!B.has(k) || !same(B.get(k), x))) added.push(x);
  const all = out.concat(added);
  // History is newest first.
  return added.length && byTime(all) && path[path.length - 1] !== "meta" ? all.sort((a, z) => z.t.localeCompare(a.t)) : all;
}

function merge(b, m, t, path = []) {
  if (same(m, t) || same(t, b)) return m;
  if (same(m, b)) return t;
  if (Array.isArray(m) && Array.isArray(t)) return mergeList(Array.isArray(b) ? b : [], m, t, path);
  if (obj(m) && obj(t)) {
    const B = obj(b) ? b : {}, out = {};
    for (const k of new Set([...Object.keys(m), ...Object.keys(t)])) {
      const v = merge(B[k], m[k], t[k], path.concat(k));
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return m;
}

function into(target, value) {
  if (Array.isArray(target) && Array.isArray(value)) {
    const old = keyed(target), next = [];
    for (const [k, v] of keyed(value)) { const o = old.get(k); next.push(o !== undefined ? into(o, v) : v); }
    target.splice(0, target.length, ...next);
    return target;
  }
  if (obj(target) && obj(value)) {
    for (const k of Object.keys(target)) if (!(k in value)) delete target[k];
    for (const k of Object.keys(value)) target[k] = into(target[k], value[k]);
    return target;
  }
  return value;
}
const copy = v => JSON.parse(JSON.stringify(v));
root.CRMMerge = { merge: (b, m, t) => copy(merge(b, m, t)), into, copy, same };
})(typeof window === "undefined" ? globalThis : window);

#!/usr/bin/env node
// ทดลองสูตรรุ่นทดลอง (branch ทดลองเท่านั้น ไม่แก้ docs/ ไม่เข้า main)
// ล็อกก่อนเห็นผล: 8 แบบใน V ด้านล่าง ไม่เพิ่มหลังเห็นผล; เลือกด้วยข้อมูลเข้าไม้ 2017-01-01..2023-12-31 เท่านั้น
// ผ่านขั้นเลือกเมื่อ: ไม้ปิดแล้ว ≥100, R เฉลี่ยหลังต้นทุน >0 ทั้งครึ่งแรก (2017–กลาง 2020) และครึ่งหลัง (กลาง 2020–2023), ชนะการเข้าทุกวัน (edge_R>0) ทั้งสองครึ่ง
// ถ้าผ่านหลายแบบเลือก edge_R รวมสูงสุด. STAGE=train ตัดราคาตั้งแต่ 2024 ทิ้งก่อนคำนวณ
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const X = isMainThread ? require('../tools/compare.js') : null, DAY = 864e5, FROM = '2017-01-01', SPLIT = '2024-01-01';
const FILE = process.env.CORE || path.join(__dirname, '..', 'docs', 'moo-core.js');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(FILE, 'utf8') + '\n;this.C={analyze,ema,rma,trs,rsi};', ctx);
const C = ctx.C, wait = ms => new Promise(r => setTimeout(r, ms));
async function bars(sym) {
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`https://query${i % 2 + 1}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${Date.parse('2013-10-01') / 1000}&period2=${Math.floor(Date.now() / 1000)}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        const x = (await r.json()).chart.result[0], q = x.indicators.quote[0], off = x.meta.gmtoffset || 0, m = new Map(), reg = (x.meta.currentTradingPeriod || {}).regular || {};
        (x.timestamp || []).forEach((t, k) => { if ([q.open[k], q.high[k], q.low[k], q.close[k]].some(v => v == null || v <= 0) || (reg.end && t >= reg.start && Date.now() / 1000 < reg.end)) return; const d = new Date((t + off) * 1000).toISOString().slice(0, 10); m.set(d, { t: d, d, o: q.open[k], h: q.high[k], l: q.low[k], c: q.close[k], v: q.volume[k] || 0 }); });
        return [...m.values()];
      }
    } catch (e) {} await wait(2000 * (i + 1));
  } return [];
}
const BUY = a => a === 'ซื้อ' || a === 'ทยอยซื้อ', NAMES = {
  A_pull: 'ขาขึ้นแข็งแรง ย่อแตะ EMA20 แล้วปิดเหนือยอดแท่งก่อน', B_high: 'ปิดทำจุดสูงสุด 252 วันครั้งแรก', C_squeeze: 'ผันผวนหดตัวแล้วทะลุยอด 20 วันในขาขึ้น',
  D_now_mom: 'สูตรเดิม + โมเมนตัม 12 เดือนของตัวเองเป็นบวก + EMA200 ชันขึ้น', E_now_near: 'สูตรเดิม + ห่างจุดสูงสุด 252 วันไม่เกิน 15%', F_squeeze_high: 'C และห่างจุดสูงสุด 252 วันไม่เกิน 5%',
  G_drive: 'วันแรงซื้อใหญ่ วอลุ่ม 2 เท่า ปิดใกล้สูงสุดของวัน ในขาขึ้น', H_only_buy: 'สูตรเดิม ตัด "ทยอยซื้อ" ออก' };
function feats(b, from) {
  const c = b.map(x => x.c), h = b.map(x => x.h), l = b.map(x => x.l), v = b.map(x => x.v), e20 = C.ema(c, 20), e200 = C.ema(c, 200), e50 = C.ema(c, 50), atr = C.rma(C.trs(h, l, c), 14), n = b.length;
  const act = Array(n).fill(null), stop = Array(n).fill(null), gap = Array(n).fill(false), on = {}; Object.keys(NAMES).forEach(k => on[k] = Array(n).fill(false)); let lo = 0;
  const mx = (i, k) => Math.max(...h.slice(i - k, i)), mean = a => a.reduce((s, x) => s + x, 0) / a.length;
  for (let i = Math.max(260, b.findIndex(x => x.d >= from)); i < n && b[n - 1].d >= from; i++) {
    const w = new Date(Date.parse(b[i].d) - 3 * 365.25 * DAY).toISOString().slice(0, 10); while (b[lo].d < w) lo++;
    const A = C.analyze(b.slice(lo, i + 1), null); act[i] = A.act; stop[i] = A.stop;
    for (let k = i - 60; k <= i; k++) if ((Date.parse(b[k].d) - Date.parse(b[k - 1].d)) / DAY > 20) gap[i] = true;
    if (gap[i]) continue;
    const buy = BUY(A.act), ok = A.act !== 'ขาย' && A.act !== 'ไม่ซื้อ', up = c[i] > e50[i] && e50[i] > e200[i], slope = e200[i] > e200[i - 20], mom = c[i - 21] / c[i - 252] - 1, hi = mx(i, 252);
    const risk = 1.5 * atr[i], res = A.res[0], rr = res == null || (res - c[i]) / risk >= 2;   // กฎ R:R ≥ 1:2 เดิม ใช้กับทุกแบบ
    const sq = atr[i - 1] < 0.85 * mean(atr.slice(i - 101, i - 1)), hl = h[i] - l[i], top = hl > 0 ? (c[i] - l[i]) / hl : 0, vavg = mean(v.slice(i - 20, i));
    on.A_pull[i] = ok && rr && up && slope && mom > 0.10 && c[i] > 0.85 * hi && Math.min(...l.slice(i - 4, i + 1)) <= e20[i] && c[i] > h[i - 1] && c[i] > b[i].o;
    on.B_high[i] = ok && rr && up && slope && c[i] > hi && c[i - 1] <= mx(i - 1, 252);
    on.C_squeeze[i] = ok && rr && up && mom > 0 && sq && c[i] > mx(i, 20);
    on.D_now_mom[i] = buy && mom > 0 && slope; on.E_now_near[i] = buy && c[i] > 0.85 * hi; on.F_squeeze_high[i] = on.C_squeeze[i] && c[i] > 0.95 * hi;
    on.G_drive[i] = ok && rr && up && c[i] - c[i - 1] > 1.5 * atr[i - 1] && vavg > 0 && v[i] > 2 * vavg && top > 0.75; on.H_only_buy[i] = A.act === 'ซื้อ';
  }
  return { act, stop, atr, gap, on, rsi: [] };
}
const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN, rd = (x, n = 2) => isFinite(x) ? +x.toFixed(n) : null;
function trades(S, key) { const out = []; for (const s of S) { let busy = -1; const { b, f } = s; for (let i = 260; i < b.length - 1; i++) { if (b[i].d < FROM || i + 1 <= busy || f.gap[i] || !(f.atr[i] > 0) || !(key === 'now' ? BUY(f.act[i]) : f.on[key][i])) continue; const st = /^(now|D_|E_|H_)/.test(key) ? f.stop[i] : b[i].c - 1.5 * f.atr[i], t = X.trade(b, f, i + 1, st, 'live'); if (t) { out.push(Object.assign(t, { sym: s.y, g: s.g })); busy = t.x; } } } return out; }
function boot(ts, val) { const by = {}; ts.forEach(t => (by[t.in.slice(0, 7)] = by[t.in.slice(0, 7)] || []).push(val(t))); const ms = Object.values(by), xs = []; let q = 42; const R = () => (q = q * 16807 % 2147483647) / 2147483647; if (ms.length < 5) return null; for (let k = 0; k < 4000; k++) { let s = 0, n = 0; for (let j = 0; j < ms.length; j++) for (const v of ms[Math.floor(R() * ms.length)]) { s += v; n++; } xs.push(s / n); } xs.sort((a, b) => a - b); return [rd(xs[200]), rd(xs[3799])]; }
function main(S) {
  const base = X.baseline(S, 'live'), ex = t => { const e = base[t.g + '|' + t.in.slice(0, 4)]; return t.r - (e ? e[0] / e[1] : 0); };
  const st = ts => { const c = ts.filter(t => t.why !== 'open'), w = c.filter(t => t.ret > 0); return { n: c.length, win: rd(100 * w.length / c.length, 1), ret: rd(100 * avg(c.map(t => t.ret))), R: rd(avg(c.map(t => t.r)), 3), edge_R: rd(avg(c.map(ex)), 3), edge_ci90: boot(c, ex), pf: rd(w.reduce((s, t) => s + t.r, 0) / -c.filter(t => t.ret <= 0).reduce((s, t) => s + t.r, 0)) }; };
  const P = process.env.STAGE === 'test' ? [['all', SPLIT, '9999'], ['h1', SPLIT, '2025-07-01'], ['h2', '2025-07-01', '9999']] : [['all', FROM, SPLIT], ['h1', FROM, '2020-07-01'], ['h2', '2020-07-01', SPLIT]];
  const keys = process.env.STAGE === 'test' ? ['now', ...(process.env.ONLY || '').split(',').filter(Boolean)] : ['now', ...Object.keys(NAMES)], rows = {};
  for (const k of keys) { const T = trades(S, k); rows[k] = Object.fromEntries(P.map(([n, a, z]) => [n, st(T.filter(t => t.in >= a && t.in < z))])); rows[k].groups = Object.fromEntries(['ไทย', 'สหรัฐ', 'อื่นๆ'].map(g => { const x = st(T.filter(t => t.g === g && t.in >= P[0][1] && t.in < P[0][2])); return [g, [x.n, x.win, x.R, x.edge_R]]; })); rows[k].port = X.portfolio(T, S, P[0][1], P[0][2]); console.log('LAB ' + JSON.stringify({ k, ...rows[k] })); }
  const pass = Object.entries(rows).filter(([k, r]) => k !== 'now' && r.all.n >= 100 && [r.h1, r.h2].every(x => x.R > 0 && x.edge_R > 0)).sort((a, b) => b[1].all.edge_R - a[1].all.edge_R);
  console.log('SUM ' + JSON.stringify({ stage: process.env.STAGE || 'train', symbols: S.length, last_bar: S.reduce((m, s) => s.b[s.b.length - 1].d > m ? s.b[s.b.length - 1].d : m, ''), passed: pass.map(x => x[0]), chosen: (pass[0] || [])[0] || null }));
}
if (!isMainThread) (async () => { const r = []; for (const s of workerData) { let b = await bars(s.y); await wait(250); if (process.env.STAGE !== 'test') b = b.filter(x => x.d < SPLIT); if (b.length > 300) r.push({ y: s.y, g: s.g, b, f: feats(b, FROM) }); } parentPort.postMessage(r); })();
else if (require.main === module) (async () => { const L = X.watchlist(), n = os.cpus().length; const S = (await Promise.all([...Array(n)].map((_, k) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: L.filter((_, i) => i % n === k) }); w.on('message', ok); w.on('error', no); })))).flat().sort((a, b) => a.y < b.y ? -1 : 1); main(S); })();
else module.exports = { feats, trades, main, NAMES };

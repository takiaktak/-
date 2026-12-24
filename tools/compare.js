#!/usr/bin/env node
// ⚖️ เทียบสูตรปัจจุบันของหมูหยอง (docs/moo-core.js ไม่แก้) กับสูตรทางเลือก
// กติกาที่ล็อกไว้ก่อนเห็นผล: เลือกสูตรจากช่วงย้อนหลัง (TRAIN) ด้วยค่า R เฉลี่ยส่วนที่ชนะการเข้าทุกวัน (ไม้ ≥100) เท่านั้น
// แล้ววัดผลจริงกับช่วงเดินหน้า (TEST) ที่ไม่ได้ใช้เลือก. ทุกสูตร: เข้าเปิดวันถัดไป, stop แรก 1.5×ATR, ค่าใช้จ่าย 0.2%/ขา
// ใช้: node tools/compare.js [ผล.json]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const D = path.join(__dirname, '..', 'docs'), DAY = 864e5;
const DATA_FROM = '2013-10-01', FROM = '2017-01-01', SPLIT = '2024-01-01', COST = 0.002, HOLD_FIX = 60, HOLD_TRAIL = 250, TRAIL = 3, MOM_TOP = 0.7;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(D, 'moo-core.js'), 'utf8') + '\n;this.C = { analyze, ema, rma, trs, rsi };', ctx);
const C = ctx.C, wait = ms => new Promise(r => setTimeout(r, ms));

async function bars(sym) {
  const p1 = Date.parse(DATA_FROM) / 1000, p2 = Math.floor(Date.now() / 1000);
  for (let i = 0; i < 5; i++) {
    try {
      const r = await fetch(`https://query${i % 2 + 1}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${p2}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        const x = (await r.json()).chart.result[0], q = x.indicators.quote[0], off = x.meta.gmtoffset || 0, m = new Map(), reg = (x.meta.currentTradingPeriod || {}).regular || {};
        (x.timestamp || []).forEach((t, k) => {
          if ([q.open[k], q.high[k], q.low[k], q.close[k]].some(v => v == null || v <= 0) || (reg.end && t >= reg.start && Date.now() / 1000 < reg.end)) return;
          const d = new Date((t + off) * 1000).toISOString().slice(0, 10);
          m.set(d, { t: d, d, o: q.open[k], h: q.high[k], l: q.low[k], c: q.close[k], v: q.volume[k] || 0 });
        });
        return [...m.values()];
      }
    } catch (e) {}
    await wait(2000 * (i + 1));
  }
  return [];
}

// คำแนะนำจริงของหมูหยองทุกวัน (หน้าต่าง 3 ปี เหมือนระบบจริง) + ตัวชี้วัดพื้นฐาน
function features(b, from) {
  const c = b.map(x => x.c), h = b.map(x => x.h), l = b.map(x => x.l);
  const e50 = C.ema(c, 50), e200 = C.ema(c, 200), atr = C.rma(C.trs(h, l, c), 14), rsi = C.rsi(c, 14);
  const act = new Array(b.length).fill(null), stop = new Array(b.length).fill(null); let lo = 0;
  for (let i = Math.max(260, b.findIndex(x => x.d >= from)); i < b.length && b[b.length - 1].d >= from; i++) {
    const w = new Date(Date.parse(b[i].d) - 3 * 365.25 * DAY).toISOString().slice(0, 10); while (b[lo].d < w) lo++;
    const A = C.analyze(b.slice(lo, i + 1), null);
    act[i] = A.act === 'รอ' && A.why.startsWith('เพิ่งเกิดสัญญาณ B ในขาขึ้น แต่ R:R') ? 'รอ-RR' : A.act; stop[i] = A.stop;
  }
  const hi55 = c.map((_, i) => i < 55 ? NaN : Math.max(...h.slice(i - 55, i)));
  const mom = c.map((_, i) => i < 252 ? NaN : c[i - 21] / c[i - 252] - 1);   // โมเมนตัม 12 เดือน เว้นเดือนล่าสุด
  const gap = c.map((_, i) => { for (let k = Math.max(1, i - 60); k <= i; k++) if ((Date.parse(b[k].d) - Date.parse(b[k - 1].d)) / DAY > 20) return true; return false; });
  return { e50, e200, atr, rsi, act, stop, hi55, mom, gap };
}

function trade(b, f, e, stop0, mode) {   // mode: fix = เป้า 2R, trail = เลื่อน stop ตาม 3×ATR, live = เหมือนระบบจริง (เป้า 2R + ขาย), rsi = ออกเมื่อ RSI>55
  const en = b[e].o, risk = en - stop0; if (!(risk > 0) || !(risk / en < 0.5)) return null;
  const tgt = en + 2 * risk, max = mode === 'trail' ? HOLD_TRAIL : HOLD_FIX; let st = stop0, top = -Infinity, px = null, why = 'open', x = e;
  for (; x < b.length; x++) {
    if (x > e && ((mode === 'live' && f.act[x - 1] === 'ขาย') || (mode === 'rsi' && f.rsi[x - 1] > 55))) { px = b[x].o; why = 'signal'; break; }
    if (mode === 'trail' && x > e) { top = Math.max(top, b[x - 1].c); st = Math.max(st, top - TRAIL * f.atr[x - 1]); }
    if (b[x].l <= st) { px = Math.min(b[x].o, st); why = 'stop'; break; }
    if ((mode === 'fix' || mode === 'live') && b[x].h >= tgt) { px = Math.max(b[x].o, tgt); why = 'target'; break; }
    if (x - e >= max) { px = b[x].c; why = 'time'; break; }
  }
  if (px == null) { x = b.length - 1; px = b[x].c; }
  const ret = px / en - 1 - 2 * COST;
  return { in: b[e].d, out: b[x].d, e, x, en, px, ret, r: ret * en / risk, why };
}

const isBuy = a => a === 'ซื้อ' || a === 'ทยอยซื้อ';
const up = (b, f, i) => b[i].c > f.e200[i] && f.e50[i] > f.e200[i];
const brk = (b, f, i) => up(b, f, i) && b[i].c > f.hi55[i];
const VAR = {   // [ชื่อ, เงื่อนไขเข้า, วิธีออก]
  now: ['สูตรปัจจุบัน', (b, f, i) => isBuy(f.act[i]), 'live'],
  now_trail: ['ปัจจุบัน + เลื่อน stop ตามราคา', (b, f, i) => isBuy(f.act[i]), 'trail'],
  now_mkt: ['ปัจจุบัน + เฉพาะตลาดขาขึ้น', (b, f, i, m) => isBuy(f.act[i]) && m.up, 'live'],
  now_mom: ['ปัจจุบัน + หุ้นแข็งกว่ากลุ่ม', (b, f, i, m) => isBuy(f.act[i]) && m.strong, 'live'],
  norr: ['สัญญาณ B ไม่กรองแนวต้าน', (b, f, i) => isBuy(f.act[i]) || f.act[i] === 'รอ-RR', 'live'],
  norr_trail: ['สัญญาณ B ไม่กรองแนวต้าน + เลื่อน stop', (b, f, i) => isBuy(f.act[i]) || f.act[i] === 'รอ-RR', 'trail'],
  brk_fix: ['ทะลุจุดสูงสุด 55 วัน + เป้า 1:2', (b, f, i, m) => brk(b, f, i) && m.up, 'fix'],
  brk_trail: ['ทะลุจุดสูงสุด 55 วัน + เลื่อน stop', (b, f, i, m) => brk(b, f, i) && m.up, 'trail'],
  brk_mom: ['ทะลุ 55 วัน + หุ้นแข็งกว่ากลุ่ม + เลื่อน stop', (b, f, i, m) => brk(b, f, i) && m.up && m.strong, 'trail'],
  dip: ['ย่อในขาขึ้น (RSI<40) ออกเมื่อเด้ง', (b, f, i) => up(b, f, i) && f.rsi[i] < 40, 'rsi'],
};
const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN, rd = (x, n = 2) => isFinite(x) ? +x.toFixed(n) : null;

function market(S) {   // ตลาดขาขึ้น = ดัชนีเฉลี่ยเท่ากันของกลุ่มอยู่เหนือค่าเฉลี่ย 200 วัน; strong = โมเมนตัมติด 30% บนของกลุ่มวันนั้น
  const M = {};
  for (const g of new Set(S.map(s => s.g))) {
    const rets = new Map(), moms = new Map();
    S.filter(s => s.g === g).forEach(s => s.b.forEach((x, i) => {
      if (i && !s.f.gap[i]) { const r = rets.get(x.d) || []; r.push(x.c / s.b[i - 1].c - 1); rets.set(x.d, r); }
      if (isFinite(s.f.mom[i])) { const r = moms.get(x.d) || []; r.push(s.f.mom[i]); moms.set(x.d, r); }
    }));
    const ds = [...rets.keys()].sort(); let v = 1; const lv = ds.map(d => v *= 1 + avg(rets.get(d))), ma = C.ema(lv, 200);
    M[g] = { up: new Map(ds.map((d, i) => [d, lv[i] > ma[i]])), cut: new Map([...moms].map(([d, a]) => { a.sort((x, y) => x - y); return [d, a.length >= 5 ? a[Math.floor(a.length * MOM_TOP)] : Infinity]; })), lv: new Map(ds.map((d, i) => [d, lv[i]])) };
  }
  return M;
}
function runVar(S, M, key) {
  const [, cond, mode] = VAR[key], out = [];
  for (const s of S) {
    let busy = -1; const { b, f } = s;
    for (let i = 260; i < b.length - 1; i++) {
      if (b[i].d < FROM || i + 1 <= busy || f.gap[i] || !(f.atr[i] > 0)) continue;
      const m = { up: M[s.g].up.get(b[i].d), strong: f.mom[i] >= (M[s.g].cut.get(b[i].d) ?? Infinity) };
      if (!cond(b, f, i, m)) continue;
      const st = isBuy(f.act[i]) && f.stop[i] < b[i].c && /^(now|norr)/.test(key) ? f.stop[i] : b[i].c - 1.5 * f.atr[i], t = trade(b, f, i + 1, st, mode);
      if (t) { out.push(Object.assign(t, { sym: s.y, g: s.g })); busy = t.x; }
    }
  }
  return out;
}
function baseline(S, mode) {   // เข้าทุกวันแบบไม่เลือก ใช้ stop/ทางออกเดียวกัน → R เฉลี่ยต่อกลุ่มต่อปี
  const B = {};
  for (const s of S) for (let i = 260; i < s.b.length - 1; i++) {
    if (s.b[i].d < FROM || s.f.gap[i] || !(s.f.atr[i] > 0)) continue;
    const t = trade(s.b, s.f, i + 1, s.b[i].c - 1.5 * s.f.atr[i], mode); if (!t || t.why === 'open') continue;
    const k = s.g + '|' + t.in.slice(0, 4), e = B[k] = B[k] || [0, 0]; e[0] += t.r; e[1]++;
  }
  return B;
}
function rng(s) { return () => (s = s * 16807 % 2147483647) / 2147483647; }
function boot(ts, val) {   // ช่วงความเชื่อมั่น 90% สุ่มทั้งเดือน (ไม้เดือนเดียวกันมักขึ้นลงพร้อมกัน)
  const by = {}; ts.forEach(t => (by[t.in.slice(0, 7)] = by[t.in.slice(0, 7)] || []).push(val(t)));
  const ms = Object.values(by), R = rng(42), xs = []; if (ms.length < 5) return null;
  for (let k = 0; k < 2000; k++) { let s = 0, n = 0; for (let j = 0; j < ms.length; j++) { const a = ms[Math.floor(R() * ms.length)]; for (const v of a) { s += v; n++; } } xs.push(s / n); }
  xs.sort((a, b) => a - b); return [rd(xs[100]), rd(xs[1899])];
}
function portfolio(ts, S, from, to) {   // ไม้ละ 10% ของพอร์ต สูงสุด 10 ตัว เหมือนกันทุกสูตร
  const px = {}; S.forEach(s => px[s.y] = new Map(s.b.map(x => [x.d, x.c])));
  const days = [...new Set(S.flatMap(s => s.b.map(x => x.d)))].filter(d => d >= from && d < to).sort(), by = {};
  const ord = t => { let q = 7; for (const ch of t.sym + t.in) q = (q * 31 + ch.charCodeAt(0)) >>> 0; return q; };   // วันเดียวกันหลายตัว: สุ่มแบบคงที่ ไม่เข้าข้างใคร
  ts.filter(t => t.in >= from && t.in < to).sort((a, b) => ord(a) - ord(b)).forEach(t => (by[t.in] = by[t.in] || []).push(t));
  let cash = 100, pos = [], eq = 100, peak = 100, dd = 0; const exp = [];
  for (const d of days) {
    pos = pos.filter(p => p.t.out >= d || (cash += p.v * (1 + p.t.ret), false));
    for (const t of by[d] || []) { const v = eq * 0.1; if (pos.length < 10 && cash >= v) { cash -= v; pos.push({ t, v, last: t.en }); } }
    let mv = 0; pos.forEach(p => { p.last = d === p.t.out ? p.t.px : px[p.t.sym].get(d) || p.last; mv += p.v * p.last / p.t.en; });
    eq = cash + mv; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); exp.push(mv / eq);
  }
  const yrs = days.length ? (Date.parse(days[days.length - 1]) - Date.parse(days[0])) / DAY / 365.25 : 1;
  return { end: rd(eq, 1), per_year_pct: rd(100 * ((eq / 100) ** (1 / yrs) - 1), 1), max_dd_pct: rd(100 * dd, 1), invested_pct: rd(100 * avg(exp), 0) };
}
function stat(ts, base) {
  const c = ts.filter(t => t.why !== 'open'), w = c.filter(t => t.ret > 0), sum = a => a.reduce((s, t) => s + t.r, 0);
  const ex = t => { const e = base[t.g + '|' + t.in.slice(0, 4)]; return t.r - (e ? e[0] / e[1] : 0); };
  return { n: c.length, win: rd(100 * w.length / c.length, 1), ret: rd(100 * avg(c.map(t => t.ret))), R: rd(avg(c.map(t => t.r))), pf: rd(sum(w) / -sum(c.filter(t => t.ret <= 0))), days: rd(avg(c.map(t => t.x - t.e)), 0),
    edge_R: rd(avg(c.map(ex))), R_ci90: boot(c, t => t.r), edge_ci90: boot(c, ex) };
}

const watchlist = () => JSON.parse(fs.readFileSync(path.join(D, 'signals.json'), 'utf8')).items.map(i => ({ y: i.yahoo, g: /\.BK$/.test(i.yahoo) ? 'ไทย' : i.group === 'หุ้นสหรัฐ/ETF' ? 'สหรัฐ' : 'อื่นๆ' }));
async function load(list, from) {   // ดึงราคา + คำนวณคำแนะนำทุกวันตั้งแต่ from (แบ่งงานตามจำนวนคอร์)
  const n = Math.max(1, os.cpus().length), S = (await Promise.all([...Array(n)].map((_, k) => new Promise((ok, no) => { const w = new Worker(__filename, { workerData: { from, list: list.filter((_, i) => i % n === k) } }); w.on('message', ok); w.on('error', no); })))).flat().filter(s => s.b.length > 300);
  return S.sort((a, b) => a.y < b.y ? -1 : 1);
}
async function main() {
  const list = watchlist(), S = await load(list, FROM);
  report(S, list.length, process.argv[2]);
}
function report(S, total, file) {
  const M = market(S), base = {}, T = {}, END = '9999', out = { symbols: S.length, of: total, train: [FROM, SPLIT], test: [SPLIT, 'ล่าสุด'], rows: {} };
  for (const k in VAR) { const m = VAR[k][2]; base[m] = base[m] || baseline(S, m); T[k] = runVar(S, M, k); }
  const inR = (ts, a, b) => ts.filter(t => t.in >= a && t.in < b);
  for (const k in VAR) out.rows[k] = { name: VAR[k][0], train: stat(inR(T[k], FROM, SPLIT), base[VAR[k][2]]), test: stat(inR(T[k], SPLIT, END), base[VAR[k][2]]),
    port_train: portfolio(T[k], S, FROM, SPLIT), port_test: portfolio(T[k], S, SPLIT, END),
    test_groups: Object.fromEntries(['ไทย', 'สหรัฐ', 'อื่นๆ'].map(g => { const x = stat(inR(T[k], SPLIT, END).filter(t => t.g === g), base[VAR[k][2]]); return [g, [x.n, x.win, x.ret, x.R, x.edge_R]]; })),
    years: Object.fromEntries([...Array(10)].map((_, i) => 2017 + i).map(y => { const x = stat(inR(T[k], y + '', y + 1 + ''), base[VAR[k][2]]); return [y, [x.n, x.R, x.edge_R]]; })) };
  const pick = to => Object.keys(VAR).map(k => [k, stat(inR(T[k], FROM, to), base[VAR[k][2]])]).filter(x => x[1].n >= 100).sort((a, b) => b[1].edge_R - a[1].edge_R)[0];
  out.chosen_on_train = (pick(SPLIT) || [])[0];
  const wf = [], wfYears = {}; for (let y = 2020; y <= 2026; y++) { const p = pick(y + ''); if (!p) continue; const ts = inR(T[p[0]], y + '', y + 1 + ''); wfYears[y] = [p[0], ts.length, rd(avg(ts.map(t => t.r)))]; ts.forEach(t => wf.push(Object.assign({ k: p[0] }, t))); }
  const wfv = wf.filter(t => t.why !== 'open').map(t => t.r); out.walk_forward = { years: wfYears, n: wfv.length, R: rd(avg(wfv)), ci90: boot(wf.filter(t => t.why !== 'open'), t => t.r) };
  out.hold = Object.fromEntries(Object.keys(M).map(g => { const v = (a, b) => { const x = [...M[g].lv].filter(([d]) => d >= a && d < b); return rd(100 * (x[x.length - 1][1] / x[0][1] - 1), 0); }; return [g, { train_pct: v(FROM, SPLIT), test_pct: v(SPLIT, END) }]; }));
  for (const k in out.rows) console.log('ROW ' + JSON.stringify({ k, ...out.rows[k] }));
  console.log('SUM ' + JSON.stringify({ ...out, rows: undefined }));
  if (file) fs.writeFileSync(file, JSON.stringify(out));
  return { out, T };
}
if (!isMainThread) (async () => { const r = []; for (const s of workerData.list) { const b = await bars(s.y); await wait(250); if (b.length > 300) r.push({ y: s.y, g: s.g, b, f: features(b, workerData.from) }); } parentPort.postMessage(r); })();
else if (require.main === module) main(); else module.exports = { watchlist, load, portfolio, features, trade, report, VAR, runVar, market, baseline };

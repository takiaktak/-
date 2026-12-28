#!/usr/bin/env node
// 📏 วัดความแม่นย้อนหลังของสมองหมูหยอง (docs/moo-core.js ตัวจริง ไม่แก้สูตร)
// ทุกวันทำการใช้เฉพาะแท่งที่ปิดแล้ว ย้อนหลัง 3 ปี (หน้าต่างเดียวกับระบบจริง) → เข้าที่ราคาเปิดวันถัดไป
// ออก: stop ของหมูหยอง / เป้า R:R 1:2 / คำแนะนำเป็น "ขาย" (เปิดวันถัดไป) / ครบ 60 แท่ง; แท่งเดียวกันโดนทั้งคู่ = นับว่าโดน stop
// ไม่รวมไฟตลาด Sense (ไม่มีข้อมูลย้อนหลัง). ใช้: node tools/backtest.js [ไฟล์ผล.json]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const D = path.join(__dirname, '..', 'docs'), DAY = 864e5, YEARS = 3, MAX_HOLD = 60, COST = 0.002, FWD = 20;
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(D, 'moo-core.js'), 'utf8') + '\n;this.analyze = analyze;', ctx);
const wait = ms => new Promise(r => setTimeout(r, ms)), BUY = a => a === 'ซื้อ' || a === 'ทยอยซื้อ';

async function bars(sym) {
  const p2 = Math.floor(Date.now() / 1000), p1 = p2 - Math.round((YEARS * 2 + 0.3) * 365 * 86400);
  for (let i = 0; i < 4; i++) {
    try {
      const r = await fetch(`https://query${i % 2 + 1}.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(sym)}?period1=${p1}&period2=${p2}&interval=1d`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
      if (r.ok) {
        const x = (await r.json()).chart.result[0], q = x.indicators.quote[0], off = x.meta.gmtoffset || 0, m = new Map();
        const reg = (x.meta.currentTradingPeriod || {}).regular || {};
        (x.timestamp || []).forEach((t, k) => {
          if ([q.open[k], q.high[k], q.low[k], q.close[k]].some(v => v == null)) return;
          if (reg.end && t >= reg.start && Date.now() / 1000 < reg.end) return;
          const d = new Date((t + off) * 1000).toISOString().slice(0, 10);
          m.set(d, { t: d, d, o: q.open[k], h: q.high[k], l: q.low[k], c: q.close[k], v: q.volume[k] || 0 });
        });
        return [...m.values()];
      }
    } catch (e) {}
    await wait(1500 * (i + 1));
  }
  return [];
}

// ไม้เดียว: เข้าเปิดแท่ง e, stop คงที่, เป้า 2R
function trade(b, e, stop, acts) {
  const en = b[e].o, risk = en - stop; if (!(risk > 0)) return null;
  const tgt = en + 2 * risk; let px = null, why = '', x = e;
  for (; x < b.length; x++) {
    if (x > e && acts && acts[x - 1] === 'ขาย') { px = b[x].o; why = 'ขาย'; break; }
    if (b[x].l <= stop) { px = Math.min(b[x].o, stop); why = 'stop'; break; }
    if (b[x].h >= tgt) { px = Math.max(b[x].o, tgt); why = 'target'; break; }
    if (x - e >= MAX_HOLD) { px = b[x].c; why = 'time'; break; }
  }
  if (px == null) { x = b.length - 1; px = b[x].c; why = 'open'; }
  const ret = px / en - 1 - 2 * COST;
  return { in: b[e].d, out: b[x].d, e, x, en, px, stop, ret, r: ret * en / risk, why };
}
const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : NaN, rd = (x, n = 2) => isFinite(x) ? +x.toFixed(n) : null;
function stats(ts) {
  const c = ts.filter(t => t.why !== 'open'), w = c.filter(t => t.ret > 0), l = c.filter(t => t.ret <= 0);
  let run = 0, worst = 0; [...c].sort((a, b) => a.out < b.out ? -1 : 1).forEach(t => { run = t.ret <= 0 ? run + 1 : 0; worst = Math.max(worst, run); });
  const why = {}; ts.forEach(t => why[t.why] = (why[t.why] || 0) + 1);
  return { n: c.length, win_pct: rd(100 * w.length / c.length, 1), avg_ret_pct: rd(100 * avg(c.map(t => t.ret))), avg_R: rd(avg(c.map(t => t.r))),
    profit_factor: rd(w.reduce((s, t) => s + t.r, 0) / -l.reduce((s, t) => s + t.r, 0)), worst_pct: c.length ? rd(100 * Math.min(...c.map(t => t.ret))) : null, max_loss_streak: worst, avg_days: rd(avg(c.map(t => t.x - t.e)), 0), exits: why };
}
// พอร์ตจำลอง: ลงตาม % ที่หมูหยองบอก เงินไม่พอ = ข้าม, ตีมูลค่าทุกวันด้วยราคาปิด
function portfolio(ts, data) {
  const days = [...new Set(Object.values(data).flatMap(b => b.map(x => x.d)))].sort(), px = {};
  for (const [s, b] of Object.entries(data)) { px[s] = new Map(b.map(x => [x.d, x.c])); }
  const first = ts.reduce((m, t) => t.in < m ? t.in : m, '9999'); let cash = 100, pos = [], peak = 100, dd = 0, eq = 100, taken = 0, skipped = 0, expo = [];
  const by = {}; ts.forEach(t => (by[t.in] = by[t.in] || []).push(t));
  for (const d of days) {
    if (d < first) continue;
    pos.filter(p => p.t.out < d).forEach(p => { cash += p.v * (1 + p.t.ret); }); pos = pos.filter(p => p.t.out >= d);
    for (const t of by[d] || []) { const v = eq * t.alloc / 100; if (v <= cash && v > 0) { cash -= v; pos.push({ t, v, last: t.en }); taken++; } else skipped++; }
    let mv = 0; pos.forEach(p => { p.last = d === p.t.out ? p.t.px : px[p.t.sym].get(d) || p.last; mv += p.v * p.last / p.t.en; });
    eq = cash + mv; peak = Math.max(peak, eq); dd = Math.min(dd, eq / peak - 1); expo.push(mv / eq);
  }
  return { end_value_from_100: rd(eq, 1), max_drawdown_pct: rd(dd * 100, 1), avg_invested_pct: rd(100 * avg(expo), 0), taken, skipped };
}

function run(sym, group, b, start) {
  const acts = new Array(b.length).fill(null), info = new Array(b.length).fill(null); let lo = 0, s = b.findIndex(x => x.d >= start);
  if (s < 0) return null; s = Math.max(s, 260);
  for (let i = s; i < b.length; i++) {
    const from = new Date(Date.parse(b[i].d) - YEARS * 365.25 * DAY).toISOString().slice(0, 10); while (b[lo].d < from) lo++;
    const A = ctx.analyze(b.slice(lo, i + 1), null); acts[i] = A.act; info[i] = { stop: A.stop, alloc: A.alloc, atr: A.atr };
  }
  const T = [], base = [], fwd = {}; let busy = -1;
  for (let i = s; i < b.length - 1; i++) {
    if (i + FWD < b.length) (fwd[acts[i]] = fwd[acts[i]] || []).push(b[i + FWD].c / b[i].c - 1);
    const rnd = trade(b, i + 1, b[i].c - 1.5 * info[i].atr, null); if (rnd) base.push(rnd);   // เทียบ: เข้าทุกวันไม่เลือก stop/เป้าแบบเดียวกัน
    if (i + 1 > busy && BUY(acts[i])) { const t = trade(b, i + 1, info[i].stop, acts); if (t) { T.push(Object.assign(t, { sym, group, act: acts[i], alloc: info[i].alloc })); busy = t.x; } }
  }
  return { T, base, fwd, hold: b[b.length - 1].c / b[s].c - 1, days: b.length - s };
}

async function main() {
  const start = new Date(Date.now() - YEARS * 365.25 * DAY).toISOString().slice(0, 10);
  const list = JSON.parse(fs.readFileSync(path.join(D, 'signals.json'), 'utf8')).items;
  const data = {}, T = [], base = {}, fwd = {}, hold = {}, bad = [];
  for (const it of list) {
    const b = await bars(it.yahoo); await wait(150);
    const g = /\.BK$/.test(it.yahoo) ? 'หุ้นไทย' : it.group === 'หุ้นสหรัฐ/ETF' ? 'หุ้นสหรัฐ' : 'อื่นๆ';
    const r = b.length > 300 ? run(it.yahoo, g, b, start) : null; if (!r) { bad.push(it.yahoo); continue; }
    data[it.yahoo] = b; T.push(...r.T); (base[g] = base[g] || []).push(...r.base); (hold[g] = hold[g] || []).push(r.hold);
    for (const [a, x] of Object.entries(r.fwd)) { const k = g + '|' + a; fwd[k] = (fwd[k] || []).concat(x); }
  }
  const sel = f => stats(T.filter(f)), groups = Object.keys(base), mid = new Date(Date.now() - YEARS / 2 * 365.25 * DAY).toISOString().slice(0, 10);
  const out = { from: start, symbols: Object.keys(data).length, skipped: bad, cost_per_side_pct: COST * 100, all: stats(T),
    by_act: { 'ซื้อ': sel(t => t.act === 'ซื้อ'), 'ทยอยซื้อ': sel(t => t.act === 'ทยอยซื้อ') },
    by_group: Object.fromEntries(groups.map(g => [g, sel(t => t.group === g)])), first_half: sel(t => t.in < mid), second_half: sel(t => t.in >= mid),
    by_year: Object.fromEntries([...new Set(T.map(t => t.in.slice(0, 4)))].sort().map(y => [y, sel(t => t.in.slice(0, 4) === y)])),
    baseline_every_day: Object.fromEntries(groups.map(g => [g, stats(base[g])])), buy_hold_avg_pct: Object.fromEntries(groups.map(g => [g, rd(100 * avg(hold[g]), 1)])),
    fwd20_avg_pct: Object.fromEntries(Object.entries(fwd).map(([k, x]) => [k, { n: x.length, avg: rd(100 * avg(x)), up_pct: rd(100 * x.filter(v => v > 0).length / x.length, 0) }])),
    portfolio: portfolio(T, data), portfolio_th: portfolio(T.filter(t => t.group === 'หุ้นไทย'), data) };
  console.log('BACKTEST ' + JSON.stringify(out));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(Object.assign({ trades: T }, out)));
}
if (require.main === module) main(); else module.exports = { trade, stats, run, portfolio, bars };

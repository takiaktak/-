#!/usr/bin/env node
// 🔬 ทดลองวิธีลงทุนแบบถือเป็นเดือน แยกจากสูตรหมูหยอง (ไม่แก้ docs/ ไม่ commit อะไร)
// กติกาล็อกก่อนเห็นผล:
//  1) ตัดสินใจจากราคาปิดวันสุดท้ายของเดือน ซื้อขายที่ราคาเปิดวันทำการถัดไป ต้นทุน 0.2% ต่อขา
//  2) เลือกวิธีจากปี 2017–2023 เท่านั้น ด้วยผลตอบแทนต่อความผันผวนที่ชนะการถือเท่ากันทุกตัว
//  3) ผ่านเมื่อช่วง 2024 ถึงปัจจุบัน ชนะการถือเท่ากันทุกตัว โดยช่วงความเชื่อมั่นที่ปรับตามจำนวนวิธีไม่คร่อมศูนย์
//  ข้อจำกัด: รายชื่อคือตัวที่อยู่ในรายการวันนี้ ผลทุกวิธีจึงดูดีเกินจริง และปี 2024 ขึ้นไปเคยถูกดูมาแล้วใน compare.js จึงต้องจดผลเดินหน้าซ้ำ
'use strict';
const FROM = '2017-01-01', SPLIT = '2024-01-01', COST = 0.002, END = '9999';
const avg = a => a.reduce((s, v) => s + v, 0) / a.length, rd = (x, n = 2) => isFinite(x) ? +x.toFixed(n) : null;
function prep(s) {   // ตัวชี้วัดใช้แท่งถึง i เท่านั้น
  const { b } = s, c = b.map(x => x.c), sum = [0]; c.forEach((v, i) => sum.push(sum[i] + v));
  return { ...s, idx: new Map(b.map((x, i) => [x.d, i])), ma: i => i < 199 ? NaN : (sum[i + 1] - sum[i - 199]) / 200, mom: i => i < 252 ? NaN : c[i - 21] / c[i - 252] - 1,
    vol: i => { if (i < 64) return NaN; const r = []; for (let k = i - 62; k <= i; k++) r.push(Math.log(c[k] / c[k - 1])); const m = avg(r); return Math.sqrt(avg(r.map(x => (x - m) ** 2))); } };
}
const top = (a, f, share) => [...a].sort((x, y) => f(y) - f(x)).slice(0, Math.max(1, Math.round(a.length * share)));
const RULES = {   // รับรายการ {s,i} ที่มีข้อมูลครบ คืนตัวที่ถือ น้ำหนักตัวละ 1/จำนวนทั้งหมดที่เลือกได้ หรือ 1/จำนวนที่เลือก
  trend: ['ถือเฉพาะตัวที่ราคาเหนือค่าเฉลี่ย 200 วัน ที่เหลือเป็นเงินสด', a => a.filter(x => x.c > x.ma).map(x => [x, 1 / a.length])],
  mom: ['ถือ 30% ที่แข็งสุดในรอบ 12 เดือนของกลุ่ม', a => { const t = top(a, x => x.mom, .3); return t.map(x => [x, 1 / t.length]); }],
  mom_trend: ['แข็งสุด 30% และเหนือค่าเฉลี่ย 200 วัน ไม่ผ่านเป็นเงินสด', a => { const t = top(a, x => x.mom, .3); return t.filter(x => x.c > x.ma && x.mom > 0).map(x => [x, 1 / t.length]); }],
  calm_trend: ['ผันผวนน้อยสุด 30% และเหนือค่าเฉลี่ย 200 วัน', a => { const t = top(a, x => -x.vol, .3); return t.filter(x => x.c > x.ma).map(x => [x, 1 / t.length]); }]
};
const HOLD = a => a.map(x => [x, 1 / a.length]);
function simulate(S, rule) {   // ผลตอบแทนรายเดือนจากราคาเปิดวันแรกหลังตัดสินใจ ถึงราคาเปิดรอบถัดไป
  const cal = [...new Set(S.flatMap(s => s.b.map(x => x.d)))].sort(), ends = cal.filter((d, i) => i < cal.length - 1 && d.slice(0, 7) !== cal[i + 1].slice(0, 7)), out = []; let w = new Map();
  const entry = (s, i) => i + 1 < s.b.length && (Date.parse(s.b[i + 1].d) - Date.parse(s.b[i].d)) / 864e5 <= 15 ? s.b[i + 1].o : null;
  const at = (s, d) => { let i = s.idx.get(d); for (let k = 1; i === undefined && k <= 10; k++) i = s.idx.get(new Date(Date.parse(d) - k * 864e5).toISOString().slice(0, 10)); return i; };
  for (let m = 0; m < ends.length - 1; m++) {
    if (ends[m] < '2016-12-01') continue;
    const a = S.map(s => { const i = at(s, ends[m]); if (i === undefined) return null; const x = { s, i, c: s.b[i].c, ma: s.ma(i), mom: s.mom(i), vol: s.vol(i), in: entry(s, i) }, j = at(s, ends[m + 1]); if (![x.ma, x.mom, x.vol].every(isFinite) || !(x.in > 0)) return null; x.out = j !== undefined && j > i ? entry(s, j) ?? s.b[j].c : s.b[s.b.length - 1].c; return x; }).filter(Boolean);
    if (a.length < 5) continue;
    const pick = rule(a), next = new Map(pick.map(([x, v]) => [x.s.y, v])); let turn = 0; for (const k of new Set([...w.keys(), ...next.keys()])) turn += Math.abs((next.get(k) || 0) - (w.get(k) || 0));
    const gross = pick.reduce((t, [x, v]) => t + v * (x.out / x.in - 1), 0), r = gross - turn * COST;
    out.push({ d: ends[m], r, n: pick.length, turn }); w = new Map(pick.map(([x, v]) => [x.s.y, v * (x.out / x.in) / (1 + gross)]));
  }
  return out;
}
function measure(m) {
  let v = 1, p = 1, dd = 0; for (const x of m) { v *= 1 + x.r; p = Math.max(p, v); dd = Math.min(dd, v / p - 1); }
  const r = m.map(x => x.r), a = avg(r), sd = Math.sqrt(avg(r.map(x => (x - a) ** 2)));
  return { months: m.length, per_year_pct: rd(100 * (v ** (12 / m.length) - 1), 1), max_dd_pct: rd(100 * dd, 1), ratio: rd(a / sd * Math.sqrt(12)), turnover_pct: rd(100 * avg(m.map(x => x.turn)), 0) };
}
const rng = s => () => (s = s * 16807 % 2147483647) / 2147483647;
function ci(diff, tests) {   // สุ่มเป็นก้อน 3 เดือน ปรับตามจำนวนวิธีที่ลอง (ระดับรวม 10%)
  const R = rng(42), xs = [], n = diff.length, a = .1 / tests / 2; for (let k = 0; k < 20000; k++) { let t = 0; for (let j = 0; j < n;) { const s = Math.floor(R() * n); for (let q = 0; q < 3 && j < n; q++, j++) t += diff[(s + q) % n]; } xs.push(t / n); }
  xs.sort((x, y) => x - y); return [rd(1200 * xs[Math.floor(a * xs.length)], 1), rd(1200 * xs[Math.ceil((1 - a) * xs.length) - 1], 1)];
}
function report(raw) {
  const S = raw.map(prep), groups = { รวม: S, ...Object.fromEntries([...new Set(S.map(s => s.g))].map(g => [g, S.filter(s => s.g === g)])) }, out = { symbols: S.length, from: FROM, split: SPLIT, groups: {} }, tests = Object.keys(RULES).length * Object.keys(groups).length;
  for (const [g, L] of Object.entries(groups)) {
    const cut = (m, a, b) => m.filter(x => x.d >= a && x.d < b), base = simulate(L, HOLD), row = { hold: { train: measure(cut(base, FROM, SPLIT)), test: measure(cut(base, SPLIT, END)) }, rules: {} };
    for (const [k, [name, f]] of Object.entries(RULES)) {
      const m = simulate(L, f), d = new Map(base.map(x => [x.d, x.r])), diff = (a, b) => cut(m, a, b).map(x => x.r - d.get(x.d));
      row.rules[k] = { name, train: measure(cut(m, FROM, SPLIT)), test: measure(cut(m, SPLIT, END)), test_extra_per_year_pct: rd(1200 * avg(diff(SPLIT, END)), 1), test_ci: ci(diff(SPLIT, END), tests) };
    }
    const best = Object.entries(row.rules).sort((a, b) => b[1].train.ratio - a[1].train.ratio)[0]; row.chosen = best[1].train.ratio > row.hold.train.ratio ? best[0] : null;
    row.passed = !!row.chosen && row.rules[row.chosen].test_ci[0] > 0 && row.rules[row.chosen].test.ratio > row.hold.test.ratio; out.groups[g] = row;
  }
  return out;
}
module.exports = { prep, simulate, measure, ci, report, RULES, HOLD };
if (require.main === module) (async () => {
  const C = require('./compare.js'), list = C.watchlist(), S = await C.load(list, END), out = report(S); out.of = list.length;
  console.log('RESEARCH ' + JSON.stringify(out)); if (process.argv[2]) require('fs').writeFileSync(process.argv[2], JSON.stringify(out));
})();

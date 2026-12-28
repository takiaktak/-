#!/usr/bin/env node
// 🎲 เทียบ % จาก docs/moo-sim.js กับสิ่งที่เกิดจริงย้อนหลัง 3 ปี (ทุก 20 แท่ง หุ้นในรายการหมูหยอง) ก่อนให้ผู้ใช้เห็นตัวเลข
// ณ วันนั้นใช้เฉพาะแท่งที่ปิดแล้ว แผน = Stop 1.5×ATR เป้า 2 เท่าของความเสี่ยง ภายใน 60 แท่ง แท่งเดียวโดนทั้งคู่ = Stop
// ใช้: node tools/sim_check.js [ไฟล์ผล.json]
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), D = path.join(__dirname, '..', 'docs');
const { bars } = require('./backtest.js');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(['moo-core.js', 'moo-sim.js'].map(f => fs.readFileSync(path.join(D, f), 'utf8')).join('\n') + '\n;this.sim = MOOSIM; this.atrOf = b => rma(trs(b.map(x => x.h), b.map(x => x.l), b.map(x => x.c)), 14);', ctx);
const STEP = 20, HOLD = 60, avg = a => a.reduce((s, x) => s + x, 0) / a.length, r3 = x => Math.round(x * 1000) / 1000;

function actual(b, i, stop, target) {
  for (let k = i + 1; k <= i + HOLD; k++) { if (b[k].l <= stop) return 'stop'; if (b[k].h >= target) return 'target'; }
  return 'none';
}
async function main() {
  const list = JSON.parse(fs.readFileSync(path.join(D, 'signals.json'), 'utf8')).items, S = [], bad = [];
  for (const it of list) {
    const b = await bars(it.yahoo); if (b.length < 400) { bad.push(it.yahoo); continue; }
    const atr = ctx.atrOf(b), start = Math.max(260, b.length - 750);
    for (let i = start; i + HOLD < b.length; i += STEP) {
      const w = b.slice(i - 251, i + 1), st = b[i].c - 1.5 * atr[i], s = ctx.sim.run(w, st, { runs: 2000 }), raw = ctx.sim.run(w, st, { runs: 2000, raw: true }); if (!s) continue;
      S.push({ d: b[i].d, p: s.pTarget, raw: raw.pTarget, ps: s.pStop, a: actual(b, i, s.stop, s.target) });
    }
  }
  const hit = x => x.a === 'target' ? 1 : 0, base = avg(S.map(hit));
  const edges = [0, .25, .3, .35, .4, .45, 1.01];
  const score = k => ({ predicted: r3(avg(S.map(x => x[k]))), brier: r3(avg(S.map(x => (x[k] - hit(x)) ** 2))),
    bins: edges.slice(0, -1).map((lo, i) => { const g = S.filter(x => x[k] >= lo && x[k] < edges[i + 1]); return g.length ? { from: lo, n: g.length, predicted: r3(avg(g.map(x => x[k]))), actual: r3(avg(g.map(hit))) } : null; }).filter(Boolean) });
  const out = { symbols: list.length - bad.length, skipped: bad, samples: S.length, actual_target: r3(base), predicted_stop: r3(avg(S.map(x => x.ps))), actual_stop: r3(avg(S.map(x => x.a === 'stop' ? 1 : 0))),
    brier_constant: r3(avg(S.map(x => (base - hit(x)) ** 2))), neutral: score('p'), raw_like_clip: score('raw') };
  console.log('SIM_CHECK ' + JSON.stringify(out, null, 1));
  if (process.argv[2]) fs.writeFileSync(process.argv[2], JSON.stringify(out));
  if (S.length < 500) process.exit(1);
}
if (require.main === module) main(); else module.exports = { actual };

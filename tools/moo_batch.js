#!/usr/bin/env node
// 🐷 รัน "สมองหมูหยอง" ตัวเดียวกับหน้า chart.html และบอท LINE (docs/moo-core.js) กับหลายหุ้นพร้อมกัน
// ใช้: node tools/moo_batch.js in.json out.json   (in = {"SYM": [{t,d,o,h,l,c,v}, ...]})
// ห้ามคำนวณแนวโน้ม/คำแนะนำเองที่อื่น ให้แก้ที่ docs/moo-core.js ที่เดียว
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const src = fs.readFileSync(path.join(__dirname, '..', 'docs', 'moo-core.js'), 'utf8');
const ctx = {};
vm.createContext(ctx);
vm.runInContext(src + '\n;this.__analyze = analyze; this.__P = P; this.__senseFor = senseFor;', ctx);
const input = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
// 🧭 Sense ตลาด (ไฟล์เดียวกับที่หน้า chart.html และบอท LINE อ่าน) ไม่มีไฟล์ = ไม่มีไฟตลาด
let SENSE = null; try { if (process.argv[4]) SENSE = JSON.parse(fs.readFileSync(process.argv[4], 'utf8')); } catch (e) { SENSE = null; }
const num = (s) => { const m = String(s).replace(/,/g, '').match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
const out = {};
for (const [sym, bars] of Object.entries(input)) {
  try {
    const A = ctx.__analyze(bars, ctx.__senseFor(SENSE, sym));
    const row = Object.fromEntries(A.rows);
    const alloc = row['สัดส่วนเงิน'] || '';
    const sm = alloc.match(/คะแนน (\d)\/7/);
    out[sym] = {
      act: A.act, trend: A.trendTxt, why: A.why,
      alloc_pct: A.alloc != null ? A.alloc : num(alloc), score7: A.score != null ? A.score : (sm ? Number(sm[1]) : null),
      stop: A.stop != null && !isNaN(A.stop) ? A.stop : (A.lastSig === 1 && !isNaN(A.sigStop) ? A.sigStop : num((row['Stop / เป้า'] || '').replace('ถ้าซื้อตอนนี้ Stop', ''))),
      target: A.target != null && !isNaN(A.target) ? A.target : (A.lastSig === 1 && !isNaN(A.sigTarget) ? A.sigTarget : null),
      date: A.date || null,
      last_sig: A.lastSig === 1 ? 'B' : A.lastSig === -1 ? 'S' : null,
      sig_bars_ago: (String(row['สัญญาณล่าสุด']).match(/\((\d+) แท่งก่อน\)/) || [])[1] != null ? Number(String(row['สัญญาณล่าสุด']).match(/\((\d+) แท่งก่อน\)/)[1]) : null,
      signal_txt: row['สัญญาณล่าสุด'], rr: row['R:R ถึงแนวต้าน'], support: row['แนวรับใกล้สุด'], resistance: row['แนวต้านใกล้สุด'],
      brief: A.brief, sense: A.sense,
    };
  } catch (e) { out[sym] = { error: String(e && e.message || e) }; }
}
fs.writeFileSync(process.argv[3], JSON.stringify(out));
console.log('moo_batch: ' + Object.keys(out).length + ' symbols');

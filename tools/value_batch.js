#!/usr/bin/env node
// 💎 ตัววัดมูลค่าของทุกหุ้นในรายการหมูหยอง (docs/signals.json) → docs/values.json
// ใช้สูตรจาก docs/moo-value.js ตัวเดียวกับ LINE หน้ากราฟ และเว็บสมาชิก ห้ามคำนวณเองที่อื่น
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm');
const D = path.join(__dirname, '..', 'docs');
const ctx = {}; vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(D, 'moo-value.js'), 'utf8') + '\n;this.M = MOOV;', ctx);
const M = ctx.M, now = Date.now();
const wait = ms => new Promise(r => setTimeout(r, ms));
async function get(u) {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(i % 2 ? u.replace('query1', 'query2') : u, { headers: { 'User-Agent': 'Mozilla/5.0' } }); if (r.ok) return await r.json(); if (r.status === 404) return null; } catch (e) {}
    await wait(1500 * (i + 1));
  }
  return null;
}
(async () => {
  const syms = JSON.parse(fs.readFileSync(path.join(D, 'signals.json'), 'utf8')).items.map(i => i.yahoo).filter(M.applies);
  const items = {}, bad = [];
  for (const s of syms) {
    const [ts, ch, se] = await Promise.all(M.urls(s, now).map(get));
    if (!ts || !ch) { bad.push(s); continue; }
    const p = M.fxPair(ts, ch), v = M.build(s, ts, ch, se, p ? await get(M.fxUrl(p)) : null, now);
    if (v.ok) { delete v.hist; delete v.rows; delete v.votes; delete v.chk; items[s] = v; }
    await wait(150);
  }
  const n = Object.keys(items).length;
  console.log('values: ' + n + ' ok, failed ' + bad.join(' '));
  if (n < 60) { console.error('too few results, keep the old file'); process.exit(1); }
  const g = k => Object.values(items).filter(v => M.group(v.sym) === k);
  const out = { generated_utc: new Date(now).toISOString(), generated_bkk: new Date(now + 7 * 36e5).toISOString().slice(0, 16).replace('T', ' '), rules: 'docs/moo-value.js; ข้อมูลเสริม ห้ามเปลี่ยน items[].moo.act จาก signals.json', med: { th: M.medians(g('th'), 'หุ้นไทยในรายการหมูหยอง'), us: M.medians(g('us'), 'หุ้นสหรัฐในรายการหมูหยอง') }, failed: bad, items };
  fs.writeFileSync(path.join(D, 'values.json'), JSON.stringify(out));
})();

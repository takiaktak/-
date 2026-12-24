#!/usr/bin/env node
// 📝 จดผลบนกระดาษ (ไม่ใช้เงินจริง ไม่เปลี่ยนคำแนะนำในระบบ): สูตรปัจจุบัน เทียบกับ ทะลุจุดสูงสุด 55 วัน + เลื่อน stop
// paper/log.json = สัญญาณที่จดไว้วันนั้น เพิ่มได้อย่างเดียว ห้ามแก้ย้อนหลัง; paper/README.md + summary.json = ผลที่คำนวณใหม่ทุกวันจาก log
// กติกาซื้อขายใช้โค้ดเดียวกับตัวทดสอบ (tools/compare.js): เข้าเปิดวันถัดไป, stop แรก 1.5×ATR, 0.2%/ขา, พอร์ตจำลองไม้ละ 10% สูงสุด 10 ตัว
'use strict';
const fs = require('fs'), path = require('path'), X = require('./compare.js');
const START = '2026-12-25', RULES = ['now', 'brk_trail'], DIR = path.join(__dirname, '..', 'paper');
const isBuy = a => a === 'ซื้อ' || a === 'ทยอยซื้อ', rd = (v, n = 2) => isFinite(v) ? +v.toFixed(n) : null;

function record(log, S, now) {   // จดเฉพาะแท่งที่ปิดแล้วและยังไม่เคยจด
  const M = X.market(S);
  for (const s of S) {
    const { b, f } = s, last = log.last[s.y] || '';
    for (let i = 260; i < b.length; i++) {
      const d = b[i].d; if (d < START || d <= last) continue;
      log.last[s.y] = d;
      if (f.act[i] === 'ขาย') log.sells.push({ d, sym: s.y });
      if (f.gap[i] || !(f.atr[i] > 0)) continue;
      const m = { up: M[s.g].up.get(d), strong: false };
      for (const rule of RULES) if (X.VAR[rule][1](b, f, i, m)) {
        const stop = rule === 'now' && isBuy(f.act[i]) && f.stop[i] < b[i].c ? f.stop[i] : b[i].c - 1.5 * f.atr[i];
        log.signals.push({ d, rule, sym: s.y, g: s.g, close: b[i].c, stop: +stop.toPrecision(8), seen: now });
      }
    }
  }
}
function evaluate(log, S) {   // คิดผลจากสัญญาณที่จดไว้เท่านั้น
  const by = new Map(S.map(s => [s.y, s])), sells = new Set(log.sells.map(x => x.sym + x.d)), out = {}, missing = new Set();
  for (const rule of RULES) {
    const ts = [], busy = {}; let pending = 0;
    for (const g of log.signals.filter(x => x.rule === rule).sort((a, b) => a.d < b.d ? -1 : a.d > b.d ? 1 : 0)) {
      const s = by.get(g.sym), i = s ? s.b.findIndex(x => x.d === g.d) : -1;
      if (i < 0) { missing.add(g.sym); continue; }
      if (i + 1 <= (busy[g.sym] ?? -1)) continue;            // ยังถือไม้เดิมอยู่
      if (i + 1 >= s.b.length) { pending++; continue; }      // รอราคาเปิดวันถัดไป
      const f = { ...s.f, act: s.b.map(x => sells.has(g.sym + x.d) ? 'ขาย' : null) };
      const t = X.trade(s.b, f, i + 1, g.stop * s.b[i].c / g.close, X.VAR[rule][2]);   // ปรับ stop ถ้ามีการแตกพาร์หลังจด
      if (!t) continue;
      busy[g.sym] = t.why === 'open' ? Infinity : t.x;
      ts.push({ ...t, sym: g.sym, g: g.g, out: t.why === 'open' ? '9999' : t.out });
    }
    const c = ts.filter(t => t.why !== 'open'), a = v => v.reduce((x, y) => x + y, 0) / v.length;
    out[rule] = { name: X.VAR[rule][0], signals: log.signals.filter(x => x.rule === rule).length, pending, open: ts.length - c.length, closed: c.length, win_pct: rd(100 * c.filter(t => t.ret > 0).length / c.length, 1), avg_ret_pct: rd(100 * a(c.map(t => t.ret))), avg_R: rd(a(c.map(t => t.r))),
      port: X.portfolio(ts, S, START, '9999'), trades: ts.map(t => ({ sym: t.sym, in: t.in, entry: t.en, out: t.why === 'open' ? null : t.out, price: t.px, ret_pct: rd(100 * t.ret), R: rd(t.r), why: t.why })) };
  }
  const hold = {};
  for (const g of ['ไทย', 'สหรัฐ', 'อื่นๆ']) { const r = S.filter(s => s.g === g).map(s => { const i = s.b.findIndex(x => x.d >= START); return i < 1 ? NaN : s.b[s.b.length - 1].c / s.b[i - 1].c - 1; }).filter(isFinite); hold[g] = r.length ? rd(100 * r.reduce((x, y) => x + y, 0) / r.length, 1) : null; }
  return { start: START, rules: out, hold_pct: hold, missing: [...missing] };
}
const WHY = { stop: 'ชน stop', target: 'ถึงเป้า', signal: 'สัญญาณออก', time: 'ครบเวลา', open: 'ยังถือ' }, n = v => v == null ? '-' : v, pc = v => v == null ? '-' : v + '%';
function readme(R, now) {
  const r = Object.values(R.rules), bkk = new Date(Date.parse(now) + 7 * 36e5).toISOString().slice(0, 16).replace('T', ' ');
  return `# 📝 จดผลบนกระดาษ\n\nการจำลองเพื่อวัดสูตร ไม่ใช้เงินจริง และไม่ใช่คำแนะนำให้ซื้อหรือขาย เริ่มจดจากแท่งวันที่ ${R.start} อัปเดต ${bkk} น. (เวลาไทย)\n\n| | ${r.map(x => x.name).join(' | ')} |\n|---|${r.map(() => '---').join('|')}|\n` +
    [['พอร์ตจำลอง (เริ่ม 100)', x => n(x.port.end)], ['ติดลบลึกสุด', x => pc(x.port.max_dd_pct)], ['ไม้ที่จบแล้ว', x => x.closed], ['ชนะ', x => x.closed ? x.win_pct + '%' : '-'], ['R เฉลี่ยต่อไม้', x => n(x.avg_R)], ['ยังถือ', x => x.open], ['รอเข้าวันถัดไป', x => x.pending]].map(([k, f]) => `| ${k} | ${r.map(f).join(' | ')} |\n`).join('') +
    `\nถือเฉย ๆ ทุกตัวเท่ากันตั้งแต่วันเริ่ม: ไทย ${pc(R.hold_pct['ไทย'])}, สหรัฐ ${pc(R.hold_pct['สหรัฐ'])}, อื่นๆ ${pc(R.hold_pct['อื่นๆ'])}\n` +
    (R.missing.length ? `\n⚠️ รอบนี้ดึงราคาไม่ได้: ${R.missing.join(', ')}\n` : '') +
    r.map(x => `\n## ${x.name}\n\n` + (x.trades.length ? '| ตัว | เข้า | ราคาเข้า | ออก | ราคาล่าสุด/ออก | ผล | R | สถานะ |\n|---|---|---|---|---|---|---|---|\n' + x.trades.slice().reverse().slice(0, 60).map(t => `| ${t.sym} | ${t.in} | ${rd(t.entry, 4)} | ${t.out || '-'} | ${rd(t.price, 4)} | ${t.ret_pct}% | ${t.R} | ${WHY[t.why]} |\n`).join('') : 'ยังไม่มีไม้\n')).join('');
}
async function main() {
  const file = path.join(DIR, 'log.json'), log = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : { start: START, last: {}, sells: [], signals: [] };
  const list = X.watchlist(), known = new Set(list.map(x => x.y));
  log.signals.forEach(s => known.has(s.sym) || (known.add(s.sym), list.push({ y: s.sym, g: s.g })));   // ตัวที่ถูกถอดจากรายการยังต้องตามผลต่อ
  const S = await X.load(list, START), now = new Date().toISOString();
  if (S.length < list.length * 0.9) throw new Error(`ดึงราคาได้ ${S.length}/${list.length} ตัว ไม่จดรอบนี้`);
  record(log, S, now); const R = evaluate(log, S);
  fs.mkdirSync(DIR, { recursive: true });
  fs.writeFileSync(file, JSON.stringify(log, null, 1)); fs.writeFileSync(path.join(DIR, 'summary.json'), JSON.stringify({ updated: now, ...R }, null, 1)); fs.writeFileSync(path.join(DIR, 'README.md'), readme(R, now));
  console.log(`PAPER symbols=${S.length}/${list.length} signals=${log.signals.length} sells=${log.sells.length}`, JSON.stringify(Object.fromEntries(RULES.map(k => [k, { ...R.rules[k], trades: undefined }]))));
}
if (require.main === module) main().catch(e => { console.error(e); process.exit(1); }); else module.exports = { record, evaluate, readme, START };

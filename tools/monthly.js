#!/usr/bin/env node
// รายชื่อ "ตัวแข็งรายเดือน" สำหรับพอร์ตจำลอง ใช้กติกา mom ตัวเดิมใน research.js ไม่เปลี่ยน (ล็อก 1 ม.ค. 2570)
// ใช้ราคาปิดวันสุดท้ายของเดือนที่จบแล้วเท่านั้น อ่านอย่างเดียว ไม่ commit อะไร
'use strict';
const Q = require('./research.js'), DAY = 864e5;
function pick(raw, now = new Date()) {
  const first = now.toISOString().slice(0, 7) + '-01', S = raw.map(s => Q.prep({ ...s, b: s.b.filter(x => x.d < first) }));
  const end = S.flatMap(s => s.b.slice(-1).map(x => x.d)).sort().at(-1);
  if (!end || Date.parse(first) - Date.parse(end) > 7 * DAY) throw new Error('ราคาสิ้นเดือนยังไม่ครบ');
  const a = S.map(s => { const i = s.b.length - 1; if (i < 0 || Date.parse(end) - Date.parse(s.b[i].d) > 10 * DAY) return null; const x = { s, i, c: s.b[i].c, ma: s.ma(i), mom: s.mom(i), vol: s.vol(i) }; return [x.ma, x.mom, x.vol].every(isFinite) ? x : null; }).filter(Boolean);
  const t = Q.RULES.mom[1](a);
  return { v: 1, rule: 'mom', month: end.slice(0, 7), signal_date: end, made: now.toISOString(), of: raw.length, all: a.map(x => x.s.y).sort(), picks: t.map(([x]) => ({ y: x.s.y, mom_pct: +(100 * x.mom).toFixed(1) })) };
}
module.exports = { pick };
if (require.main === module) (async () => {
  const C = require('./compare.js'), list = C.watchlist(), S = await C.load(list, '9999');
  if (S.length < list.length * .9) throw new Error(`ดึงราคาได้ ${S.length}/${list.length} ตัว`);
  const out = { ...pick(S), run: process.env.GITHUB_RUN_ID || null };
  console.log('MONTHLY ' + JSON.stringify(out)); if (process.argv[2]) require('fs').writeFileSync(process.argv[2], JSON.stringify(out));
})().catch(e => { console.error(e); process.exit(1); });

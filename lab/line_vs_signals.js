// เทียบคำตอบ LINE กับ docs/signals.json: ดึงแท่งรายวันจาก relay LINE ตัวจริง (?ohlc= ทางเดียวกับหน้ากราฟ อ่านอย่างเดียว) แล้ววิเคราะห์ด้วย moo-core + sense.json
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), D = path.join(__dirname, '..', 'docs');
const ctx = {}; vm.createContext(ctx); vm.runInContext(fs.readFileSync(path.join(D, 'moo-core.js'), 'utf8') + ';this.C={analyze,senseFor};', ctx);
const J = f => JSON.parse(fs.readFileSync(path.join(D, f), 'utf8')), S = J('signals.json'), N = J('sense.json'), html = fs.readFileSync(path.join(D, 'moo-sym.js'), 'utf8');
const url = (html.match(/https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec/) || [])[0]; if (!url) throw new Error('no relay url');
(async () => {
  const q = S.items.slice(), rows = [], err = [];
  await Promise.all([...Array(6)].map(async () => { for (let it; (it = q.shift());) { let o = null; for (let k = 0; k < 3 && !(o && o.bars); k++) { try { o = await (await fetch(url + '?tf=D&ohlc=' + encodeURIComponent(it.yahoo))).json(); } catch (e) { o = { error: String(e).slice(0, 80) }; } }
    if (!o.bars || o.bars.length < 60) { err.push([it.yahoo, o.error || 'short']); continue; }
    const A = ctx.C.analyze(o.bars, ctx.C.senseFor(N, it.yahoo)), m = it.moo; rows.push({ s: it.yahoo, ld: A.date, sd: m.date, la: A.act, sa: m.act, lc: A.close, sc: it.close, lst: A.stop, sst: m.stop, lal: A.alloc, sal: m.alloc_pct, lk: A.score, sk: m.score7, lt: A.trendTxt, st: m.trend }); } }));
  const near = (a, b) => Math.abs(a - b) <= 1e-3 * Math.abs(b), same = rows.filter(r => r.ld === r.sd);
  const bad = same.filter(r => r.la !== r.sa || r.lal !== r.sal || r.lk !== r.sk || r.lt !== r.st || !near(r.lst, r.sst));
  console.log('CMP ' + JSON.stringify({ at: new Date().toISOString(), signals: S.generated_bkk, of: S.items.length, got: rows.length, same_date: same.length, act_same: rows.filter(r => r.la === r.sa).length, diff_same_date: bad, diff_other_date: rows.filter(r => r.ld !== r.sd), err }));
})();

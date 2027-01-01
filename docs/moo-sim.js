/* 🎲 หมูหยอง จำลองแผน 10,000 รอบ (ผู้ใช้อนุมัติ 29 ธ.ค. 2569) แนวคิดจากคลิป Day Trader "Time Machine" เขียนใหม่ให้ใช้กราฟรายวัน
 * ข้อมูลประกอบเท่านั้น: ห้ามใช้เปลี่ยนคำแนะนำ คะแนน หรือสัดส่วนเงินใน moo-core.js
 * สุ่มแท่งรายวันจริงของหุ้นตัวนั้น (250 แท่งล่าสุดที่ปิดแล้ว) มาต่อกัน ดูว่าถึงเป้า 2 เท่าของความเสี่ยงหรือโดน Stop ก่อน ภายใน 60 วันทำการ
 */
var MOOSIM = (function () {
  var RUNS = 10000, HOLD = 60, POOL = 250, MIN = 120, SEED = 19, RR = 2;
  function rng(a) { return function () { a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // คืน null เมื่อข้อมูลไม่พอหรือแผนใช้ไม่ได้ (Stop ไม่อยู่ใต้ราคา)
  function run(bars, stop, opt) {
    opt = opt || {}; var runs = opt.runs || RUNS;
    if (bars.length && bars[bars.length - 1].live) bars = bars.slice(0, -1);
    var from = Math.max(1, bars.length - POOL), pool = [], i;
    for (i = from; i < bars.length; i++) {
      var p = bars[i - 1].c, b = bars[i];
      if (p > 0 && b.o > 0 && b.l > 0 && b.h > 0 && b.c > 0 && !((Date.parse(b.d) - Date.parse(bars[i - 1].d)) / 864e5 > 20)) pool.push([b.o / p, b.h / p, b.l / p, b.c / p]);
    }
    // ตัดแนวโน้มเฉลี่ยของอดีตออก (raw = ไม่ตัด แบบในคลิป): หุ้นที่เพิ่งวิ่งแรงไม่ได้แปลว่าจะวิ่งต่อ ผลเทียบราคาจริงอยู่ใน tools/sim_check.js
    if (!opt.raw && pool.length) { var g = Math.exp(pool.reduce(function (a, q) { return a + Math.log(q[3]); }, 0) / pool.length); pool = pool.map(function (q) { return [q[0] / g, q[1] / g, q[2] / g, q[3] / g]; }); }
    var entry = bars.length ? bars[bars.length - 1].c : NaN, risk = entry - stop;
    if (pool.length < MIN || !(risk > 0) || !(stop > 0)) return null;
    var target = entry + RR * risk, rand = rng(SEED), hit = 0, out = 0;
    for (var r = 0; r < runs; r++) {
      var px = entry;
      for (var d = 0; d < HOLD; d++) {
        var q = pool[Math.floor(rand() * pool.length)];
        if (px * q[2] <= stop) { out++; break; }        // แท่งเดียวโดนทั้งคู่ = นับว่าโดน Stop
        if (px * q[1] >= target) { hit++; break; }
        px *= q[3];
      }
    }
    return { entry: entry, stop: stop, target: target, pTarget: hit / runs, pStop: out / runs, pNone: (runs - hit - out) / runs, runs: runs, days: HOLD, pool: pool.length };
  }
  function pct(x) { return Math.round(x * 100) + '%'; }
  // แถวสำหรับตาราง: โชว์เฉพาะตอนที่ยังมีแผนซื้อให้คิด (ไม่ซื้อ/ขาย = ไม่โชว์ กันสับสนกับคำสรุป)
  function row(bars, A) {
    if (A.act === 'ไม่ซื้อ' || A.act === 'ขาย') return null;
    var s = run(bars, A.stop); if (!s) return null;
    return ['🎲 จำลองแผน 10,000 รอบ', 'ถ้าเข้าที่ราคาปิด ' + fmt(s.entry) + ': ถึงเป้า ' + fmt(s.target) + ' ก่อน ' + pct(s.pTarget) + ' • โดน Stop ' + fmt(s.stop) + ' ก่อน ' + pct(s.pStop) + ' • ยังไม่ถึงทั้งคู่ใน ' + s.days + ' วันทำการ ' + pct(s.pNone) + ' (ตัวเลขประมาณ สุ่มจากกราฟเก่า ทดสอบแล้วยังแยกหุ้นดีกับไม่ดีไม่ได้ อย่าใช้เลือกหุ้น)'];
  }
  return { run: run, row: row };
})();

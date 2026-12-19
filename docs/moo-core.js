/* 🐷 หมูหยอง core: คำนวณกราฟ + แนวโน้ม + คำแนะนำ (ซื้อ / ทยอยซื้อ / รอ / ไม่ซื้อ / ขาย)
 * ไฟล์เดียวใช้ทั้งหน้า chart.html และบอท LINE (Apps Script คัดลอกไปทั้งก้อน ระหว่าง MOO_CORE_BEGIN/END) ห้ามแก้ที่เดียว
 */
var P = { emaF: 50, emaS: 200, piv: 10, srCount: 3, fibLook: 120, adxMin: 20, volLen: 20, rsiLen: 14, adxLen: 14, atrLen: 14, atrMult: 1.5, riskPct: 1, minRR: 2, maxAlloc: 30 };
// ---------- คณิตอินดิเคเตอร์ (เหมือน Pine ta.*) ----------
function sma(a, n) { var o = [], s = 0; for (var i = 0; i < a.length; i++) { s += a[i]; if (i >= n) s -= a[i - n]; o.push(i >= n - 1 ? s / n : NaN); } return o; }
function ema(a, n) { var o = [], k = 2 / (n + 1), p = NaN, s = 0; for (var i = 0; i < a.length; i++) { if (i < n - 1) { s += a[i]; o.push(NaN); continue; } if (i === n - 1) { s += a[i]; p = s / n; } else p = a[i] * k + p * (1 - k); o.push(p); } return o; }
function rma(a, n) { var o = [], p = NaN, s = 0, c = 0; for (var i = 0; i < a.length; i++) { var x = a[i]; if (isNaN(x)) { o.push(NaN); continue; } if (c < n) { s += x; c++; if (c === n) p = s / n; o.push(c === n ? p : NaN); } else { p = (p * (n - 1) + x) / n; o.push(p); } } return o; }
function rsi(c, n) { var u = [NaN], d = [NaN]; for (var i = 1; i < c.length; i++) { var ch = c[i] - c[i - 1]; u.push(Math.max(ch, 0)); d.push(Math.max(-ch, 0)); } var ru = rma(u, n), rd = rma(d, n); return ru.map(function (x, i) { return rd[i] === 0 ? 100 : x === 0 ? 0 : 100 - 100 / (1 + x / rd[i]); }); }
function trs(h, l, c) { return h.map(function (x, i) { return i === 0 ? x - l[i] : Math.max(x - l[i], Math.abs(x - c[i - 1]), Math.abs(l[i] - c[i - 1])); }); }
function dmi(h, l, c, n) {
  var pdm = [NaN], mdm = [NaN], tr = trs(h, l, c); tr[0] = NaN;
  for (var i = 1; i < h.length; i++) { var up = h[i] - h[i - 1], dn = l[i - 1] - l[i]; pdm.push(up > dn && up > 0 ? up : 0); mdm.push(dn > up && dn > 0 ? dn : 0); }
  var rt = rma(tr, n), rp = rma(pdm, n), rm = rma(mdm, n);
  var pdi = rp.map(function (x, i) { return 100 * x / rt[i]; }), mdi = rm.map(function (x, i) { return 100 * x / rt[i]; });
  var dx = pdi.map(function (x, i) { var s = x + mdi[i]; return isNaN(s) ? NaN : s === 0 ? 0 : 100 * Math.abs(x - mdi[i]) / s; });
  return { adx: rma(dx, n) };
}
function fmt(x, dp) { if (x == null || isNaN(x)) return '-'; if (dp == null) dp = Math.abs(x) >= 1000 ? 0 : Math.abs(x) >= 1 ? 2 : 4; return x.toLocaleString('en-US', { minimumFractionDigits: dp, maximumFractionDigits: dp }); }
function cross(a, b, i) { return a[i - 1] <= b[i - 1] && a[i] > b[i]; }
function crossU(a, b, i) { return a[i - 1] >= b[i - 1] && a[i] < b[i]; }

// 🧭 Sense ตลาด (docs/sense.json คำนวณวันละ 2 รอบโดย tools/scan_signals.py) ทุกช่องทางใช้ไฟล์เดียวกัน
// senseFor(sense.json, สัญลักษณ์) → กลุ่ม th / us (คริปโต ทอง ค่าเงิน ดัชนี = ไม่มีไฟตลาด)
function senseFor(S, sym) {
  if (!S || !sym) return null; var u = String(sym).toUpperCase();
  if (/-USD$|^CRYPTO:|^BINANCE:|=F$|=X$|^\^|^TVC:|^OANDA:|^FX/.test(u)) return null;
  if (/^(?:[A-Z]+:)?(GLD|IAU|SLV|GDX|GDXJ|TLT|IEF|SHY|UUP|FXI|MCHI|INDA|VNM|VGK|EW[A-Z])$/.test(u)) return null;   // ทอง พันธบัตร ETF ประเทศอื่น = ไม่ใช้ไฟตลาดหุ้นสหรัฐ
  var g = /\.BK$|^SET:|^MAI:/.test(u) ? S.th : S.us;
  return g && g.light ? { light: g.light, txt: g.txt || '', date: S.date || '' } : null;
}
function analyze(bars, sense) {
  // แท่งที่ตลาดยังไม่ปิด (live) ไม่ใช้ตัดสิน ทุกช่องทางใช้ราคาปิดล่าสุดชุดเดียวกัน แสดงราคาระหว่างวันแยกไว้
  var liveBar = null;
  if (bars.length > 1 && bars[bars.length - 1].live) { liveBar = bars[bars.length - 1]; bars = bars.slice(0, -1); }
  var N = bars.length, o = bars.map(function (b) { return b.o; }), h = bars.map(function (b) { return b.h; }), l = bars.map(function (b) { return b.l; }), c = bars.map(function (b) { return b.c; }), v = bars.map(function (b) { return b.v || 0; });
  var emaF = ema(c, P.emaF), emaS = ema(c, P.emaS), rs = rsi(c, P.rsiLen), dm = dmi(h, l, c, P.adxLen), atr = rma(trs(h, l, c), P.atrLen), volAvg = sma(v, P.volLen);
  var e12 = ema(c, 12), e26 = ema(c, 26), macd = e12.map(function (x, i) { return x - e26[i]; });
  var firstM = macd.findIndex(function (x) { return !isNaN(x); });
  var sigPart = ema(macd.slice(firstM), 9), sig = macd.map(function (x, i) { return i < firstM ? NaN : sigPart[i - firstM]; });
  var hist = macd.map(function (x, i) { return x - sig[i]; });
  var fifty = c.map(function () { return 50; });
  var hasVolAll = v.some(function (x) { return x > 0; });

  var pivots = [], ph1 = NaN, ph2 = NaN, phB1, phB2, pl1 = NaN, pl2 = NaN, plB1, plB2, n = P.piv;
  var lastSig = 0, sigPrice = NaN, sigBar = -1, sigStop = NaN, sigTarget = NaN, markers = [];
  for (var i = 1; i < N; i++) {
    var j = i - n;
    if (j >= n) {
      var isH = true, isL = true;
      for (var k = j - n; k <= j + n; k++) { if (k === j) continue; if (k < j ? h[k] > h[j] : h[k] >= h[j]) isH = false; if (k < j ? l[k] < l[j] : l[k] <= l[j]) isL = false; }
      if (isH) { ph2 = ph1; phB2 = phB1; ph1 = h[j]; phB1 = j; pivots.unshift(h[j]); if (pivots.length > 40) pivots.pop(); }
      if (isL) { pl2 = pl1; plB2 = plB1; pl1 = l[j]; plB1 = j; pivots.unshift(l[j]); if (pivots.length > 40) pivots.pop(); }
    }
    var longRef = isNaN(emaS[i]) ? emaF[i] : emaS[i];
    if (isNaN(longRef) || isNaN(rs[i]) || isNaN(sig[i - 1]) || isNaN(dm.adx[i])) continue;
    var hv = hasVolAll && volAvg[i] > 0, volOk = !hv || v[i] > volAvg[i];
    var buyRaw = (cross(macd, sig, i) || cross(rs, fifty, i)) && rs[i] > 50 && rs[i] < 70 && c[i] > longRef && dm.adx[i] >= P.adxMin && volOk && c[i] > o[i];
    var stopHit = lastSig === 1 && !isNaN(sigStop) && c[i] < sigStop;
    var brk = !isNaN(emaS[i - 1]) && crossU(c, emaS, i);
    var sellRaw = ((crossU(macd, sig, i) || crossU(rs, fifty, i)) && rs[i] < 50 && c[i] < emaF[i] && c[i] < o[i]) || brk || stopHit;
    var buyS = buyRaw && lastSig !== 1, sellS = sellRaw && lastSig !== -1 && !buyS;
    if (buyS) { lastSig = 1; sigPrice = c[i]; sigBar = i; sigStop = c[i] - P.atrMult * atr[i]; sigTarget = c[i] + 2 * (c[i] - sigStop); markers.push({ time: bars[i].t, position: 'belowBar', color: '#26a69a', shape: 'arrowUp', text: 'B' }); }
    if (sellS) { lastSig = -1; sigPrice = c[i]; sigBar = i; sigStop = NaN; sigTarget = NaN; markers.push({ time: bars[i].t, position: 'aboveBar', color: '#ef5350', shape: 'arrowDown', text: 'S' }); }
    if (!isNaN(emaS[i - 1]) && cross(emaF, emaS, i)) markers.push({ time: bars[i].t, position: 'belowBar', color: '#f6c343', shape: 'circle', text: 'GC' });
    if (!isNaN(emaS[i - 1]) && crossU(emaF, emaS, i)) markers.push({ time: bars[i].t, position: 'aboveBar', color: '#9e9e9e', shape: 'circle', text: 'DC' });
  }
  var L = N - 1, close = c[L], atrV = atr[L] || close * 0.02, adxV = dm.adx[L], rsiV = rs[L];
  var longRefL = isNaN(emaS[L]) ? emaF[L] : emaS[L];
  // 🧭 กฎแนวโน้มเดียวของหมูหยอง (ใช้ทั้งหน้ากราฟ + แชท LINE): ระยะยาว = EMA50 เทียบ EMA200, ระยะสั้น = ราคาเทียบ EMA50, + โครงสร้างยอด-ก้น
  var hasS = !isNaN(emaS[L]), longUp = hasS ? emaF[L] > emaS[L] : close > emaF[L], shortUp = close > emaF[L], aboveS = hasS ? close >= emaS[L] : shortUp;
  var upTrend = longUp && shortUp && aboveS;           // ขาขึ้นเต็มตัว
  var downTrend = !longUp && !shortUp && !aboveS;      // ขาลงเต็มตัว
  var hasVol = hasVolAll && volAvg[L] > 0;

  var tol = atrV * 0.5, above = pivots.filter(function (p) { return p > close; }).sort(function (a, b) { return a - b; }), below = pivots.filter(function (p) { return p <= close; }).sort(function (a, b) { return b - a; });
  function pick(arr) { var out = [], prev = NaN; arr.forEach(function (p) { if (out.length < P.srCount && (isNaN(prev) || Math.abs(p - prev) > tol)) { out.push(p); prev = p; } }); return out; }
  var res = pick(above), sup = pick(below), nearRes = res[0], nearSup = sup[0];

  var fl = Math.min(P.fibLook, N), s0 = N - fl, hiI = s0, loI = s0;
  for (var a = s0; a < N; a++) { if (h[a] >= h[hiI]) hiI = a; if (l[a] <= l[loI]) loI = a; }
  var uHi = h[hiI], uLo = l[hiI], uLoI = hiI; for (a = hiI; a >= s0; a--) if (l[a] < uLo) { uLo = l[a]; uLoI = a; }
  if (uLoI === hiI) { uLo = l[loI]; uLoI = loI; }
  var dLo = l[loI], dHi = h[loI], dHiI = loI; for (a = loI; a >= s0; a--) if (h[a] > dHi) { dHi = h[a]; dHiI = a; }
  if (dHiI === loI) { dHi = h[hiI]; dHiI = hiI; }
  var tlScore = (isNaN(pl2) ? 0 : pl1 > pl2 ? 1 : -1) + (isNaN(ph2) ? 0 : ph1 > ph2 ? 1 : -1);
  var emaScore = upTrend ? 1 : downTrend ? -1 : 0;
  var trendDir = tlScore > 0 ? 1 : tlScore < 0 ? -1 : emaScore;
  var primUp = trendDir > 0 ? true : trendDir < 0 ? false : loI < hiI;
  var fHi = primUp ? uHi : dHi, fLo = primUp ? uLo : dLo, fRng = fHi - fLo;
  var fPos = fRng > 0 ? (primUp ? (fHi - close) / fRng : (close - fLo) / fRng) : NaN;
  var fibAt = function (r) { return primUp ? fHi - fRng * r : fLo + fRng * r; };
  var f382 = fibAt(0.382), f618 = fibAt(0.618), f786 = fibAt(0.786);

  function tlAt(b1, p1, b2, p2, x) { return p2 + (p1 - p2) * (x - b2) / (b1 - b2); }
  var tlHiNow = isNaN(ph2) || ph1 >= ph2 ? NaN : tlAt(phB1, ph1, phB2, ph2, L);

  var planStop = lastSig === 1 && !isNaN(sigStop) ? sigStop : close - P.atrMult * atrV, riskPS = close - planStop;
  var rrRes = nearRes != null && riskPS > 0 ? (nearRes - close) / riskPS : NaN, rrLow = !isNaN(rrRes) && rrRes < P.minRR;
  var score = (upTrend ? 1 : 0) + (adxV >= P.adxMin ? 1 : 0) + (lastSig === 1 ? 1 : 0) + (!isNaN(fPos) && primUp && fPos >= 0.236 && fPos <= 0.618 ? 1 : 0) + (!isNaN(rrRes) && !rrLow ? 1 : 0) + (hasVol && v[L] > volAvg[L] ? 1 : 0) + (rsiV >= 40 && rsiV <= 65 ? 1 : 0);
  var allocPct = !upTrend || lastSig === -1 ? 0 : Math.min(P.maxAlloc, Math.max(0, (score - 1) * 5));

  var strong = adxV >= P.adxMin ? ' (แข็งแรง)' : ' (แรงยังน้อย)';
  var trendTxt = upTrend ? (tlScore < 0 ? 'ขาขึ้นระยะยาว แต่ระยะสั้นเริ่มอ่อน (ยอด-ก้นต่ำลง)' : 'ขาขึ้น' + strong)
    : longUp && aboveS ? 'ขาขึ้นระยะยาว แต่ระยะสั้นกำลังพักตัว (ราคาใต้ EMA50)'
    : longUp ? 'ขาขึ้นระยะยาวเริ่มเสีย (ราคาหลุด EMA200)'
    : downTrend ? (tlScore > 0 ? 'ขาลง แต่เริ่มยกก้น' : 'ขาลง' + strong)
    : shortUp ? 'ขาลงระยะยาว แต่ระยะสั้นเด้งขึ้น (ราคาเหนือ EMA50)'
    : 'ขาลงระยะยาว ระยะสั้นยังไม่ชัด';
  var trendKey = upTrend && tlScore >= 0 ? 1 : downTrend ? -1 : 0;   // 1 ขึ้นชัด, -1 ลงชัด, 0 ผสม/พักตัว
  var tlTxt = isNaN(ph2) || isNaN(pl2) ? 'จุดกลับตัวยังไม่พอจะตีเส้น' : ph1 > ph2 && pl1 > pl2 ? 'ยอดและก้นยกสูงขึ้น = โครงสร้างขาขึ้น' : ph1 < ph2 && pl1 < pl2 ? 'ยอดและก้นต่ำลง = โครงสร้างขาลง' : ph1 < ph2 && pl1 > pl2 ? 'ยอดต่ำลงแต่ก้นยกสูง = บีบตัว รอเลือกทาง' : 'ยอดสูงขึ้นแต่ก้นต่ำลง = แกว่งกว้าง';
  var fibZone = isNaN(fPos) ? '-' : primUp ? (fPos < 0 ? 'ทำยอดใหม่' : fPos < 0.236 ? 'ย่อน้อยกว่า 23.6% ใกล้ยอด อย่าไล่ราคา' : fPos < 0.382 ? 'ย่อตื้น 23.6–38.2% ยังแข็งแรง' : fPos <= 0.618 ? 'โซนย่อปกติ 38.2–61.8% = โซนรอซื้อ' : fPos <= 0.786 ? 'ย่อลึกเกิน 61.8% ระวัง' : fPos <= 1 ? 'ย่อลึกเกิน 78.6% เสี่ยงกลับเป็นขาลง' : 'หลุดจุดเริ่มคลื่น') : (fPos < 0 ? 'ทำก้นใหม่' : fPos < 0.382 ? 'เด้งน้อยกว่า 38.2% ขาลงยังแข็งแรง' : fPos <= 0.618 ? 'เด้งมาโซน 38.2–61.8% = แนวต้านของขาลง' : fPos <= 0.786 ? 'เด้งเกิน 61.8% ขาลงเริ่มอ่อน' : fPos <= 1 ? 'เด้งเกิน 78.6% ใกล้กลับเป็นขาขึ้น' : 'ทะลุยอดเดิม ขาลงจบแล้ว');
  var histUp = hist[L] > hist[L - 1];
  var momTxt = 'RSI ' + fmt(rsiV, 0) + (rsiV > 70 ? ' (ซื้อมากเกินไป)' : rsiV < 30 ? ' (ขายมากเกินไป อาจเด้ง)' : rsiV >= 50 ? ' (ฝั่งซื้อคุม)' : ' (ฝั่งขายคุม)') + ' • MACD ' + (macd[L] > sig[L] ? 'เหนือ Signal' : 'ใต้ Signal') + (histUp ? ' โมเมนตัมเพิ่ม' : ' โมเมนตัมแผ่ว') + ' • ADX ' + fmt(adxV, 0) + (adxV >= P.adxMin ? ' (มีเทรนด์)' : ' (ไซด์เวย์)');
  var volTxt = !hasVol ? 'ไม่มีข้อมูล Volume' : 'Volume ' + fmt(v[L] / volAvg[L], 1) + ' เท่าของค่าเฉลี่ย' + (v[L] > volAvg[L] && close > o[L] ? ' ขึ้นพร้อม Volume = แรงซื้อจริง' : v[L] > volAvg[L] && close < o[L] ? ' ลงพร้อม Volume = แรงขายจริง' : '');

  var act, why, recent = L - sigBar <= 2, buyNow = lastSig === 1 && recent, sellNow = lastSig === -1 && recent;
  var e50 = fmt(emaF[L]), e200 = fmt(emaS[L]);
  if (lastSig === 1 && close < sigStop) { act = 'ขาย'; why = 'ราคาหลุดจุดตัดขาดทุน ' + fmt(sigStop) + ' ของสัญญาณ B วินัยสำคัญกว่าความหวัง'; }
  else if (sellNow) { act = 'ขาย'; why = 'เพิ่งเกิดสัญญาณ S (โมเมนตัมหักลงหรือหลุด EMA สำคัญ) ใครถืออยู่ลดพอร์ต คนยังไม่มีอย่าเพิ่งซื้อ'; }
  else if (!aboveS || trendKey < 0) { act = 'ไม่ซื้อ'; why = 'ราคาอยู่ใต้ EMA200 (' + e200 + ') = ยังเป็นฝั่งขาลง รอกลับขึ้นเหนือ EMA200' + (isNaN(tlHiNow) ? '' : ' และทะลุเส้นแนวโน้มขาลง (' + fmt(tlHiNow) + ')') + ' พร้อม Volume แล้วรอ B'; }
  else if (buyNow && trendKey > 0 && rrLow) { act = 'รอ'; why = 'เพิ่งเกิดสัญญาณ B ในขาขึ้น แต่ R:R ถึงแนวต้าน ' + fmt(nearRes) + ' แค่ 1:' + fmt(rrRes, 1) + ' ต่ำกว่าเกณฑ์ 1:2 รอทะลุแนวต้านหรือย่อใกล้ Stop ' + fmt(sigStop) + ' ก่อน'; }
  else if (buyNow && trendKey > 0) { act = 'ซื้อ'; why = 'เพิ่งเกิดสัญญาณ B ในขาขึ้น ADX พอ R:R ถึงแนวต้าน 1:' + (isNaN(rrRes) ? '-' : fmt(rrRes, 1)) + ' Stop ' + fmt(sigStop); }
  else if (lastSig === -1 && L - sigBar <= 20) { act = 'รอ'; why = 'สัญญาณล่าสุดยังเป็น S (' + (L - sigBar) + ' แท่งก่อน) รอสัญญาณ B ใหม่' + (shortUp ? '' : ' หรือราคากลับขึ้นเหนือ EMA50 (' + e50 + ') ก่อน') + ' ถ้าหลุด EMA200 (' + e200 + ') = ไม่ซื้อ'; }
  else if (trendKey > 0 && primUp && fPos >= 0.382 && fPos <= 0.618 && !rrLow) { act = 'ทยอยซื้อ'; why = 'ขาขึ้นย่อมาโซน Fibo ' + fmt(f618) + '–' + fmt(f382) + ' ทยอยเข้าเมื่อแท่งเขียว + RSI กลับเหนือ 50 ถ้าหลุด 61.8% ยกเลิก'; }
  else if (trendKey > 0) { act = 'รอ'; why = rrLow ? 'ขาขึ้นแต่ราคาใกล้แนวต้าน ' + fmt(nearRes) + ' R:R ไม่คุ้ม รอย่อแถว ' + fmt(f618) + '–' + fmt(f382) + ' หรือแนวรับ ' + fmt(nearSup) : 'ขาขึ้น แต่ยังไม่มีจุดเข้าที่ได้เปรียบ รอย่อเข้าโซน ' + fmt(f618) + '–' + fmt(f382) + ' หรือรอสัญญาณ B'; }
  else if (upTrend) { act = 'รอ'; why = 'ราคายังเหนือ EMA50 (' + e50 + ') แต่ยอด-ก้นเริ่มต่ำลง รอทำยอดใหม่' + (nearRes == null ? '' : ' เหนือ ' + fmt(nearRes)) + ' หรือรอสัญญาณ B ถ้าหลุด EMA50 = พักตัว'; }
  else { act = 'รอ'; why = longUp ? 'ระยะยาวยังขึ้น แต่ระยะสั้นพักตัวใต้ EMA50 (' + e50 + ') รอราคากลับขึ้นเหนือ EMA50 หรือสัญญาณ B ถ้าหลุด EMA200 (' + e200 + ') = ไม่ซื้อ' : 'ระยะสั้นเด้ง แต่ระยะยาวยังลง รอให้ EMA50 ตัดขึ้น EMA200 ก่อน'; }
  if (lastSig === 1 && act !== 'ขาย') why += close >= sigTarget ? ' • คนที่ถืออยู่: ผ่านเป้า ' + fmt(sigTarget) + ' แล้ว เลื่อน Stop ขึ้นตามราคา (ราคา − 1.5×ATR ≈ ' + fmt(close - P.atrMult * atrV) + ')' : ' • คนที่ถืออยู่: ถือต่อ Stop ' + fmt(sigStop) + ' เป้า ' + fmt(sigTarget);
  // ข้อมูลราคาขาดช่วงนานเกิน 20 วัน (เช่น Yahoo หายไปหลายเดือน) อินดิเคเตอร์เชื่อไม่ได้ ห้ามสรุปซื้อ/ขาย
  var gapAt = ''; for (var gi = Math.max(1, L - 60); gi <= L; gi++) { if ((Date.parse(bars[gi].d) - Date.parse(bars[gi - 1].d)) / 864e5 > 20) gapAt = String(bars[gi - 1].d).slice(0, 10) + ' ถึง ' + String(bars[gi].d).slice(0, 10); }
  if (gapAt) { act = 'รอ'; why = 'ข้อมูลราคาขาดช่วง ' + gapAt + ' ตัวเลขอินดิเคเตอร์เชื่อไม่ได้ ยังไม่สรุปซื้อหรือขาย ตรวจกราฟใน TradingView ก่อน'; }
  // 🧭 Sense (ผู้ใช้เลือก 19 ธ.ค. 2569 "โชว์ไฟ + ลดคำแนะนำได้") ลดได้อย่างเดียว ไม่ยกระดับ
  var run5 = L >= 5 ? close - c[L - 5] : NaN, runATR = atrV > 0 ? run5 / atrV : NaN, senseNote = [];
  if (runATR > 3 && act === 'ซื้อ') { act = 'ทยอยซื้อ'; why += ' • 🧭 Sense: ราคาวิ่งขึ้น ' + fmt(runATR, 1) + '×ATR ใน 5 วัน ข่าวดีอาจถูกใส่ในราคาแล้ว อย่าไล่ราคา ทยอยแทน'; }
  else if (runATR > 2) senseNote.push('ราคาวิ่งขึ้น ' + fmt(runATR, 1) + '×ATR ใน 5 วัน ระวังไล่ราคา');
  var mLight = sense && sense.light ? sense.light : '';
  if (mLight === 'red' && (act === 'ซื้อ' || act === 'ทยอยซื้อ')) { act = 'ทยอยซื้อ'; why += ' • 🧭 Sense ตลาด 🔴 ' + (sense.txt || '') + ' ลดเหลือทยอยซื้อไม่เกิน 5%'; }
  if (!/ซื้อ$/.test(act) || act === 'ไม่ซื้อ') allocPct = 0; else if (act === 'ทยอยซื้อ') allocPct = Math.max(5, Math.min(allocPct, 10)); else allocPct = Math.max(10, allocPct);   // ซื้อ ≥10%, ทยอยซื้อ 5–10%
  if (mLight === 'red' && allocPct > 5) allocPct = 5;
  var lightIc = mLight === 'red' ? '🔴' : mLight === 'yellow' ? '🟡' : mLight === 'green' ? '🟢' : '⚪';
  var conf = mLight === 'red' || runATR > 2 || gapAt ? 'ต่ำ' : mLight === 'green' && score >= 5 ? 'สูง' : 'กลาง';
  var senseTxt = lightIc + ' ' + (mLight ? (sense.txt || '') : 'ไม่มีไฟตลาดสำหรับสินทรัพย์นี้') + (senseNote.length ? ' • ' + senseNote.join(' • ') : '') + ' • ความมั่นใจ' + conf;
  var sigTxt = lastSig === 1 ? 'B ที่ ' + fmt(sigPrice) + ' (' + (L - sigBar) + ' แท่งก่อน)' : lastSig === -1 ? 'S ที่ ' + fmt(sigPrice) + ' (' + (L - sigBar) + ' แท่งก่อน)' : 'ยังไม่มี';
  var brief = 'ราคาปิด ' + fmt(close) + ' (' + bars[L].d + ')\nแนวโน้ม: ' + trendTxt + '\nEMA50 ' + e50 + ' • EMA200 ' + e200 + ' (ราคา' + (shortUp ? 'เหนือ' : 'ใต้') + ' EMA50 และ' + (aboveS ? 'เหนือ' : 'ใต้') + ' EMA200) • ' + tlTxt + '\nRSI ' + fmt(rsiV, 0) + ' • ADX ' + fmt(adxV, 0) + '\nแนวต้านใกล้สุด ' + (nearRes == null ? '-' : fmt(nearRes)) + ' • แนวรับใกล้สุด ' + (nearSup == null ? '-' : fmt(nearSup)) + '\nสัญญาณล่าสุด: ' + sigTxt + '\nStop ' + fmt(lastSig === 1 ? sigStop : planStop) + (lastSig === 1 ? ' • เป้า ' + fmt(sigTarget) : '') + ' • R:R ถึงแนวต้าน ' + (isNaN(rrRes) ? '-' : '1:' + fmt(rrRes, 1)) + '\nสัดส่วนเงิน ' + allocPct + '% ของพอร์ต\n🧭 Sense: ' + senseTxt + '\nหมูหยองสรุป: ' + act + '\nเหตุผล: ' + why;

  return { emaF: emaF, emaS: emaS, markers: markers, res: res, sup: sup, primUp: primUp, fibAt: fibAt, lastSig: lastSig, sigStop: sigStop, sigTarget: sigTarget,
    tl: { ph1: ph1, ph2: ph2, phB1: phB1, phB2: phB2, pl1: pl1, pl2: pl2, plB1: plB1, plB2: plB2 }, tlAt: tlAt, L: L,
    rows: [['ราคาปิดล่าสุด', fmt(close) + ' (' + bars[L].d + ')']].concat(liveBar ? [['ราคาระหว่างวัน', fmt(liveBar.c) + ' (' + String(liveBar.d).slice(0, 10) + ' ยังไม่ปิดแท่ง • คำแนะนำใช้ราคาปิด)']] : []).concat([ ['แนวโน้ม', trendTxt], ['เส้นแนวโน้ม', tlTxt], ['RSI / ADX', fmt(rsiV, 1) + ' / ' + fmt(adxV, 1)], ['แนวต้านใกล้สุด', nearRes == null ? 'ไม่มี (จุดสูงสุด)' : fmt(nearRes) + ' (+' + fmt((nearRes / close - 1) * 100, 1) + '%)'], ['แนวรับใกล้สุด', nearSup == null ? '-' : fmt(nearSup) + ' (' + fmt((nearSup / close - 1) * 100, 1) + '%)'], ['Fibo (' + (primUp ? 'ขาขึ้น' : 'ขาลง') + ')', fibZone], ['สัญญาณล่าสุด', sigTxt], ['Stop / เป้า', lastSig === 1 ? fmt(sigStop) + ' / ' + fmt(sigTarget) : 'ถ้าซื้อตอนนี้ Stop ' + fmt(planStop)], ['R:R ถึงแนวต้าน', isNaN(rrRes) ? '-' : '1 : ' + fmt(rrRes, 1) + (rrLow ? ' (ต่ำกว่าเกณฑ์ 1:2)' : ' (ผ่าน)')], ['สัดส่วนเงิน', allocPct + '% ของพอร์ต (คะแนน ' + score + '/7) • เสี่ยงไม่เกิน ' + P.riskPct + '%'], ['🧭 Sense', senseTxt]]),
    live: liveBar ? { c: liveBar.c, d: liveBar.d } : null, atr: atrV, rsi: rsiV, adx: adxV, e50: emaF[L], e200: emaS[L],
    act: act, why: why, trendTxt: trendTxt, sense: { light: mLight || null, conf: conf, txt: senseTxt, run_atr: isNaN(runATR) ? null : Math.round(runATR * 10) / 10 }, brief: brief, close: close, stop: lastSig === 1 ? sigStop : planStop, target: lastSig === 1 ? sigTarget : close + P.minRR * (close - planStop), alloc: allocPct, score: score, date: bars[L].d, sigAgo: sigBar < 0 ? -1 : L - sigBar, actCls: act === 'ซื้อ' || act === 'ทยอยซื้อ' ? 'up' : act === 'รอ' ? 'yl' : 'dn',
    full: '📈 แนวโน้ม: ' + trendTxt + ' • EMA50 ' + fmt(emaF[L]) + ' • EMA200 ' + fmt(emaS[L]) + '\n📐 เส้นแนวโน้ม: ' + tlTxt + '\n🌀 Fibo: ' + fibZone + ' • 38.2% ' + fmt(f382) + ' • 61.8% ' + fmt(f618) + ' • 78.6% ' + fmt(f786) + '\n⚡ ' + momTxt + '\n📊 ' + volTxt + '\n🧭 Sense: ' + senseTxt + '\n✅ หมูหยองแนะนำ: ' + act + '\n💡 เหตุผล: ' + why };
}


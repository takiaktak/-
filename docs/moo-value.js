/* 💎 หมูหยอง value: ตัววัดมูลค่าและคุณภาพหุ้น (P/E, P/BV, ROE, D/E, PEG, ปันผล ฯลฯ) สูตรเดียวทุกช่องทาง
 * ใช้ใน relay LINE (?val=SYM) หน้ากราฟ หน้าราคาปัจจุบัน เว็บสมาชิก และ tools/value_batch.js
 * Apps Script คัดลอกไปทั้งก้อน ระหว่าง MOOV_BEGIN/END แก้ที่นี่แล้วต้องคัดลอกไปด้วยเสมอ
 * ข้อมูลเสริมเท่านั้น: ห้ามเปลี่ยนคำสรุป 5 คำจาก moo-core.js
 */
var MOOV = (function () {
  var TYPES = ['trailingNetIncomeCommonStockholders', 'trailingNetIncome', 'trailingFreeCashFlow', 'quarterlyNetIncomeCommonStockholders', 'quarterlyStockholdersEquity', 'quarterlyTotalDebt', 'quarterlyOrdinarySharesNumber', 'quarterlyShareIssued', 'quarterlyTotalAssets',
    'annualNetIncomeCommonStockholders', 'annualNetIncome', 'annualStockholdersEquity', 'annualTotalDebt', 'annualFreeCashFlow', 'annualTotalAssets', 'annualOrdinarySharesNumber', 'annualShareIssued'];
  var Y = 'https://query1.finance.yahoo.com/', DAY = 864e5;

  function urls(sym, now) {   // [งบการเงิน, ราคาเดือนละแท่ง 10 ปี + ปันผล, ชื่อและกลุ่มธุรกิจ]
    var e = encodeURIComponent(sym);
    return [Y + 'ws/fundamentals-timeseries/v1/finance/timeseries/' + e + '?type=' + TYPES.join(',') + '&period1=1420070400&period2=' + (Math.floor(now / DAY) + 1) * 86400,
      Y + 'v8/finance/chart/' + e + '?range=10y&interval=1mo&events=div',
      Y + 'v1/finance/search?q=' + e + '&quotesCount=4&newsCount=0'];
  }
  function applies(sym) { return !/(-USD|=F|=X)$|^\^/.test(String(sym).toUpperCase()); }   // คริปโต ทอง ค่าเงิน ดัชนี ไม่มีงบการเงิน
  function parseTS(j) {
    var o = {}, cur = '';
    ((((j || {}).timeseries || {}).result) || []).forEach(function (r) {
      var t = r.meta && r.meta.type && r.meta.type[0]; if (!t) return;
      o[t] = (r[t] || []).filter(function (x) { return x && x.reportedValue && isFinite(x.reportedValue.raw); }).map(function (x) { if (/NetIncome|Equity/.test(t)) cur = x.currencyCode || cur; return { d: x.asOfDate, v: x.reportedValue.raw }; }).sort(function (a, b) { return a.d < b.d ? -1 : 1; });
    });
    o.cur = cur; return o;
  }
  function priceCur(ch) { var r = (((ch || {}).chart || {}).result || [])[0]; return r ? r.meta.currency || '' : ''; }
  function minor(c) { return c === 'GBp' ? ['GBP', 100] : c === 'ZAc' ? ['ZAR', 100] : c === 'ILA' ? ['ILS', 100] : [c, 1]; }
  /** ต้องแปลงสกุลเงินงบเป็นสกุลเงินราคาไหม คืนชื่อคู่เงินของ Yahoo หรือ '' */
  function fxPair(ts, ch) { var a = parseTS(ts).cur, b = minor(priceCur(ch))[0]; return a && b && a !== b ? a + b + '=X' : ''; }
  function fxUrl(p) { return Y + 'v8/finance/chart/' + encodeURIComponent(p) + '?range=5d&interval=1d'; }

  function last(a) { return a && a.length ? a[a.length - 1] : null; }
  function median(a) { a = a.filter(function (x) { return x != null && isFinite(x); }).sort(function (x, y) { return x - y; }); var n = a.length; return n ? (n % 2 ? a[(n - 1) / 2] : (a[n / 2 - 1] + a[n / 2]) / 2) : null; }
  function f(x, d) { if (x == null || !isFinite(x)) return '-'; return x.toLocaleString('en-US', { minimumFractionDigits: d == null ? 2 : d, maximumFractionDigits: d == null ? 2 : d }); }
  function r2(x, d) { if (x == null || !isFinite(x)) return null; var k = Math.pow(10, d == null ? 4 : d); return Math.round(x * k) / k; }
  function big(x) { if (x == null || !isFinite(x)) return '-'; var a = Math.abs(x); return a >= 1e12 ? f(x / 1e12) + ' ล้านล้าน' : a >= 1e9 ? f(x / 1e9, 1) + ' พันล้าน' : f(x / 1e6, 0) + ' ล้าน'; }

  /** รวมข้อมูลดิบเป็นผลมูลค่า คืน {ok:false, why} ถ้าวัดไม่ได้ ไม่เดาตัวเลขที่ขาด
   *  med = {pe,pb,roe,dy,n,name} ค่ากลางของหุ้นตลาดเดียวกันในรายการหมูหยอง (ไม่บังคับ แสดงอย่างเดียว ไม่เข้าคะแนน) */
  function build(sym, ts, ch, se, fx, now, med) {
    sym = String(sym).toUpperCase();
    if (!applies(sym)) return { ok: false, sym: sym, why: 'สินทรัพย์นี้ไม่มีงบการเงิน จึงวัด P/E, ROE ไม่ได้' };
    var T = parseTS(ts), cr = (((ch || {}).chart || {}).result || [])[0];
    if (!cr || !cr.meta || !(cr.meta.regularMarketPrice > 0)) return { ok: false, sym: sym, why: 'ยังดึงราคาไม่ได้ ลองใหม่อีกสักครู่' };
    var m = cr.meta, mc = minor(m.currency), price = m.regularMarketPrice / mc[1];
    var info = (((se || {}).quotes) || []).filter(function (x) { return x.symbol === sym; })[0] || {};
    var aNI = (T.annualNetIncomeCommonStockholders || []).length ? T.annualNetIncomeCommonStockholders : T.annualNetIncome || [];
    if (!aNI.length && !(T.quarterlyStockholdersEquity || []).length) return { ok: false, sym: sym, name: m.longName || m.shortName || sym, why: /ETF|FUND/.test(m.instrumentType || '') ? 'กองทุน/ETF ไม่มีงบการเงินของตัวเอง จึงวัด P/E, ROE แบบหุ้นไม่ได้' : 'ไม่พบงบการเงินของตัวนี้ในแหล่งข้อมูลฟรี' };
    var fin = info.sector === 'Financial Services' || info.sector === 'Financial';

    // กำไร 12 เดือนล่าสุด: ค่าสำเร็จของ Yahoo > รวม 4 ไตรมาส > งบปีล่าสุด
    var tr = last(T.trailingNetIncomeCommonStockholders) || last(T.trailingNetIncome), q = T.quarterlyNetIncomeCommonStockholders || [], ni, basis;
    var q4 = q.slice(-4), qOk = q4.length === 4 && (Date.parse(q4[3].d) - Date.parse(q4[0].d)) / DAY < 300;
    var la = last(aNI);
    if (tr && (!la || tr.d >= la.d)) { ni = tr; basis = '12 เดือนล่าสุด'; }
    else if (qOk && (!la || q4[3].d >= la.d)) { ni = { d: q4[3].d, v: q4[0].v + q4[1].v + q4[2].v + q4[3].v }; basis = '4 ไตรมาสล่าสุด'; }
    else if (la) { ni = la; basis = 'ปีล่าสุด'; } else { ni = null; basis = ''; }
    function newest(k) { var a = last(T['quarterly' + k]), b = last(T['annual' + k]); return !a ? b : !b ? a : a.d >= b.d ? a : b; }
    var eq = newest('StockholdersEquity'), debt = newest('TotalDebt'), ta = newest('TotalAssets'), sh = newest('OrdinarySharesNumber') || newest('ShareIssued'), fcf = last(T.trailingFreeCashFlow) || last(T.annualFreeCashFlow);
    var shK = sym === 'BRK-B' ? 1500 : 1;   // Yahoo นับหุ้น Berkshire เป็นหุ้น A (1 A = 1,500 B)

    // สกุลเงินงบไม่ตรงราคา: หุ้นในตลาดสหรัฐมักเป็น ADR ที่ 1 หน่วย ≠ 1 หุ้น จึงไม่คำนวณ P/E ให้ (กันตัวเลขผิด)
    var diff = T.cur && mc[0] && T.cur !== mc[0], us = !/\.[A-Z]{1,3}$/.test(sym), rate = 1, notes = [];
    if (diff) {
      var fr = (((fx || {}).chart || {}).result || [])[0]; rate = !us && fr && fr.meta ? fr.meta.regularMarketPrice : null;
      notes.push(rate ? 'งบเป็น ' + T.cur + ' แปลงเป็น ' + mc[0] + ' ด้วยอัตราแลกเปลี่ยนล่าสุด' : 'งบเป็น ' + T.cur + ' แต่ราคาเป็น ' + mc[0] + (us ? ' (น่าจะเป็น ADR) ' : ' ') + 'จึงไม่คำนวณ P/E, P/BV เพื่อกันตัวเลขผิด');
    }
    if (eq && ni && (Date.parse(ni.d) - Date.parse(eq.d)) / DAY > 60) notes.push('ส่วนผู้ถือหุ้นใช้งบถึง ' + eq.d + ' (งบใหม่กว่ายังไม่เข้าแหล่งข้อมูล)');
    var eps = null, bv = null, pe = null, pb = null;
    if (rate && sh && sh.v > 0) {
      if (ni) eps = ni.v * rate / (sh.v * shK);
      if (eq) bv = eq.v * rate / (sh.v * shK);
      if (eps > 0) pe = price / eps;
      if (bv > 0) pb = price / bv;
      if ((pe != null && pe < 0.5) || (pb != null && pb < 0.02)) { eps = bv = pe = pb = null; notes.push('จำนวนหุ้นในแหล่งข้อมูลไม่ตรงกับราคา จึงไม่แสดง P/E, P/BV'); }
    }

    // ROE = กำไร 12 เดือน ÷ ส่วนผู้ถือหุ้นเฉลี่ยต้นงวด-ปลายงวด
    function eqNear(d, days) { var best = null, all = (T.annualStockholdersEquity || []).concat(T.quarterlyStockholdersEquity || []); all.forEach(function (x) { var g = Math.abs(Date.parse(x.d) - Date.parse(d) + days * DAY) / DAY; if (g < 50 && (!best || g < best.g)) best = { g: g, v: x.v }; }); return best ? best.v : null; }
    var roe = null, roa = null;
    if (ni && eq && eq.v > 0) { var e0 = eqNear(eq.d, 365); roe = ni.v / (e0 > 0 ? (e0 + eq.v) / 2 : eq.v) * 100; }
    if (ni && ta && ta.v > 0) roa = ni.v / ta.v * 100;
    var de = !fin && debt && eq && eq.v > 0 ? debt.v / eq.v : null;

    // ปันผล 12 เดือนย้อนหลัง
    var divs = Object.keys((cr.events || {}).dividends || {}).map(function (k) { var x = cr.events.dividends[k]; return { t: x.date * 1000, a: x.amount / mc[1] }; });
    var dps = divs.filter(function (x) { return x.t > now - 366 * DAY; }).reduce(function (s, x) { return s + x.a; }, 0), dy = dps / price * 100;
    var fcfy = !fin && fcf && rate && sh ? fcf.v * rate / (sh.v * shK) / price * 100 : null;

    // กำไรโตเฉลี่ยต่อปี (งบปีแรก → งบปีล่าสุด) และ PEG
    var g = null, yrs = aNI.length > 1 ? (Date.parse(la.d) - Date.parse(aNI[0].d)) / DAY / 365.25 : 0;
    if (yrs >= 1.9 && aNI[0].v > 0 && la.v > 0) g = (Math.pow(la.v / aNI[0].v, 1 / yrs) - 1) * 100;
    var peg = pe != null && g > 0 ? pe / Math.min(g, 50) : null;   // จำกัดโตที่ 50% ต่อปี กันปีฐานต่ำผิดปกติ
    var graham = eps > 0 && bv > 0 ? Math.sqrt(22.5 * eps * bv) : null;

    // กราฟย้อนหลัง: P/E และ P/BV รายเดือน ใช้กำไร/ทุนของงบล่าสุดที่ออกแล้ว ณ เดือนนั้น (เผื่อ 60 วันหลังปิดงบ)
    var niS = aNI.slice(); if (q.length >= 4) for (var qi = 3; qi < q.length; qi++) if ((Date.parse(q[qi].d) - Date.parse(q[qi - 3].d)) / DAY < 300) niS.push({ d: q[qi].d, v: q[qi].v + q[qi - 1].v + q[qi - 2].v + q[qi - 3].v });
    if (ni) niS.push(ni); niS.sort(function (x, y) { return x.d < y.d ? -1 : 1; });
    var eqS = (T.annualStockholdersEquity || []).concat(T.quarterlyStockholdersEquity || []).sort(function (x, y) { return x.d < y.d ? -1 : 1; });
    var hist = [], qd = (cr.indicators && cr.indicators.quote && cr.indicators.quote[0]) || {};
    function shAt(d) { var a = (T.annualOrdinarySharesNumber || []).length ? T.annualOrdinarySharesNumber : T.annualShareIssued || [], b = null; a.forEach(function (x) { if (x.d <= d) b = x; }); return b ? b.v : sh ? sh.v : null; }
    function asOf(a, t) { var b = null; (a || []).forEach(function (x) { if (Date.parse(x.d) + 60 * DAY <= t) b = x; }); return b; }
    if (rate) (cr.timestamp || []).forEach(function (t, i) {
      var c = qd.close && qd.close[i]; if (c == null) return; c /= mc[1]; t *= 1000;
      var n1 = asOf(niS, t + 30 * DAY), b1 = asOf(eqS, t + 30 * DAY); if (!n1 && !b1) return;
      var s = shAt((n1 || b1).d); if (!s) return;
      hist.push({ t: new Date(t + 12 * 36e5).toISOString().slice(0, 10), c: r2(c), pe: n1 && n1.v > 0 ? r2(c / (n1.v * rate / (s * shK)), 2) : null, pb: b1 && b1.v > 0 ? r2(c / (b1.v * rate / (s * shK)), 2) : null });
    });
    var ld = hist[hist.length - 1];
    if (ld) { ld.pe = r2(pe, 2); ld.pb = r2(pb, 2); ld.c = r2(price); }   // เดือนล่าสุดใช้ค่าปัจจุบัน
    if (pe == null && pb == null) hist = [];
    var peH = hist.slice(0, -1).map(function (x) { return x.pe; }).filter(function (x) { return x != null; }), peMed = peH.length >= 24 ? median(peH) : null;
    var pbH = hist.slice(0, -1).map(function (x) { return x.pb; }).filter(function (x) { return x != null; }), pbMed = pbH.length >= 24 ? median(pbH) : null;
    var years = aNI.map(function (x) {
      var e1 = null, d1 = null; (T.annualStockholdersEquity || []).forEach(function (z) { if (z.d === x.d) e1 = z.v; }); (T.annualTotalDebt || []).forEach(function (z) { if (z.d === x.d) d1 = z.v; });
      return { y: x.d.slice(0, 4), ni: x.v, roe: e1 > 0 ? r2(x.v / e1 * 100, 1) : null, de: !fin && e1 > 0 && d1 != null ? r2(d1 / e1, 2) : null };
    });
    if (ni && la && ni.d > la.d) years.push({ y: 'ล่าสุด', ni: ni.v, roe: r2(roe, 1), de: r2(de, 2) });

    // ระดับราคาเทียบพื้นฐาน: แต่ละข้อให้ +1 (ต่ำ) / -1 (สูง) / 0
    var votes = [];
    function vote(name, lo, hi) { votes.push([name, lo ? 1 : hi ? -1 : 0]); }
    if (pe != null) {
      vote('P/E ไม่เกิน 15 (เกรแฮม)', pe <= 15, pe > 25);
      if (peMed) vote('P/E เทียบค่ากลางของตัวเอง', pe <= peMed * 0.8 && pe <= 40, pe >= peMed * 1.25);
      if (pb != null) vote('P/E×P/BV ไม่เกิน 22.5 (เกรแฮม)', pe * pb <= 22.5, pe * pb > 60);
      if (peg != null) vote('PEG ไม่เกิน 1 (ลินช์)', peg <= 1, peg > 2);
    }
    var sum = votes.reduce(function (s, x) { return s + x[1]; }, 0);
    var level = ni && ni.v <= 0 ? 'ขาดทุน' : votes.length < 2 ? 'ข้อมูลไม่พอ' : sum >= 2 ? 'ต่ำ' : sum <= -2 ? 'สูง' : 'กลาง';

    // คุณภาพธุรกิจ: ผ่าน/ไม่ผ่าน เฉพาะข้อที่มีข้อมูล
    var chk = [];
    if (roe != null) chk.push(['ROE ตั้งแต่ 15%', roe >= 15]);
    if (aNI.length >= 3 && ni) chk.push(['มีกำไรทุกปี (' + aNI.length + ' ปีล่าสุด)', ni.v > 0 && aNI.every(function (x) { return x.v > 0; })]);
    if (aNI.length >= 3 && ni) chk.push(['กำไรล่าสุดสูงกว่าปีแรก', ni.v > aNI[0].v]);
    if (de != null) chk.push(['หนี้ไม่เกินทุน (D/E ไม่เกิน 1)', de <= 1]);
    if (!fin && fcf) chk.push(['เงินสดอิสระเป็นบวก', fcf.v > 0]);
    if (fin && roa != null) chk.push(['ROA ตั้งแต่ 1% (การเงิน)', roa >= 1]);
    var pass = chk.filter(function (x) { return x[1]; }).length, qual = chk.length < 3 ? 'ข้อมูลไม่พอ' : pass / chk.length >= 0.75 ? 'แข็งแรง' : pass / chk.length >= 0.5 ? 'พอใช้' : 'เปราะบาง';

    var warn = [], medNI = median(aNI.map(function (x) { return x.v; }));
    if (level === 'ต่ำ' && (qual === 'เปราะบาง' || (la && ni.v < la.v * 0.8))) warn.push('ราคาถูกแต่กำไรอ่อนลงหรือธุรกิจเปราะบาง ระวังกับดักหุ้นถูก');
    if (ni && medNI > 0 && ni.v >= medNI * 1.8) warn.push('กำไรล่าสุดสูงกว่าปกติมาก (' + f(ni.v / medNI, 1) + ' เท่าของค่ากลาง) P/E ต่ำอาจหลอก เช็กว่าเป็นกำไรพีคหรือกำไรครั้งเดียวไหม');
    if (roe >= 15 && de > 2) warn.push('ROE สูงส่วนหนึ่งมาจากหนี้ (D/E ' + f(de) + ')');
    if (dy > 10) warn.push('ปันผลสูงผิดปกติ อาจมีปันผลพิเศษหรือราคาลงแรง');
    if (ni && (now - Date.parse(ni.d)) / DAY > 270) warn.push('งบล่าสุดที่มีเก่าแล้ว (' + ni.d + ')');

    // แถวสำหรับแสดงผล [รหัส, ชื่อ, ค่า, คำอธิบายสั้น, โทน up/dn/yl/'']
    function tone(good, bad) { return good ? 'up' : bad ? 'dn' : 'yl'; }
    var loss = ni && ni.v <= 0, rows = [];
    rows.push(['pe', 'P/E', pe != null ? f(pe) + ' เท่า' : loss ? 'ขาดทุน' : '-', peMed ? 'ค่ากลางของตัวเอง ' + f(peMed, 1) + ' เท่า' : 'ราคาต่อกำไร', pe == null ? (loss ? 'dn' : '') : tone(pe <= 15, pe > 25)]);
    rows.push(['pb', 'P/BV', pb != null ? f(pb) + ' เท่า' : '-', pbMed ? 'ค่ากลางของตัวเอง ' + f(pbMed, 1) + ' เท่า' : 'ราคาต่อมูลค่าบัญชี', pb == null ? '' : tone(pb <= 1.5, pb > 5)]);
    rows.push(['roe', 'ROE', roe != null ? f(roe, 1) + '%' : '-', 'กำไรต่อเงินทุนผู้ถือหุ้น เกณฑ์ดี 15% ขึ้นไป', roe == null ? '' : tone(roe >= 15, roe < 8)]);
    rows.push(['de', 'D/E', fin ? 'ไม่ใช้กับกลุ่มการเงิน' : de != null ? f(de) + ' เท่า' : '-', 'หนี้ที่มีดอกเบี้ยต่อทุน เกณฑ์ดีไม่เกิน 1', de == null ? '' : tone(de <= 1, de > 2)]);
    rows.push(['g', 'กำไรโตต่อปี', g != null ? f(g, 1) + '%' : '-', yrs ? 'เฉลี่ย ' + Math.round(yrs) + ' ปีจากงบรายปี' : 'งบย้อนหลังไม่พอ', g == null ? '' : tone(g >= 10, g < 0)]);
    rows.push(['peg', 'PEG', peg != null ? f(peg) + ' เท่า' : '-', 'P/E เทียบการเติบโต เกณฑ์ดีไม่เกิน 1', peg == null ? '' : tone(peg <= 1, peg > 2)]);
    rows.push(['dy', 'ปันผล', dps > 0 ? f(dy) + '%' : 'ไม่จ่ายใน 12 เดือน', '12 เดือนย้อนหลังเทียบราคาตอนนี้', dps > 0 ? tone(dy >= 3 && dy <= 10, false) : '']);
    if (fcfy != null) rows.push(['fcf', 'เงินสดอิสระ', f(fcfy, 1) + '%', 'เทียบมูลค่าบริษัท', tone(fcfy >= 5, fcfy < 0)]);
    if (graham) rows.push(['gn', 'เลขเกรแฮม', f(graham), 'สูตร √(22.5×กำไร×มูลค่าบัญชีต่อหุ้น) ใช้อ้างอิง ไม่ใช่ราคาเป้า', tone(price <= graham, price > graham * 2)]);
    if (rate && sh) rows.push(['mc', 'มูลค่าบริษัท', big(price * sh.v * shK) + ' ' + mc[0], '', '']);
    var head = level === 'ขาดทุน' ? 'ยังขาดทุน วัดด้วย P/E ไม่ได้' : level === 'ข้อมูลไม่พอ' ? 'ข้อมูลไม่พอจะบอกระดับราคา' : 'ราคาเทียบพื้นฐาน: ' + level;
    return { ok: true, v: 1, sym: sym, name: info.longname || m.longName || m.shortName || sym, sector: info.sector || '', industry: info.industry || '', cur: mc[0], price: r2(price), pt: m.regularMarketTime || null,
      eps: r2(eps), bv: r2(bv), pe: r2(pe, 2), pb: r2(pb, 2), roe: r2(roe, 1), roa: r2(roa, 2), de: r2(de, 2), g: r2(g, 1), peg: r2(peg, 2), dy: r2(dy, 2), dps: r2(dps), fcfy: r2(fcfy, 1), graham: r2(graham), pe_med: r2(peMed, 1), pb_med: r2(pbMed, 1),
      level: level, qual: qual, pass: pass, total: chk.length, head: head, votes: votes, chk: chk, warn: warn, notes: notes, rows: rows, hist: hist, years: years, asof: ni ? ni.d : eq ? eq.d : '', basis: basis, med: med || null };
  }

  /** ค่ากลางของกลุ่ม (ตลาดเดียวกัน) จากผลหลายตัว */
  function medians(list, name) { function k(x) { return r2(median(list.map(function (v) { return v[x]; })), 2); } return { name: name, n: list.length, pe: k('pe'), pb: k('pb'), roe: k('roe'), dy: k('dy') }; }
  function group(sym) { return /\.BK$/i.test(sym) ? 'th' : /\.[A-Z]{1,3}$/i.test(sym) ? '' : 'us'; }

  /** ประโยคเดียวรวมมูลค่ากับกราฟ: กราฟเป็นตัวตัดสินเสมอ มูลค่าเป็นข้อมูลเสริม */
  function combo(v, act) {
    if (!v || !v.ok) return '';
    var on = act === 'ซื้อ' || act === 'ทยอยซื้อ';
    if (v.level === 'ต่ำ') return on ? 'กราฟกับมูลค่าไปทางเดียวกัน' + (v.qual === 'เปราะบาง' ? ' แต่ธุรกิจยังเปราะบาง' : '') : 'ราคาไม่แพงเมื่อเทียบพื้นฐาน แต่กราฟยังไม่พร้อม ให้รอสัญญาณกราฟก่อน';
    if (v.level === 'สูง') return on ? 'กราฟดี แต่ราคาแพงเมื่อเทียบพื้นฐาน อย่าไล่ราคา คุมจุดตัดขาดทุนให้ดี' : 'ทั้งกราฟและมูลค่ายังไม่น่าสนใจ';
    if (v.level === 'ขาดทุน') return on ? 'กราฟดี แต่บริษัทยังขาดทุน เหมาะกับไม้เล็ก' : 'บริษัทยังขาดทุน และกราฟยังไม่พร้อม';
    return on ? 'กราฟดี ราคาอยู่ระดับกลางเมื่อเทียบพื้นฐาน' : 'ใช้คำสรุปจากกราฟเป็นหลัก';
  }

  /** 10 แหล่งอ้างอิงที่พี่เลือก เปิดหน้าของหุ้นตัวนั้นเลยถ้าเว็บรองรับ [ชื่อ, ดูอะไร, ลิงก์] */
  function sites(sym, name) {
    var S = String(sym).toUpperCase(), th = /\.BK$/.test(S), us = !/\./.test(S), t = encodeURIComponent(S.replace(/\.BK$/, '')), e = encodeURIComponent(S), o = [];
    var slug = String(name || '').toLowerCase().replace(/[^a-z0-9 ]/g, '').split(' ')[0] || 'stock';
    if (th) {
      o.push(['ตลาดหลักทรัพย์ฯ (SET)', 'P/E, P/BV, งบทางการ', 'https://www.set.or.th/th/market/product/stock/quote/' + t + '/factsheet']);
      o.push(['Settrade', 'ราคาเป้าหมายเฉลี่ยจากโบรก', 'https://www.settrade.com/th/equities/quote/' + t + '/analyst-consensus']);
      o.push(['SiamChart', 'ROE, ROA, D/E ทุกหุ้นไทย', 'https://siamchart.com/stock-info/' + t + '/']);
      o.push(['Finnomena', 'บทความและกองทุน', 'https://www.finnomena.com/']);
    }
    if (us) {
      o.push(['Finviz', 'ตัววัดครบในหน้าเดียว', 'https://finviz.com/quote.ashx?t=' + t]);
      o.push(['Macrotrends', 'กราฟ P/E ย้อนหลังยาว', 'https://www.macrotrends.net/stocks/charts/' + t + '/' + slug + '/pe-ratio']);
    }
    o.push(['GuruFocus', 'GF Value, เลขเกรแฮม', 'https://www.gurufocus.com/stock/' + (th ? 'BKK:' + t : t) + '/summary']);
    o.push(['Morningstar', 'Fair Value, คูเมือง', 'https://www.morningstar.com/search?query=' + t]);
    o.push(['StockAnalysis', 'ตัววัดครบ ใช้เช็กซ้ำ', th ? 'https://stockanalysis.com/quote/bkk/' + t + '/statistics/' : us ? 'https://stockanalysis.com/stocks/' + t.toLowerCase().replace('-', '.') + '/statistics/' : 'https://stockanalysis.com/']);
    o.push(['Yahoo Finance', 'แหล่งงบที่หมูหยองใช้คำนวณ', 'https://finance.yahoo.com/quote/' + e + '/key-statistics/']);
    o.push(['Damodaran (NYU)', 'P/E เฉลี่ยรายอุตสาหกรรมสหรัฐ', 'https://pages.stern.nyu.edu/~adamodar/New_Home_Page/datafile/pedata.html']);
    return o;
  }
  /** ข้อความสั้นสำหรับ AI และ LINE แบบข้อความ */
  function text(v, act) {
    if (!v.ok) return '💎 มูลค่า ' + v.sym + '\n' + v.why;
    return '💎 มูลค่า ' + v.sym.replace(/\.BK$/, '') + ' • ' + v.head + ' • ธุรกิจ' + v.qual + (v.total >= 3 ? ' (' + v.pass + '/' + v.total + ')' : '') + '\n' +
      v.rows.filter(function (r) { return r[0] !== 'mc'; }).map(function (r) { return '• ' + r[1] + ' ' + r[2] + (r[0] === 'pe' && v.pe_med ? ' (ค่ากลางของตัวเอง ' + v.pe_med + ')' : ''); }).join('\n') +
      (v.warn.length ? '\n⚠️ ' + v.warn.join('\n⚠️ ') : '') + (v.notes.length ? '\nℹ️ ' + v.notes.join('\nℹ️ ') : '') + (act ? '\n🧩 ' + combo(v, act) : '') + '\nงบ ' + v.basis + ' ถึง ' + v.asof + ' • ราคา ' + f(v.price) + ' ' + v.cur;
  }
  return { urls: urls, fxPair: fxPair, fxUrl: fxUrl, build: build, medians: medians, group: group, combo: combo, sites: sites, text: text, applies: applies, fmt: f };
})();

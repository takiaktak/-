// 🇹🇭 ชื่อย่อที่ซ้ำกับหุ้นสหรัฐ (เช่น KCE, BA) ให้หมายถึงหุ้นไทยก่อน อยากได้หุ้นสหรัฐพิมพ์ KCE.US (เจ้าของแจ้ง KCE ผิดตัว 1 ม.ค. 2570)
var TH_SYMS = ' ADVANC AOT AWC BANPU BBL BCP BCH BDMS BEM BH BJC BTS CBG CCET CENTEL COM7 CPALL CPAXT CPF CPN CRC DELTA EGCO GPSC GULF HMPRO IVL KBANK KCE KTB KTC LH MINT MTC OR OSP PTT PTTEP PTTGC RATCH SCB SCC SCGP TCAP TISCO TLI TOP TRUE TTB WHA BA BLA CK DOHOME ERW GLOBAL HANA ICHI JMART JMT KKP M PLANB QH RBF SAWAD SIRI SPALI STA STGT TIDLOR TQM TU VGI SPRC AP AMATA BAM CHG ';
var US_SYMS = ' SPY QQQ IWM DIA AAPL NVDA MSFT GOOGL AMZN META AVGO TSLA AMD MU TSM JPM BRK-B LLY NFLX COST V MA UNH XOM PLTR ORCL ASML CRM WMT KO PG HD ABBV QCOM ';
var COIN_SYMS = ' BTC ETH SOL XRP BNB DOGE ADA ';
var DUP_SYMS = ' BCH BH CPF CRC KCE KTB LH MINT MTC SCC TOP BA M QH SIRI TU VGI SPRC AP BAM ';   // มีทั้งหุ้นไทยและหุ้นสหรัฐชื่อเดียวกัน
function thDup_(ys) { return DUP_SYMS.indexOf(' ' + String(ys).replace(/\.BK$/, '') + ' ') > -1; }
function dupNote_(ys) {
  if (!thDup_(ys)) return '';
  var s = String(ys).replace(/\.BK$/, '');
  return /\.BK$/.test(ys) ? '\n🇹🇭 ' + s + ' ตัวนี้คือหุ้นไทย ถ้าหมายถึงหุ้นสหรัฐ พิมพ์ ' + s + '.US' : '\n🇺🇸 ' + s + ' ตัวนี้คือหุ้นสหรัฐ ถ้าหมายถึงหุ้นไทย พิมพ์ ' + s;
}
/** พอร์ตจากรูป: ชื่อซ้ำ 2 ตลาด เลือกตัวที่ราคาใกล้ราคาในรูปกว่า */
function portSym_(name, last) {
  var ys = resolveSym_(name); if (!/\.BK$/.test(ys) || !thDup_(ys) || !(last > 0)) return ys;
  var gap = function (s) { var A = mooAnalyzeSym_(s); return A && A.close > 0 ? Math.abs(Math.log(last / A.close)) : 99; }, g = gap(ys);
  if (g < 0.1) return ys;
  var us = ys.replace(/\.BK$/, ''); return gap(us) < g ? us : ys;
}
function resolveSym_(q) {
  q = String(q || '').replace(/https?:\/\/\S+/g, ' ').replace(/(^|[^A-Za-z])(?:P\/?E|P\/?BV?|D\/?E|ROE|TOP\s*(?:3|5|10|20))(?![A-Za-z])/gi, '$1 ');
  var usEx = /(NASDAQ|NYSE|AMEX)\s*:/i.test(q);
  var toks = (q.match(/[A-Za-z][A-Za-z0-9.\-]{0,11}/g) || []).map(function (t) { return t.replace(/[.\-]+$/, ''); }).filter(function (t) { return t !== 'or' && t !== 'Or' && !/^(the|is|buy|sell|ok|rsi|ema|macd|atr|fibo|stop|vs|and|set|us|usa|nasdaq|nyse|amex)$/i.test(t); });
  if (!toks.length && /(^|[^A-Za-z])or([^A-Za-z]|$)/.test(q)) toks = ['OR'];
  if (!toks.length) return '';
  var T = toks[0].toUpperCase(), wantUS = usEx || /\.US$/.test(T) || (toks.length === 1 && /หุ้น(สหรัฐ|อเมริกา|เมกา)/.test(q)), has = function (L) { return L.indexOf(' ' + T + ' ') > -1; };
  T = T.replace(/\.US$/, '');
  if (!wantUS && has(TH_SYMS)) return T + '.BK';
  if (!wantUS && has(COIN_SYMS)) return T + '-USD';
  if (has(US_SYMS) || /\.BK$/.test(T) || (wantUS && has(DUP_SYMS))) return T;
  var c = CacheService.getScriptCache(), key = 'SYM2_' + (wantUS ? 'US_' : '') + T, hit = c.get(key);
  if (hit !== null) return hit;
  var out = '';
  try {
    var r = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(T) + '&quotesCount=10&newsCount=0', { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() === 200) {
      var qs = (JSON.parse(r.getContentText()).quotes || []).filter(function (x) { return /EQUITY|ETF|CRYPTOCURRENCY|INDEX|FUTURE|CURRENCY/.test(x.quoteType || ''); });
      var ex = qs.filter(function (x) { return x.symbol === T; })[0], th = qs.filter(function (x) { return x.symbol === T + '.BK'; })[0];
      var pick = wantUS ? ex : th || ex;
      if (pick) out = pick.symbol;
      else if (!wantUS) { var o = /^[A-Z][A-Z0-9]{0,7}$/.test(T) ? ohlc_(T + '.BK', 'D') : null; out = o && !o.error && o.bars && o.bars.length ? T + '.BK' : (qs[0] || {}).symbol || ''; }   // ค้นชื่อไม่เจอตรงตัว ลองหุ้นไทยก่อนเดาตัวที่ชื่อคล้าย
    }
  } catch (e) { logErr_(e); }
  c.put(key, out, out ? 21600 : 600);
  return out;
}

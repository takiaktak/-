// 🇹🇭 ชื่อย่อที่ซ้ำกับหุ้นสหรัฐ (เช่น KCE, BA) ให้หมายถึงหุ้นไทยก่อน อยากได้หุ้นสหรัฐพิมพ์ KCE.US (เจ้าของแจ้ง KCE ผิดตัว 1 ม.ค. 2570)
var TH_SYMS = ' ADVANC AOT AWC BANPU BBL BCP BCH BDMS BEM BH BJC BTS CBG CCET CENTEL COM7 CPALL CPAXT CPF CPN CRC DELTA EGCO GPSC GULF HMPRO IVL KBANK KCE KTB KTC LH MINT MTC OR OSP PTT PTTEP PTTGC RATCH SCB SCC SCGP TCAP TISCO TLI TOP TRUE TTB WHA BA BLA CK DOHOME ERW GLOBAL HANA ICHI JMART JMT KKP M PLANB QH RBF SAWAD SIRI SPALI STA STGT TIDLOR TQM TU VGI SPRC AP AMATA BAM CHG ';
var US_SYMS = ' SPY QQQ IWM DIA AAPL NVDA MSFT GOOGL AMZN META AVGO TSLA AMD MU TSM JPM BRK-B LLY NFLX COST V MA UNH XOM PLTR ORCL ASML CRM WMT KO PG HD ABBV QCOM ';
var COIN_SYMS = ' BTC ETH SOL XRP BNB DOGE ADA ';
function resolveSym_(q) {
  q = String(q || '');
  var toks = (q.replace(/https?:\/\/\S+/g, ' ').match(/[A-Za-z][A-Za-z0-9.\-]{0,11}/g) || []).map(function (t) { return t.replace(/[.\-]+$/, ''); }).filter(function (t) { return !/^(the|is|buy|sell|ok|rsi|ema|macd|atr|fibo|stop|vs|and|or|set|us|usa|nasdaq|nyse)$/.test(t) && !/^(THE|IS|BUY|SELL|OK|RSI|EMA|MACD|ATR|FIBO|STOP|VS|AND|SET|US|USA|NASDAQ|NYSE)$/.test(t); });
  if (!toks.length) return '';
  var T = toks[0].toUpperCase(), wantUS = /\.US$/.test(T) || (toks.length === 1 && /หุ้น(สหรัฐ|อเมริกา|เมกา)/.test(q)), has = function (L) { return L.indexOf(' ' + T + ' ') > -1; };
  T = T.replace(/\.US$/, '');
  if (!wantUS && has(TH_SYMS)) return T + '.BK';
  if (!wantUS && has(COIN_SYMS)) return T + '-USD';
  if (has(US_SYMS)) return T;
  var c = CacheService.getScriptCache(), key = 'SYM2_' + (wantUS ? 'US_' : '') + T, hit = c.get(key);
  if (hit !== null) return hit;
  var out = '';
  try {
    var r = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(T) + '&quotesCount=10&newsCount=0', { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() === 200) {
      var qs = (JSON.parse(r.getContentText()).quotes || []).filter(function (x) { return /EQUITY|ETF|CRYPTOCURRENCY|INDEX|FUTURE|CURRENCY/.test(x.quoteType || ''); });
      var ex = qs.filter(function (x) { return x.symbol === T; })[0], th = qs.filter(function (x) { return x.symbol === T + '.BK'; })[0];
      var pick = wantUS ? ex : th || ex || qs[0];
      if (pick) out = pick.symbol;
    }
  } catch (e) { logErr_(e); }
  c.put(key, out, out ? 21600 : 600);
  return out;
}

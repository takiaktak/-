var SCREEN_US = ['NVDA', 'MSFT', 'AAPL', 'AMZN', 'GOOGL', 'META', 'AVGO', 'TSLA', 'AMD', 'NFLX', 'COST', 'JPM', 'V', 'MA', 'LLY', 'UNH', 'XOM', 'BRK-B', 'PLTR', 'ORCL', 'TSM', 'ASML', 'CRM', 'WMT', 'KO', 'PG', 'HD', 'ABBV', 'MU', 'QCOM'];
var TH_FIRST = 'ADVANC AOT AWC BANPU BBL BCP BCH BDMS BEM BH BJC BTS CBG CCET CENTEL COM7 CPALL CPAXT CPF CPN CRC DELTA EGCO GPSC GULF HMPRO IVL KBANK KCE KTB KTC LH MINT MTC OR OSP PTT PTTEP PTTGC RATCH SCB SCC SCGP TCAP TISCO TLI TOP TRUE TTB WHA BA BLA CK DOHOME ERW GLOBAL HANA ICHI JMART JMT KKP M PLANB QH RBF SAWAD SIRI SPALI STA STGT TIDLOR TQM TU VGI SPRC AP AMATA BAM CHG'.split(' ');
function resolveSym_(q) {
  var toks = (q.replace(/https?:\/\/\S+/g, ' ').match(/[A-Za-z][A-Za-z0-9.\-]{0,9}/g) || []).filter(function (t) { return t === 'OR' || !/^(the|is|buy|sell|ok|rsi|ema|macd|atr|fibo|stop|vs|and|or)$/i.test(t); });
  if (!toks.length && /^\s*or(?![A-Za-z])/i.test(q)) toks = ['OR'];   // พิมพ์ or ตัวเล็กขึ้นต้น = หุ้น OR
  if (!toks.length) return '';
  var T = toks[0].toUpperCase().replace(/[.\-]+$/, ''), dotUS = /\.US$/.test(T); if (dotUS) T = T.slice(0, -3);   // KCE.US = KCE US
  var us = dotUS || new RegExp('(?:^|[^A-Z0-9])' + T.replace(/[.\-]/g, '\\$&') + '[.\\s]*(?:US|USA|อเมริกา|สหรัฐ)(?![A-Z])', 'i').test(q);
  if (!us && TH_FIRST.indexOf(T) >= 0) return T + '.BK';
  if (!us && /^(BTC|ETH|SOL|XRP|BNB|DOGE|ADA)$/.test(T)) return T + '-USD';   // เหรียญ: ตลาดไทยมีหุ้นชื่อ BTC ด้วย กันสลับตัว
  var c = CacheService.getScriptCache(), key = (us ? 'SYMUS2_' : 'SYM3_') + T, hit = c.get(key);
  if (hit !== null) return hit;
  var out = '', sure = false;
  try {
    var r = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(T) + '&quotesCount=6&newsCount=0', { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() === 200) {
      var qs = (JSON.parse(r.getContentText()).quotes || []).filter(function (x) { return /EQUITY|ETF|CRYPTOCURRENCY|INDEX|FUTURE|CURRENCY/.test(x.quoteType || ''); });
      var ex = qs.filter(function (x) { return x.symbol === T; })[0], bk = qs.filter(function (x) { return x.symbol === T + '.BK'; })[0];
      var pick = us || SCREEN_US.indexOf(T) >= 0 ? ex || qs[0] : bk || ex || qs[0];
      if (pick) out = pick.symbol;
      sure = !!pick;
      if (!us && !ex && !bk && /^[A-Z][A-Z0-9]{0,7}$/.test(T)) {   // ไม่เจอชื่อตรงตัว: เช็กว่ามีหุ้นไทยชื่อนี้ไหม ก่อนใช้ตัวที่ชื่อแค่คล้าย
        var o = ohlc_(T + '.BK', 'D');
        if (o && !o.error && o.bars && o.bars.length) { out = T + '.BK'; sure = true; }
        else sure = sure && /\(404\)/.test((o && o.error) || '');
      }
    }
  } catch (e) { logErr_(e); }
  c.put(key, out, sure ? 21600 : 300);   // ไม่แน่ใจ จำแค่ 5 นาที
  return out;
}


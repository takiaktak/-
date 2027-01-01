function resolveSym_(q) {
  var toks = (q.replace(/https?:\/\/\S+/g, ' ').match(/[A-Za-z][A-Za-z0-9.\-]{0,9}/g) || []).filter(function (t) { return !/^(the|is|buy|sell|ok|rsi|ema|macd|atr|fibo|stop|vs|and|or)$/i.test(t); });
  if (!toks.length) return '';
  var T = toks[0].toUpperCase(), c = CacheService.getScriptCache(), hit = c.get('SYM_' + T);
  if (hit !== null) return hit;
  var out = '';
  try {
    var r = UrlFetchApp.fetch('https://query1.finance.yahoo.com/v1/finance/search?q=' + encodeURIComponent(T) + '&quotesCount=6&newsCount=0', { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() === 200) {
      var qs = (JSON.parse(r.getContentText()).quotes || []).filter(function (x) { return /EQUITY|ETF|CRYPTOCURRENCY|INDEX|FUTURE|CURRENCY/.test(x.quoteType || ''); });
      var pick = qs.filter(function (x) { return x.symbol === T; })[0] || qs.filter(function (x) { return x.symbol === T + '.BK'; })[0] || qs[0];
      if (pick) out = pick.symbol;
    }
  } catch (e) { logErr_(e); }
  c.put('SYM_' + T, out, 21600);
  return out;
}

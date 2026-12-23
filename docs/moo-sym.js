/* 🔤 ชื่อหุ้นและช่องค้นหา ใช้ร่วมกันระหว่าง chart.html และ price.html */
var API = 'https://script.google.com/macros/s/AKfycbyeff2aeJZhPVIvIovslPuxMgJ7ZoBdam5fRitiPlQkgyomRfoChLxZXZQed28rZ9_A/exec';
var SUF = { HKEX: '.HK', TSE: '.T', LSE: '.L', XETR: '.DE', FWB: '.F', EURONEXT: '.PA', SIX: '.SW', BME: '.MC', MIL: '.MI', SSE: '.SS', SZSE: '.SZ', KRX: '.KS', KOSDAQ: '.KQ', ASX: '.AX', TSX: '.TO', NSE: '.NS', BSE: '.BO', SGX: '.SI', TWSE: '.TW', IDX: '.JK', MYX: '.KL', HOSE: '.VN', BMFBOVESPA: '.SA', OMXSTO: '.ST', OSL: '.OL', OMXCOP: '.CO' };
function toYahoo(s) {   // ชื่อแบบ TradingView → ชื่อที่ Yahoo ใช้ (ส่งให้ relay)
  var m = s.match(/^([A-Z_]+):(.+)$/); if (!m || !SUF[m[1]]) return s;
  var t = m[2]; if (m[1] === 'HKEX') t = ('0000' + t).slice(-Math.max(4, t.length));
  return t + SUF[m[1]];
}
function toTV(s) {      // ชื่อ Yahoo → ชื่อ TradingView สำหรับปุ่มเปิดใน TradingView
  if (s.indexOf(':') > -1) return s.replace(/^CRYPTO:(\w+)/, 'BINANCE:$1USDT').replace(/^NASDAQ:/, '');
  var m = s.match(/^(.+)(\.[A-Z]{1,3})$/);
  if (m) { if (m[2] === '.BK') return 'SET:' + m[1]; for (var k in SUF) if (SUF[k] === m[2]) return k + ':' + (k === 'HKEX' ? String(+m[1]) : m[1]); return m[1]; }
  var c = s.match(/^(\w+)-USD$/); if (c) return 'BINANCE:' + c[1] + 'USDT';
  return s;
}
function escH(x) { return String(x == null ? '' : x).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function find(q) { return fetch(API + '?find=' + encodeURIComponent(q)).then(function (r) { return r.json(); }).then(function (j) { return j.r || []; }); }
function getBars(s, tf) { return fetch(API + '?ohlc=' + encodeURIComponent(toYahoo(s)) + '&tf=' + tf).then(function (r) { return r.json(); }); }
function getValue(s) { return fetch(API + '?val=' + encodeURIComponent(toYahoo(s))).then(function (r) { return r.json(); }); }
/** ช่องค้นหา: พิมพ์ชื่อหรือตัวย่อ แล้วเลือกจากรายการ (หุ้นทั่วโลก ETF กองทุน คริปโต) */
function searchBox(q, box, go) {
  var timer, seq = 0, list = [], on = -1;
  function paint() {
    box.innerHTML = list.map(function (x, i) { return '<div data-i="' + i + '"' + (i === on ? ' class="on"' : '') + '><b>' + escH(x.s) + '</b> ' + escH(x.n) + '<small>' + escH(x.ex) + ' • ' + escH(x.t) + '</small></div>'; }).join('');
    box.style.display = list.length ? 'block' : 'none';
  }
  function pick(x) { box.style.display = 'none'; go(x.s); }
  q.addEventListener('focus', function () { q.select(); });
  q.addEventListener('input', function () {
    clearTimeout(timer); var v = q.value.trim(); on = -1;
    if (v.length < 2) { list = []; paint(); return; }
    timer = setTimeout(function () { var my = ++seq; find(v).then(function (r) { if (my === seq) { list = r.slice(0, 10); paint(); } }).catch(function () {}); }, 250);
  });
  q.addEventListener('keydown', function (e) {
    if (!list.length || box.style.display === 'none') return;
    if (e.key === 'ArrowDown') { on = Math.min(on + 1, list.length - 1); paint(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { on = Math.max(on - 1, 0); paint(); e.preventDefault(); }
    else if (e.key === 'Enter' && on > -1) { pick(list[on]); e.preventDefault(); }
    else if (e.key === 'Escape') { box.style.display = 'none'; }
  });
  box.addEventListener('mousedown', function (e) { var d = e.target.closest('[data-i]'); if (d) { e.preventDefault(); pick(list[+d.dataset.i]); } });
  q.addEventListener('blur', function () { setTimeout(function () { box.style.display = 'none'; }, 150); });
}
/** คำที่พิมพ์ในช่องค้นหา → ชื่อที่ใช้เปิดหน้า */
function typed(v) {
  v = v.trim().toUpperCase();
  if (v && v.indexOf(':') < 0) v = /^(BTC|ETH|SOL|XRP)/.test(v) ? 'CRYPTO:' + v.replace(/USDT?$/, '') : /^(GOLD|XAU)/.test(v) ? 'TVC:GOLD' : v;
  return v;
}

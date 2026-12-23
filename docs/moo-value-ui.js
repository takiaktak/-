/* 💎 การ์ดมูลค่าหุ้น วาดจากผลของ moo-value.js (?val= ของ relay) ใช้ใน chart.html และ price.html */
(function () {
  var st = document.createElement('style');
  st.textContent = '.tabs{display:flex;gap:8px;padding:10px 12px;background:var(--bg);border-bottom:1px solid var(--line);overflow-x:auto}' +
    '.tabs a{flex:1 1 0;min-width:0;min-height:44px;display:flex;align-items:center;justify-content:center;padding:0 6px;border:1px solid var(--line);border-radius:10px;background:var(--panel);color:var(--txt);text-decoration:none;font-weight:600;font-size:clamp(12px,3.6vw,15px);white-space:nowrap}' +
    '.tabs a[aria-current]{background:var(--pink);border-color:var(--pink);color:#111}' +
    '.val{background:var(--panel);border:1px solid var(--line);border-radius:12px;padding:14px;margin:14px 0;scroll-margin-top:12px}' +
    '.val h2{font-size:18px;margin:0 0 2px;color:var(--pink)}.val .sub{color:var(--mut);font-size:13px;margin:0 0 10px;line-height:1.5}' +
    '.vtop{display:flex;flex-wrap:wrap;gap:8px;margin:0 0 10px}.vtop span{padding:6px 12px;border-radius:999px;border:1px solid currentColor;font-weight:700;font-size:14px}' +
    '.vg{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}' +
    '.vg>div{background:#0b0e14;border:1px solid var(--line);border-radius:10px;padding:10px}.vg small{display:block;color:var(--mut);font-size:12px;line-height:1.4}.vg b{display:block;font-size:18px;margin:2px 0;font-variant-numeric:tabular-nums}' +
    '.val ul{margin:10px 0 0;padding:0;list-style:none;font-size:14px;line-height:1.7}.val .w{color:#f6c343}' +
    '.val details{margin-top:12px}.val summary::before{content:"▸";margin-right:8px;color:var(--pink)}.val details[open]>summary::before{content:"▾"}.val summary{cursor:pointer;min-height:44px;display:flex;align-items:center;font-weight:600}' +
    '.src{display:grid;grid-template-columns:repeat(auto-fill,minmax(145px,1fr));gap:8px}.src a{display:block;padding:10px 12px;border:1px solid var(--line);border-radius:10px;color:var(--txt);text-decoration:none;font-weight:600;font-size:14px}.src a small{display:block;color:var(--mut);font-weight:400}.src a:hover,.tabs a:hover{border-color:var(--pink)}' +
    '.up{color:#26a69a}.dn{color:#ef5350}.yl{color:#f6c343}a:focus-visible,button:focus-visible,summary:focus-visible{outline:2px solid var(--pink);outline-offset:2px}';
  document.head.appendChild(st);
  var LV = { 'ต่ำ': 'up', 'กลาง': 'yl', 'สูง': 'dn', 'ขาดทุน': 'dn' }, QL = { 'แข็งแรง': 'up', 'พอใช้': 'yl', 'เปราะบาง': 'dn' };
  function srcs(sym, name) { return '<div class="src">' + MOOV.sites(sym, name).map(function (s) { return '<a href="' + escH(s[2]) + '" target="_blank" rel="noopener">' + escH(s[0]) + '<small>' + escH(s[1]) + '</small></a>'; }).join('') + '</div>'; }
  window.MOOVUI = {
    tabs: function (el, s, on) {
      var q = '?s=' + encodeURIComponent(s);
      el.className = 'tabs'; el.innerHTML = [['chart', 'chart.html' + q, '🐷 กราฟหมูหยอง'], ['price', 'price.html' + q, '💹 ราคาปัจจุบัน'], ['value', 'price.html' + q + '#value', '💎 มูลค่าหุ้น']].map(function (t) { return '<a href="' + t[1] + '"' + (t[0] === on ? ' aria-current="page"' : '') + '>' + t[2] + '</a>'; }).join('');
    },
    card: function (v, act) {
      if (!v || !v.ok) return '<h2>💎 มูลค่าหุ้น</h2><p class="sub">' + escH(v && v.why || 'ยังดึงข้อมูลไม่ได้ ลองใหม่อีกครั้ง') + '</p>';
      return '<h2>💎 มูลค่าหุ้น ' + escH(v.sym.replace(/\.BK$/, '')) + '</h2><p class="sub">' + escH(v.name) + (v.industry ? ' • ' + escH(v.industry) : '') + '<br>งบ ' + escH(v.basis) + ' ถึง ' + escH(v.asof) + ' • คิดจากราคา ' + MOOV.fmt(v.price) + ' ' + escH(v.cur) + '</p>' +
        '<div class="vtop"><span class="' + (LV[v.level] || '') + '">' + escH(v.head) + '</span><span class="' + (QL[v.qual] || '') + '">ธุรกิจ: ' + escH(v.qual) + (v.total >= 3 ? ' ' + v.pass + '/' + v.total : '') + '</span></div>' +
        '<div class="vg">' + v.rows.map(function (r) { return '<div><small>' + escH(r[1]) + '</small><b class="' + r[4] + '" data-k="' + r[0] + '">' + escH(r[2]) + '</b><small>' + escH(r[3]) + '</small></div>'; }).join('') + '</div>' +
        '<ul>' + (act ? '<li>🧩 ' + escH(MOOV.combo(v, act)) + '</li>' : '') + v.warn.map(function (w) { return '<li class="w">⚠️ ' + escH(w) + '</li>'; }).join('') + v.notes.map(function (w) { return '<li>ℹ️ ' + escH(w) + '</li>'; }).join('') +
        (v.med && v.med.n > 5 ? '<li>📏 ค่ากลางของ' + escH(v.med.name) + ' ' + v.med.n + ' ตัว: P/E ' + MOOV.fmt(v.med.pe, 1) + ' • P/BV ' + MOOV.fmt(v.med.pb, 1) + ' • ROE ' + MOOV.fmt(v.med.roe, 1) + '%</li>' : '') + '</ul>' +
        '<details><summary>ดูว่าหมูหยองให้คะแนนยังไง</summary><ul>' + v.votes.map(function (x) { return '<li>' + (x[1] > 0 ? '✅' : x[1] < 0 ? '❌' : '➖') + ' ' + escH(x[0]) + '</li>'; }).join('') + v.chk.map(function (x) { return '<li>' + (x[1] ? '✅' : '❌') + ' ' + escH(x[0]) + '</li>'; }).join('') + '</ul></details>' +
        '<details open><summary>เช็กซ้ำกับเว็บอ้างอิง</summary>' + srcs(v.sym, v.name) + '</details>';
    }
  };
})();

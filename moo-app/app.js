{
/* หมูหยอง app (prototype). Reads the same signals.json the LINE bot, chart and report use. */
const LIVE = 'https://takiaktak.github.io/-/';
const CHART = LIVE + 'chart.html?s=';
const LEARN = LIVE + 'learn.html';
const LINE_ADD = 'https://line.me/R/ti/p/@154bxlwe';
const $ = s => document.querySelector(s);
const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const n = (x, d) => x == null || isNaN(x) ? '-' : Number(x).toLocaleString('en-US', { minimumFractionDigits: d ?? 2, maximumFractionDigits: d ?? 2 });
const thDate = t => t ? new Date(t).toLocaleDateString('th-TH', { day: 'numeric', month: 'short', year: '2-digit' }) : '-';

let SIG = null, MORNING = null, roomSym = '', pendAsk = null, pendCalc = null;

async function getJSON(name) {
  for (const url of [LIVE + name, 'data/' + name]) {
    try { const r = await fetch(url, { cache: 'no-store' }); if (r.ok) return await r.json(); } catch (e) {}
  }
  return null;
}

/* ONE brain: verdicts come only from items[].moo (docs/moo-core.js).
   Safe wording maps the 5 verbs the same way the LINE bot does for friends. */
const SAFE = { 'ซื้อ': 'น่าจับตา', 'ทยอยซื้อ': 'น่าจับตา', 'รอ': 'รอ', 'ไม่ซื้อ': 'เลี่ยง', 'ขาย': 'เลี่ยง' };
const TONE = { 'ซื้อ': 'up', 'ทยอยซื้อ': 'up', 'น่าจับตา': 'up', 'รอ': 'wait', 'ไม่ซื้อ': 'down', 'ขาย': 'down', 'เลี่ยง': 'down' };
function fullWords() { const u = Store.me(); return u && u.role === 'owner' || !Store.db().settings.safeWords; }
function word(act) { return fullWords() ? act : (SAFE[act] || act); }
function pill(act) { const w = word(act); return `<span class="pill ${TONE[w] || 'wait'}">${esc(w)}</span>`; }

function toast(msg) { const t = $('#toast'); t.textContent = msg; t.classList.add('on'); clearTimeout(toast.h); toast.h = setTimeout(() => t.classList.remove('on'), 2600); }

const PAGES = [
  ['home', 'หน้าแรก'], ['room', 'ห้องหมูหยอง'], ['scan', 'คัดหุ้น'], ['report', 'รายงานเช้า'], ['calc', 'คำนวณไม้'], ['learn', 'ห้องเรียน']
];
function chrome() {
  if (Store.mode === 'real') $('#demo').textContent = 'ช่วงเปิดให้ลองใช้ฟรี ยังไม่เก็บเงิน';
  const v = location.hash.slice(1) || 'home', u = Store.me();
  const items = PAGES.concat(Store.isAdmin() ? [['admin', 'หลังบ้าน']] : []);
  $('#nav').innerHTML = items.map(([k, t]) => `<a href="#${k}"${k === v ? ' aria-current="page"' : ''}>${t}</a>`).join('');
  $('#who').innerHTML = u
    ? `<a class="me" href="#account">${esc(u.name)}<small>${badge(u)}</small></a>`
    : `<a class="btn ghost" href="#login">เข้าสู่ระบบ</a><a class="btn" href="#login">ทดลองฟรี 14 วัน</a>`;
}
function badge(u) {
  const a = Store.access(u);
  if (u.role === 'owner') return 'เจ้าของ';
  if (a === 'trial') return 'ทดลองถึง ' + thDate(u.trialEnd);
  if (a === 'paid') return Store.PLANS[u.plan].name + ' ถึง ' + thDate(u.expires);
  if (a === 'expired') return 'หมดอายุ';
  return 'ฟรี';
}
function gate(html, msg) {
  return `<div class="gate"><div class="blur" aria-hidden="true">${html}</div><div class="lock"><p>${msg}</p><a class="btn" href="${Store.me() ? '#account' : '#login'}">${Store.me() ? 'ดูแพ็กเกจ' : 'ทดลองฟรี 14 วัน'}</a></div></div>`;
}

/* ---------- views ---------- */
const V = {};

V.home = () => {
  const items = SIG ? SIG.items : [];
  const cnt = {}; items.forEach(i => { const w = word(i.moo && i.moo.act); cnt[w] = (cnt[w] || 0) + 1; });
  const watch = items.filter(i => i.moo && (i.moo.act === 'ซื้อ' || i.moo.act === 'ทยอยซื้อ')).slice(0, 3);
  const sample = watch[0] || items[0];
  const plans = ['m1', 'm6', 'y1'].map(k => { const p = Store.PLANS[k]; const per = Math.round(p.price / (p.days / 30)); return `<div class="plan${k === 'y1' ? ' best' : ''}"><h3>${p.name}</h3><p class="price">${n(p.price, 0)} <small>บาท</small></p><p class="per">ตกเดือนละ ${per} บาท</p>${k === 'y1' ? '<p class="tag">คุ้มสุด + ชวนเพื่อนฟรี 1 เดือน</p>' : ''}<a class="btn" href="${Store.me() ? '#account' : '#login'}">เริ่มเลย</a></div>`; }).join('');
  return `
<section class="hero">
  <div class="hero-text">
    <h1>หมูหยองอ่านกราฟให้ ตอบเหมือนกันทุกที่ ทั้งเว็บ แอป และ LINE</h1>
    <p>หุ้นไทย หุ้นสหรัฐ ทอง และคริปโต สรุปเป็นคำเดียวที่ชัด พร้อมจุดตัดขาดทุน เป้า และขนาดไม้ตามกฎเสี่ยง 1% ต่อไม้</p>
    <div class="cta"><a class="btn big" href="${Store.me() ? '#room' : '#login'}">ทดลองฟรี 14 วัน</a><a class="btn ghost big" href="#pricing">ดูแพ็กเกจ</a></div>
    <p class="small">ไม่ต้องใช้บัตร ยืนยันอีเมลด้วยรหัส 6 หลัก</p>
  </div>
  <div class="board">
    <div class="board-head"><img src="icon.svg" alt="" width="44" height="44"><div><b>สรุปจากสมองหมูหยอง</b><small>${SIG ? 'อัปเดต ' + esc(SIG.generated_bkk) + ' น. • ' + items.length + ' ตัว' : 'กำลังโหลด'}</small></div></div>
    <div class="bars">${Object.entries(cnt).map(([w, c]) => `<div class="bar"><span>${esc(w)}</span><i class="${TONE[w] || 'wait'}" style="width:${Math.max(6, c / items.length * 100)}%"></i><b>${c}</b></div>`).join('')}</div>
    ${sample ? `<div class="mini"><div><b>${esc(sample.symbol)}</b> <small>${esc(sample.group)}</small></div>${pill(sample.moo.act)}<p>${esc(sample.moo.trend)} • ปิด ${n(sample.close)} • stop ${n(sample.moo.stop)}</p></div>` : ''}
  </div>
</section>
<section class="band">
  <h2>ทุกอย่างที่หมูหยองทำให้</h2>
  <div class="feats">
    ${[
      ['ห้องหมูหยอง', 'พิมพ์ชื่อหุ้น ได้แนวโน้ม คำสรุป แนวรับแนวต้าน stop และเป้า จากสมองตัวเดียวกับกราฟและ LINE'],
      ['คัดหุ้นอัตโนมัติ', 'กรองหุ้นกว่า 100 ตัวทุกเช้า ตามแนวโน้ม RSI วอลุ่ม และคะแนน 7 ข้อ'],
      ['รายงานเช้า 10 โมง', 'ภาพตลาด ข่าวสำคัญ และหุ้นน่าจับตา ส่งเข้า LINE และดูย้อนหลังในเว็บ'],
      ['คลิปข่าวรายวัน', 'ผู้ประกาศการ์ตูนหมูหยองสรุปตลาดให้ฟังทุกวัน'],
      ['หมอพอร์ต', 'ส่งรูปพอร์ตในแชท LINE ได้แผนแก้พอร์ต 4 กล่อง'],
      ['คำนวณไม้', 'ใส่เงินกับราคา ได้จำนวนหุ้นตามกฎเสี่ยง 1% และเพดาน 30% ต่อตัว']
    ].map(([t, d]) => `<div class="feat"><h3>${t}</h3><p>${d}</p></div>`).join('')}
  </div>
</section>
<section class="band alt" id="pricing">
  <h2>แพ็กเกจ</h2>
  <p>เริ่มฟรี 14 วัน ใช้ได้ทุกอย่าง แล้วค่อยเลือก ถ้าไม่ต่อก็ยังใช้แบบฟรีได้ (ค้นหุ้นวันละ ${Store.FREE_LOOKUPS} ครั้ง ห้องเรียน และคลิป)</p>
  <div class="plans">${plans}</div>
</section>
<section class="band">
  <h2>คำถามที่พบบ่อย</h2>
  ${[
    ['หมูหยองต่างจากที่อื่นอย่างไร', 'ทุกช่องทางใช้สมองตัวเดียวกัน กราฟ เว็บ รายงาน คลิป และบอท LINE จึงตอบตรงกันเสมอ และบอกขนาดความเสี่ยงชัดเจน'],
    ['หมูหยองซื้อขายแทนเราไหม', 'ไม่ หมูหยองเป็นเครื่องมือช่วยอ่านกราฟ ผู้ใช้ตัดสินใจเองทุกครั้ง'],
    ['จ่ายเงินอย่างไร', 'สแกน PromptPay หรือบัตร ระบบเปิดสิทธิ์ให้อัตโนมัติ (ต้นแบบนี้ยังไม่เก็บเงินจริง)'],
    ['ใช้บนมือถือได้ไหม', 'ได้ เปิดเว็บแล้วกด "เพิ่มไปยังหน้าจอโฮม" จะได้ไอคอนหมูหยองเหมือนแอป'],
    ['ลบบัญชีได้ไหม', 'ได้ ที่หน้าบัญชีของฉัน กดลบบัญชีได้ทันที']
  ].map(([q, a]) => `<details><summary>${q}</summary><p>${a}</p></details>`).join('')}
</section>`;
};

V.login = () => `
<section class="narrow">
  <h1>เข้าสู่ระบบ / ทดลองฟรี</h1>
  <form id="f-email" class="card">
    <label for="email">อีเมล</label><input id="email" type="email" required autocomplete="email" placeholder="you@example.com">
    <label for="nm">ชื่อที่ให้หมูหยองเรียก (สมัครใหม่)</label><input id="nm" autocomplete="nickname">
    <button class="btn">${Store.mode === 'real' ? 'ส่งลิงก์เข้าอีเมล' : 'ขอรหัส 6 หลัก'}</button>
  </form>
  <form id="f-code" class="card" hidden>
    <p id="codehint" class="note"></p>
    <label for="code">รหัส 6 หลัก</label><input id="code" inputmode="numeric" maxlength="6" required>
    <button class="btn">ยืนยัน</button>
  </form>
  ${Store.mode === 'real' ? '' : `<div class="card">
    <p class="small">ทางลัดสำหรับดูต้นแบบ</p>
    <div class="row"><button class="btn ghost" data-demo="owner">เข้าเป็นเจ้าของ (หลังบ้าน)</button><button class="btn ghost" data-demo="u_s2">เข้าเป็นสมาชิกทดลอง</button><button class="btn ghost" data-demo="u_s3">เข้าเป็นสมาชิกหมดอายุ</button></div>
    <p class="small">ระบบจริงจะส่งรหัสทางอีเมล หรือเข้าด้วย LINE ได้</p>
  </div>`}
</section>`;

V.room = () => {
  if (!Store.me()) return gate(roomBody(true), 'สมัครทดลองฟรีเพื่อใช้ห้องหมูหยอง');
  return roomBody(false);
};
function roomBody(preview) {
  const items = SIG ? SIG.items : [];
  const pop = ['PTT', 'CPALL', 'KBANK', 'AOT', 'TTB', 'NVDA', 'GLD', 'BTC-USD'].filter(s => items.some(i => i.symbol === s));
  const left = Store.lookupsLeft();
  return `
<section class="narrow wide">
  <h1>ห้องหมูหยอง</h1>
  <form id="f-room" class="search"><label class="sr" for="q">ชื่อหุ้น</label><input id="q" list="syms" placeholder="พิมพ์ชื่อหุ้น เช่น PTT, NVDA" value="${esc(roomSym)}" autocomplete="off"><datalist id="syms">${items.map(i => `<option value="${esc(i.symbol)}">`).join('')}</datalist><button class="btn">ถามหมูหยอง</button></form>
  <div class="chips">${pop.map(s => `<button class="chip" data-sym="${esc(s)}">${esc(s)}</button>`).join('')}</div>
  ${left !== Infinity && !preview ? `<p class="note">แบบฟรีเหลือ ${left} ครั้งวันนี้</p>` : ''}
  <div id="answer">${preview ? answer(items.find(i => i.symbol === 'PTT') || items[0], true) : (roomSym ? answer(items.find(i => i.symbol === roomSym), true) : '<p class="small">เลือกหุ้นด้านบนเพื่อดูคำตอบ</p>')}</div>
</section>`;
}
function answer(i) {
  if (!i) return '<p class="card">ยังไม่มีหุ้นตัวนี้ในรายการของหมูหยอง (ตอนนี้ ' + (SIG ? SIG.items.length : 0) + ' ตัว) ลองถามในบอท LINE ได้</p>';
  const m = i.moo || {};
  const showAlloc = fullWords();
  const rows = [
    ['แนวโน้ม', m.trend], ['ราคาปิด', n(i.close) + ' (' + (i.chg_pct > 0 ? '+' : '') + n(i.chg_pct) + '%) ' + (m.date || i.date)],
    ['แนวรับใกล้สุด', m.support], ['แนวต้านใกล้สุด', m.resistance],
    ['จุดตัดขาดทุน (1.5×ATR)', n(m.stop)], ['เป้าหมาย', n(m.target)], ['R:R', m.rr],
    ['RSI / ADX', n(i.rsi, 0) + ' / ' + n(i.adx, 0)], ['คะแนนกราฟ', (m.score7 ?? '-') + ' / 7'], ['สัญญาณล่าสุด', m.signal_txt]
  ].concat(showAlloc ? [['สัดส่วนเงิน', (m.alloc_pct || 0) + '% ของพอร์ต']] : []);
  return `<article class="card ans">
    <header><div><h2>${esc(i.symbol)}</h2><small>${esc(i.group)}</small></div>${pill(m.act)}</header>
    <p class="why">${esc(m.why)}</p>
    <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${esc(v ?? '-')}</dd></div>`).join('')}</dl>
    <div class="row"><a class="btn" href="${CHART}${encodeURIComponent(i.yahoo || i.symbol)}">เปิดกราฟหมูหยอง</a><a class="btn ghost" href="#calc" data-calc="${esc(i.symbol)}">คำนวณไม้ตัวนี้</a></div>
  </article>`;
}

V.scan = () => {
  if (!SIG) return '<p class="pad">ยังโหลดข้อมูลไม่ได้</p>';
  const body = `
<section class="wide-sec">
  <h1>คัดหุ้น</h1>
  <form id="f-scan" class="filters">
    <label>ตลาด<select id="s-g"><option value="">ทั้งหมด</option>${[...new Set(SIG.items.map(i => i.group))].map(g => `<option>${esc(g)}</option>`).join('')}</select></label>
    <label>คำสรุป<select id="s-a"><option value="">ทั้งหมด</option>${[...new Set(SIG.items.map(i => word(i.moo && i.moo.act)))].map(a => `<option>${esc(a)}</option>`).join('')}</select></label>
    <label>คะแนนกราฟขั้นต่ำ<select id="s-s">${[0, 3, 4, 5, 6].map(x => `<option value="${x}">${x}+</option>`).join('')}</select></label>
    <label class="chk"><input type="checkbox" id="s-e"> อยู่เหนือ EMA200</label>
    <label class="chk"><input type="checkbox" id="s-v"> วอลุ่มพุ่ง (≥1.5 เท่า)</label>
  </form>
  <div class="scroll"><table class="tbl"><thead><tr><th>หุ้น</th><th>คำสรุป</th><th>ราคา</th><th>%</th><th>RSI</th><th>คะแนน</th><th>stop</th></tr></thead><tbody id="s-body"></tbody></table></div>
  <p class="small">ข้อมูลกราฟรายวัน อัปเดต ${esc(SIG.generated_bkk)} น.</p>
</section>`;
  return Store.full() ? body : gate(body, Store.me() ? 'ตัวกรองหุ้นเต็มรูปแบบสำหรับสมาชิก' : 'สมัครทดลองฟรีเพื่อใช้ตัวกรอง');
};
function scanRows() {
  const g = $('#s-g').value, a = $('#s-a').value, s = +$('#s-s').value, e = $('#s-e').checked, v = $('#s-v').checked;
  const rank = { 'ซื้อ': 0, 'ทยอยซื้อ': 1, 'รอ': 2, 'ไม่ซื้อ': 3, 'ขาย': 4 };
  const list = SIG.items.filter(i => i.moo && (!g || i.group === g) && (!a || word(i.moo.act) === a) && (i.moo.score7 || 0) >= s && (!e || i.close > i.ema200) && (!v || i.vol_ratio >= 1.5))
    .sort((x, y) => rank[x.moo.act] - rank[y.moo.act] || y.moo.score7 - x.moo.score7);
  $('#s-body').innerHTML = list.map(i => `<tr><td><button class="link" data-sym="${esc(i.symbol)}">${esc(i.symbol)}</button></td><td>${pill(i.moo.act)}</td><td>${n(i.close)}</td><td class="${i.chg_pct >= 0 ? 'upt' : 'dnt'}">${n(i.chg_pct)}</td><td>${n(i.rsi, 0)}</td><td>${i.moo.score7}/7</td><td>${n(i.moo.stop)}</td></tr>`).join('') || '<tr><td colspan="7">ไม่มีหุ้นตรงเงื่อนไข</td></tr>';
}

V.report = () => {
  if (!MORNING) return '<p class="pad">ยังไม่มีรายงานวันนี้</p>';
  const lines = String(MORNING.text).split('\n');
  const html = t => `<pre class="report">${esc(t)}</pre>`;
  return `<section class="narrow wide"><h1>รายงานเช้า ${esc(MORNING.date)}</h1>
  ${Store.full() ? html(MORNING.text) : html(lines.slice(0, 8).join('\n')) + gate(html(lines.slice(8).join('\n')), 'อ่านต่อทั้งฉบับสำหรับสมาชิก')}
  <p class="small">ฉบับเดียวกับที่ส่งเข้า LINE ตอน 10:00 น.</p></section>`;
};

V.calc = () => `
<section class="narrow">
  <h1>คำนวณไม้</h1>
  <form id="f-calc" class="card">
    <label for="c-sym">ดึงค่าจากหุ้น (ไม่บังคับ)</label><input id="c-sym" list="syms2" placeholder="เช่น CPALL"><datalist id="syms2">${(SIG ? SIG.items : []).map(i => `<option value="${esc(i.symbol)}">`).join('')}</datalist>
    <label for="c-port">เงินทั้งพอร์ต (บาท)</label><input id="c-port" type="number" inputmode="decimal" value="100000" min="0">
    <label for="c-in">ราคาเข้า</label><input id="c-in" type="number" step="any" inputmode="decimal">
    <label for="c-st">จุดตัดขาดทุน</label><input id="c-st" type="number" step="any" inputmode="decimal">
    <label for="c-tg">เป้าหมาย</label><input id="c-tg" type="number" step="any" inputmode="decimal">
  </form>
  <div id="c-out" class="card out"></div>
  <p class="small">กฎล็อกไว้: เสี่ยงไม่เกิน 1% ของพอร์ตต่อไม้, ไม่เกิน 30% ต่อตัว, stop 1.5×ATR, R:R อย่างน้อย 1:2, ปัดหุ้นไทยเป็นหลัก 100</p>
</section>`;
function calcFill(sym) {
  const i = SIG && SIG.items.find(x => x.symbol === sym.toUpperCase()); if (!i) return;
  $('#c-sym').value = i.symbol; $('#c-in').value = i.close; $('#c-st').value = +(i.moo.stop || i.stop_ref).toFixed(2); $('#c-tg').value = +(i.moo.target || 0).toFixed(2); calcRun();
}
function calcRun() {
  const port = +$('#c-port').value, ent = +$('#c-in').value, st = +$('#c-st').value, tg = +$('#c-tg').value;
  const out = $('#c-out');
  if (!port || !ent || !st || st >= ent) { out.innerHTML = '<p>ใส่ราคาเข้าและจุดตัดขาดทุน (ต่ำกว่าราคาเข้า)</p>'; return; }
  const risk = port * 0.01, per = ent - st, th = /\.BK$/.test((SIG && (SIG.items.find(x => x.symbol === $('#c-sym').value.toUpperCase()) || {}).yahoo) || '');
  let qty = risk / per; const cap = port * 0.30 / ent; let capped = false;
  if (qty > cap) { qty = cap; capped = true; }
  qty = th ? Math.floor(qty / 100) * 100 : Math.floor(qty * 1000) / 1000;
  const cost = qty * ent, rr = tg > ent ? (tg - ent) / per : 0;
  out.innerHTML = `<div class="big-n"><b>${n(qty, th ? 0 : 3)}</b><span>หุ้น</span></div>
  <dl><div><dt>เงินที่ใช้</dt><dd>${n(cost, 0)} บาท (${n(cost / port * 100, 1)}% ของพอร์ต)</dd></div>
  <div><dt>ถ้าโดน stop เสีย</dt><dd>${n(qty * per, 0)} บาท</dd></div>
  <div><dt>R:R ถึงเป้า</dt><dd class="${rr >= 2 ? 'upt' : 'dnt'}">1 : ${n(rr, 1)} ${rr >= 2 ? 'ผ่านเกณฑ์' : 'ต่ำกว่า 1:2'}</dd></div></dl>
  ${capped ? '<p class="note">ติดเพดาน 30% ต่อตัว</p>' : ''}`;
}

V.learn = () => `
<section class="narrow wide"><h1>ห้องเรียนหมูหยอง</h1>
  <div class="feats">${[['trend', 'แนวโน้ม'], ['sr', 'แนวรับแนวต้าน'], ['fibo', 'Fibonacci'], ['rsi', 'RSI'], ['vol', 'วอลุ่ม'], ['candle', 'แท่งเทียน'], ['bs', 'สัญญาณ B/S'], ['risk', 'บริหารความเสี่ยง'], ['fund', 'พื้นฐาน'], ['mind', 'จิตวิทยา']]
    .map(([k, t]) => `<a class="feat" href="${LEARN}#${k}"><h3>${t}</h3><p>บทเรียน + คลิปสั้น</p></a>`).join('')}</div>
  <p class="small">ห้องเรียนเปิดฟรีทุกคน เป็นประตูหน้าให้คนรู้จักหมูหยอง</p></section>`;

V.account = () => {
  const u = Store.me(); if (!u) return V.login();
  const a = Store.access(u), mine = Store.db().payments.filter(p => p.user === u.id);
  return `<section class="narrow wide"><h1>บัญชีของฉัน</h1>
  <div class="card"><p><b>${esc(u.name)}</b> • ${esc(u.email)}</p><p>สถานะ: <b>${esc(badge(u))}</b></p>
  ${a === 'free' || a === 'expired' ? '<p class="note">แบบฟรี: ค้นหุ้นวันละ ' + Store.FREE_LOOKUPS + ' ครั้ง ดูห้องเรียนและคลิปได้</p>' : ''}</div>
  <h2>ต่ออายุ / อัปเกรด</h2>
  ${Store.mode === 'real' ? '<p class="note">ช่วงนี้หมูหยองเปิดให้ใช้ฟรี ยังไม่เก็บเงิน ถ้าสิทธิ์หมด ทักแอดมินใน LINE เพื่อต่ออายุได้</p>' : `<div class="plans">${['m1', 'm6', 'y1'].map(k => `<div class="plan"><h3>${Store.PLANS[k].name}</h3><p class="price">${n(Store.PLANS[k].price, 0)} <small>บาท</small></p><button class="btn" data-buy="${k}">จ่ายด้วย PromptPay</button></div>`).join('')}</div>
  <div id="pay"></div>`}
  <h2>ประวัติการจ่าย</h2>
  <div class="scroll"><table class="tbl"><thead><tr><th>วันที่</th><th>แพ็กเกจ</th><th>จำนวน</th><th>ช่องทาง</th></tr></thead><tbody>${mine.map(p => `<tr><td>${thDate(p.at)}</td><td>${Store.PLANS[p.plan].name}</td><td>${n(p.amount, 0)}</td><td>${esc(p.method)}</td></tr>`).join('') || '<tr><td colspan="4">ยังไม่มี</td></tr>'}</tbody></table></div>
  <h2>เชื่อม LINE</h2><p>เพิ่มเพื่อนบอทหมูหยองเพื่อรับรายงานเช้าและถามในแชท <a href="${LINE_ADD}">เพิ่มเพื่อน @154bxlwe</a></p>
  <div class="row"><button class="btn ghost" id="logout">ออกจากระบบ</button>${u.role !== 'owner' ? '<button class="btn danger" id="del">ลบบัญชี</button>' : ''}</div>
  <div id="delbox"></div></section>`;
};

V.admin = () => {
  if (!Store.isAdmin()) return '<p class="pad">หน้านี้สำหรับแอดมิน</p>';
  const s = Store.stats(), db = Store.db(), owner = Store.me().role === 'owner';
  const tiles = [['สมาชิกทั้งหมด', s.all], ['จ่ายแล้ว', s.paid], ['ทดลองอยู่', s.trial], ['ฟรี', s.free], ['หมดอายุ', s.expired], ['หมดใน 7 วัน', s.expSoon], ['รายได้ 30 วัน', n(s.revenue30, 0) + ' ฿']];
  return `<section class="wide-sec"><h1>หลังบ้านหมูหยอง</h1>
  <div class="tiles">${tiles.map(([k, v]) => `<div class="tile"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
  <h2>สมาชิก</h2>
  <input id="a-q" placeholder="ค้นชื่อหรืออีเมล" class="find">
  <div class="scroll"><table class="tbl stack" id="a-tbl"><thead><tr><th>ชื่อ</th><th>อีเมล</th><th>สถานะ</th><th>หมดอายุ</th><th>บทบาท</th><th>จัดการ</th></tr></thead><tbody>
  ${db.users.map(u => `<tr data-q="${esc((u.name + ' ' + u.email).toLowerCase())}"><td>${esc(u.name)}</td><td>${esc(u.email)}</td><td>${esc(Store.access(u))}</td><td>${thDate(u.expires || u.trialEnd)}</td><td>${esc(u.role)}</td><td class="acts">${u.role === 'owner' ? '' : `
    <button class="mini-btn" data-ext="${u.id}">+30 วัน</button>
    <button class="mini-btn" data-ban="${u.id}">${u.status === 'banned' ? 'ปลดระงับ' : 'ระงับ'}</button>
    ${owner ? `<button class="mini-btn" data-role="${u.id}">${u.role === 'admin' ? 'ถอดแอดมิน' : 'ตั้งเป็นแอดมิน'}</button>` : ''}`}</td></tr>`).join('')}
  </tbody></table></div>
  <h2>การจ่ายเงิน</h2>
  <div class="scroll"><table class="tbl"><thead><tr><th>วันที่</th><th>สมาชิก</th><th>แพ็กเกจ</th><th>บาท</th><th>สถานะ</th></tr></thead><tbody>
  ${db.payments.map(p => `<tr><td>${thDate(p.at)}</td><td>${esc((db.users.find(u => u.id === p.user) || {}).email || p.user)}</td><td>${Store.PLANS[p.plan].name}</td><td>${n(p.amount, 0)}</td><td>${esc(p.status)}${p.sample ? ' (ตัวอย่าง)' : ''}</td></tr>`).join('')}
  </tbody></table></div>
  <h2>ตั้งค่า</h2>
  <div class="card">
    <label class="chk"><input type="checkbox" id="a-safe" ${db.settings.safeWords ? 'checked' : ''} ${owner ? '' : 'disabled'}> สมาชิกเห็นคำแบบเครื่องมือ (น่าจับตา / รอ / เลี่ยง) และไม่เห็น % พอร์ต</label>
    <p class="small">แนะนำให้เปิดไว้จนกว่าจะได้คำตอบเรื่องใบอนุญาตจาก ก.ล.ต. ตรงกับที่บอท LINE ใช้กับเพื่อน</p>
    <label for="a-trial">วันทดลองฟรี</label><input id="a-trial" type="number" min="0" max="60" value="${db.settings.trialDays}" ${owner ? '' : 'disabled'}>
    <label for="a-cap">เพดานคำถาม AI ต่อวัน (ทั้งระบบ)</label><input id="a-cap" type="number" min="0" value="${db.settings.aiDailyCap}" ${owner ? '' : 'disabled'}>
  </div>
  <h2>บันทึกการทำงาน</h2>
  <ul class="log">${db.log.slice(0, 30).map(l => `<li><time>${new Date(l.at).toLocaleString('th-TH')}</time> ${esc(l.what)}</li>`).join('')}</ul>
  ${owner && Store.mode !== 'real' ? '<button class="btn ghost" id="a-reset">ล้างข้อมูลทดลองกลับเป็นตัวอย่าง</button>' : ''}
  </section>`;
};

/* ---------- router + events ---------- */
function render() {
  let v = location.hash.slice(1) || 'home';
  if (v === 'pricing') { v = 'home'; }
  if (!V[v]) v = 'home';
  chrome();
  $('#view').innerHTML = V[v]();
  document.querySelectorAll('.stack').forEach(t => { const h = [...t.rows[0].cells].map(c => c.textContent); [...t.tBodies[0].rows].forEach(r => [...r.cells].forEach((c, i) => { c.dataset.l = h[i] || ''; })); });
  if (v === 'scan' && Store.full() && SIG) scanRows();
  if (v === 'calc') { if (pendCalc && SIG) calcFill(pendCalc); else calcRun(); pendCalc = null; }
  if (v === 'room' && pendAsk && SIG && Store.me()) { const a = pendAsk; pendAsk = null; ask(a); }
  if (location.hash === '#pricing') { const p = document.getElementById('pricing'); if (p) p.scrollIntoView(); }
  else window.scrollTo(0, 0);
}
function ask(sym) {
  sym = String(sym || '').trim().toUpperCase(); if (!sym) return;
  if (Store.lookupsLeft() <= 0) { $('#answer').innerHTML = gate(answer(SIG.items[0]), 'ครบ ' + Store.FREE_LOOKUPS + ' ครั้งของวันนี้แล้ว อัปเกรดเพื่อถามไม่จำกัด'); return; }
  roomSym = sym; Store.useLookup();
  const i = SIG.items.find(x => x.symbol === sym || x.yahoo === sym);
  $('#answer').innerHTML = answer(i);
  const note = document.querySelector('#view .note'); if (note && Store.lookupsLeft() !== Infinity) note.textContent = 'แบบฟรีเหลือ ' + Store.lookupsLeft() + ' ครั้งวันนี้';
}

document.addEventListener('submit', async e => {
  e.preventDefault();
  const id = e.target.id;
  if (id === 'f-email') {
    const code = await Store.requestCode($('#email').value);
    if (code && code.error) { toast(code.error); return; }
    $('#f-code').hidden = false; $('#codehint').textContent = Store.mode === 'real' ? 'ส่งอีเมลแล้ว กดลิงก์ในอีเมลเพื่อเข้าได้เลย หรือถ้าอีเมลมีรหัส 6 หลัก ใส่ด้านล่าง (ดูในกล่องจดหมายขยะด้วย)' : 'โหมดทดลอง: ระบบจริงจะส่งรหัสไปที่อีเมล รหัสของคุณคือ ' + code; $('#code').focus();
  } else if (id === 'f-code') {
    const r = await Store.verifyCode($('#code').value, $('#nm').value.trim());
    if (!r.ok) { toast(r.msg); return; }
    toast('ยินดีต้อนรับ ' + r.user.name); location.hash = 'room';
  } else if (id === 'f-room') ask($('#q').value);
});
document.addEventListener('click', async e => {
  const t = e.target.closest('button, a'); if (!t) return;
  const d = t.dataset;
  if (d.demo) { Store.demoLogin(d.demo); location.hash = d.demo === 'owner' ? 'admin' : 'room'; render(); }
  else if (d.sym) { if (location.hash !== '#room') { pendAsk = d.sym; location.hash = 'room'; } else { $('#q').value = d.sym; ask(d.sym); } }
  else if (d.calc) { pendCalc = d.calc; }
  else if (d.buy) {
    const p = Store.PLANS[d.buy];
    $('#pay').innerHTML = `<div class="card qr"><p>สแกน PromptPay ${n(p.price, 0)} บาท</p><div class="qrbox" aria-label="ตัวอย่าง QR">QR ตัวอย่าง</div><p class="small">ระบบจริงสร้าง QR ผ่าน Omise แล้วเปิดสิทธิ์ทันทีเมื่อเงินเข้า</p><button class="btn" data-paid="${d.buy}">จำลองว่าจ่ายแล้ว</button></div>`;
  }
  else if (d.paid) { await Store.checkout(d.paid); toast('เปิดสิทธิ์แล้ว ขอบคุณที่สนับสนุนหมูหยอง'); render(); }
  else if (d.ext) { await Store.extend(d.ext, 30); render(); toast('ต่ออายุ 30 วันแล้ว'); }
  else if (d.ban) { const u = Store.db().users.find(x => x.id === d.ban); await Store.adminSet(d.ban, { status: u.status === 'banned' ? 'active' : 'banned' }, u.status === 'banned' ? 'ปลดระงับ' : 'ระงับ'); render(); }
  else if (d.role) { const u = Store.db().users.find(x => x.id === d.role); await Store.adminSet(d.role, { role: u.role === 'admin' ? 'member' : 'admin' }, u.role === 'admin' ? 'ถอดแอดมิน' : 'ตั้งเป็นแอดมิน'); render(); }
  else if (t.id === 'logout') { await Store.logout(); location.hash = 'home'; render(); }
  else if (t.id === 'del') { $('#delbox').innerHTML = '<div class="card"><p>ลบบัญชีและข้อมูลทั้งหมดถาวร แน่ใจไหม</p><button class="btn danger" id="del2">ยืนยันลบ</button></div>'; }
  else if (t.id === 'del2') { await Store.deleteMe(); toast('ลบบัญชีแล้ว'); location.hash = 'home'; render(); }
  else if (t.id === 'a-reset') { Store.reset(); Store.demoLogin('owner'); render(); toast('ล้างข้อมูลทดลองแล้ว'); }
});
document.addEventListener('input', e => {
  const id = e.target.id;
  if (/^s-/.test(id)) scanRows();
  else if (id === 'c-sym') calcFill(e.target.value);
  else if (/^c-/.test(id)) calcRun();
  else if (id === 'a-q') { const q = e.target.value.toLowerCase(); document.querySelectorAll('#a-tbl tbody tr').forEach(r => { r.hidden = !r.dataset.q.includes(q); }); }
});
document.addEventListener('change', async e => {
  const id = e.target.id;
  if (/^s-/.test(id)) scanRows();
  else if (id === 'a-safe') { await Store.setting('safeWords', e.target.checked); render(); }
  else if (id === 'a-trial') Store.setting('trialDays', +e.target.value);
  else if (id === 'a-cap') Store.setting('aiDailyCap', +e.target.value);
});
window.addEventListener('hashchange', render);

(async () => {
  if (Store.init) await Store.init();
  render();
  [SIG, MORNING] = await Promise.all([getJSON('signals.json'), getJSON('morning.json')]);
  if (MORNING) MORNING = { date: MORNING.date, text: MORNING.text };
  render();
  if ('serviceWorker' in navigator) { try { navigator.serviceWorker.register('sw.js').catch(() => {}); } catch (e) {} }
})();
}

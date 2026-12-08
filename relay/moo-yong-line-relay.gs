/**
 * 🐷 หมูหยอง LINE Relay (Google Apps Script)
 * รับแจ้งเตือนจาก TradingView (Webhook) แล้วส่งต่อเข้า LINE ผ่าน LINE Messaging API
 *
 * ตั้งค่าที่ "การตั้งค่าโปรเจกต์ > คุณสมบัติของสคริปต์ (Script properties)":
 *   LINE_TOKEN    = Channel access token (long-lived) ของบอทหมูหยอง
 *   LINE_TO       = User ID ของคุณ (ขึ้นต้นด้วย U...) หรือ Group ID (C...)
 *   SECRET_KEY    = รหัสลับที่คุณตั้งเอง ใช้ต่อท้าย URL ?key=... กันคนอื่นยิงมั่ว
 *   BATCH_MINUTES = (ไม่บังคับ) 0 = ส่งทันที (ค่าเริ่มต้น)
 *                   5 = รวบแจ้งเตือนทุก 5 นาทีเป็นข้อความเดียว ประหยัดโควตา LINE ฟรี 300 ข้อความ/เดือน
 *                   (ถ้าใช้ ต้องกดรันฟังก์ชัน setupBatchTrigger หนึ่งครั้ง)
 *   MAX_PUSHES_PER_FLUSH = (ไม่บังคับ) ส่งได้กี่ push ต่อรอบ ค่าเริ่มต้น 2 (1 push = 5 กล่อง = นับโควตา 1)
 *   CLIP_URL      = (ไม่บังคับ) ที่อยู่คลิปหมูหยองนิวส์ ค่าเริ่มต้น https://takiaktak.github.io/-/
 *   GEMINI_KEY    = (สำหรับตอบแชทเพื่อน) API key ฟรีจาก aistudio.google.com
 *   GEMINI_MODEL  = (ไม่บังคับ) รุ่นฉลาดสุดที่ใช้ก่อน ค่าเริ่มต้น gemini-3.1-pro-preview
 *   GEMINI_BUDGET_THB = (ไม่บังคับ) งบต่อเดือน (บาท) ค่าเริ่มต้น 300 หยุดตอบเมื่อถึง 90%
 *   CHAT_DAILY_LIMIT = (ไม่บังคับ) ตอบได้กี่ครั้ง/คน/วัน ค่าเริ่มต้น 20
 *   ALERT_SHEET_ID = ไม่ต้องใส่เอง ระบบสร้างชีต "หมูหยอง Alert Log" ให้อัตโนมัติตอนแจ้งเตือนแรก
 *
 * 🎬 หมูหยองนิวส์รายวัน: กดรันฟังก์ชัน setupDailyClipTrigger หนึ่งครั้ง
 *    ระบบจะส่ง "ข้อความสรุป + คลิปหมูหยองเกิร์ล" ใน push เดียว (นับโควตา 1) ทุกวันตามเวลาที่ตั้ง
 *
 * รูปแบบข้อความจาก Pine: ใช้ "\n" ขึ้นบรรทัดใหม่ได้เลย เช่น
 *   alert("🐷 หมูหยอง PTT (1D)\n📈 สัญญาณ: B ซื้อ\n🎯 เป้า 35.00\n🛑 Stop 32.00\n💡 คำแนะนำ: ...")
 */

var LINE_PUSH_URL = 'https://api.line.me/v2/bot/message/push';
var QUEUE_KEY = 'MOO_QUEUE';
var MAX_TEXT = 4900; // LINE รับได้ 5,000 ตัวอักษรต่อข้อความ

function prop_(name, def) {
  var v = PropertiesService.getScriptProperties().getProperty(name);
  return (v === null || v === '') ? def : v;
}

/** TradingView ยิง POST มาที่นี่ */
function doPost(e) {
  var body = (e && e.postData && e.postData.contents) || '';
  // 💬 แชทจากเพื่อนใน LINE (LINE webhook ส่ง JSON ที่มี events มา; ไม่ต้องมี key
  //    เพราะตอบได้เฉพาะ replyToken จริงจาก LINE และคนที่เป็นเพื่อนหมูหยองเท่านั้น)
  if (body.charAt(0) === '{' && body.indexOf('"events"') > -1 && body.indexOf('"destination"') > -1) {
    try { handleLineEvents_(JSON.parse(body)); } catch (err) { console.error('ตอบแชทไม่สำเร็จ: ' + err); }
    return ContentService.createTextOutput('ok');
  }
  var key = (e && e.parameter && e.parameter.key) || '';
  if (key !== prop_('SECRET_KEY', '__unset__')) {
    return ContentService.createTextOutput('forbidden');
  }
  var text = formatAlert_(body);
  if (!text) return ContentService.createTextOutput('empty');
  try { logAlert_(text); } catch (err) { console.error('บันทึกชีตไม่สำเร็จ: ' + err); }

  if (Number(prop_('BATCH_MINUTES', '0')) > 0) {
    enqueue_(text);   // โหมดรวบส่ง: รอตัวตั้งเวลาส่ง
  } else {
    sendTexts_([text]); // โหมดปกติ: ส่งทันที
  }
  return ContentService.createTextOutput('ok');
}

/** เปิด URL ในเบราว์เซอร์เพื่อเช็กว่าเว็บแอปทำงานอยู่ */
function doGet(e) {
  var q = (e && e.parameter) || {};
  if (q.ohlc) return ContentService.createTextOutput(JSON.stringify(ohlc_(q.ohlc, q.tf))).setMimeType(ContentService.MimeType.JSON);
  if (q.pet) {   // ตุ๊กตาหมูหยองบนเว็บ: ถามตอบ จำกัดทั้งระบบ PET_DAILY_LIMIT ครั้ง/วัน
    var out = { a: '' };
    var question = String(q.pet).slice(0, 300);
    var c = CacheService.getScriptCache(), pk = 'PET_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd');
    var n = Number(c.get(pk) || '0');
    if (n >= Number(prop_('PET_DAILY_LIMIT', '40'))) out.a = 'วันนี้ตุ๊กตาหมูหยองตอบครบโควตาแล้วค่ะ 🐷💤 พรุ่งนี้ถามใหม่ได้เลยนะคะ';
    else {
      c.put(pk, String(n + 1), 21600);
      var teach = /คืออะไร|คืออ|อธิบาย|หมายความ|แปลว่า|ต่างกัน|อ่านยังไง|ดูยังไง|ทำไม|ขอตัวอย่าง|สอน|งง|ไม่เข้าใจ|หมายถึง/.test(question);
      try { out.a = (teach ? askTeacher_(question, 'พี่') : askFast_(question, 'พี่')).replace(/https?:\/\/\S+/g, '').trim(); }
      catch (err) { console.error(err); out.a = 'ขอโทษค่ะ หมูหยองคิดไม่ออกชั่วคราว ลองถามใหม่นะคะ'; }
    }
    return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
  }
  return ContentService.createTextOutput('🐷 หมูหยอง LINE relay พร้อมทำงาน');
}

/** แปลงชื่อแบบ TradingView (SET:PTT, NASDAQ:NVDA) เป็นชื่อของ Yahoo Finance */
function yahooSym_(s) {
  s = String(s || '').toUpperCase().replace(/[^A-Z0-9:._^=!-]/g, '');
  var ex = s.indexOf(':') > -1 ? s.split(':')[0] : '', t = s.indexOf(':') > -1 ? s.split(':')[1] : s;
  if (ex === 'SET' || ex === 'MAI') return t === 'SET' ? '^SET.BK' : t === 'SET50' ? '^SET50.BK' : t + '.BK';
  if (ex === 'CRYPTO' || ex === 'BINANCE' || ex === 'BITSTAMP' || ex === 'COINBASE') return t.replace(/(USDT|USD)$/, '') + '-USD';
  if (/^(XAUUSD|GOLD)$/.test(t)) return 'GC=F';
  if (/^(XAGUSD|SILVER)$/.test(t)) return 'SI=F';
  if (t === 'DXY') return 'DX-Y.NYB';
  if (/^[A-Z]{6}$/.test(t) && (ex === 'FX' || ex === 'OANDA' || ex === 'FX_IDC')) return t + '=X';
  if (t === 'SPX') return '^GSPC';
  if (t === 'NDX') return '^NDX';
  return t;
}

/** ดึงแท่งเทียนรายวัน/รายสัปดาห์ให้หน้ากราฟหมูหยอง (เก็บแคช 10 นาที) */
var OHLC_TF = { // tf: [interval ของ Yahoo, ช่วงข้อมูล, รวมกี่แท่งเป็น 1 แท่ง, แคชกี่วินาที]
  '1': ['1m', '5d', 1, 60], '5': ['5m', '30d', 1, 120], '15': ['15m', '60d', 1, 180], '30': ['30m', '60d', 1, 300],
  '60': ['60m', '730d', 1, 300], '120': ['60m', '730d', 2, 300], '240': ['60m', '730d', 4, 300],
  'D': ['1d', '3y', 1, 600], 'W': ['1wk', '10y', 1, 1800], 'M': ['1mo', 'max', 1, 3600]
};
function ohlc_(sym, tf) {
  tf = OHLC_TF[tf] ? tf : 'D';
  var cfg = OHLC_TF[tf], ys = yahooSym_(sym), intra = /^\d+$/.test(tf);
  var key = 'OHLC2_' + ys + '_' + tf;
  var cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var url = 'https://query1.finance.yahoo.com/v8/finance/chart/' + encodeURIComponent(ys) + '?range=' + cfg[1] + '&interval=' + cfg[0];
  var r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
  if (r.getResponseCode() !== 200) {
    r = UrlFetchApp.fetch(url.replace('query1', 'query2'), { muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0' } });
    if (r.getResponseCode() !== 200) return { error: 'ไม่พบข้อมูล ' + ys + ' (' + r.getResponseCode() + ')' };
  }
  var res = JSON.parse(r.getContentText()).chart.result;
  if (!res || !res[0] || !res[0].timestamp) return { error: 'ไม่พบข้อมูล ' + ys };
  var ts = res[0].timestamp, qd = res[0].indicators.quote[0], tz = res[0].meta.exchangeTimezoneName || 'UTC';
  var off = res[0].meta.gmtoffset || 0, bars = [], seen = {};
  for (var i = 0; i < ts.length; i++) {
    if (qd.close[i] == null || qd.open[i] == null || qd.high[i] == null) continue;
    var b;
    if (intra) {
      var lt = ts[i] + off;                                   // เวลาท้องถิ่นของตลาด ให้แกนเวลาอ่านง่าย
      b = { t: lt, d: Utilities.formatDate(new Date(ts[i] * 1000), tz, 'yyyy-MM-dd HH:mm'), o: qd.open[i], h: qd.high[i], l: qd.low[i], c: qd.close[i], v: qd.volume[i] || 0 };
      var last = bars[bars.length - 1];
      if (cfg[2] > 1 && last && last.n < cfg[2] && last.d.slice(0, 10) === b.d.slice(0, 10)) {   // รวมแท่ง 1 ชม. เป็น 2/4 ชม.
        last.h = Math.max(last.h, b.h); last.l = Math.min(last.l, b.l); last.c = b.c; last.v += b.v; last.n++;
        continue;
      }
      b.n = 1;
    } else {
      var d = Utilities.formatDate(new Date(ts[i] * 1000), tz, tf === 'M' ? 'yyyy-MM-01' : 'yyyy-MM-dd');
      if (seen[d]) bars.pop();
      seen[d] = 1;
      b = { t: d, d: d, o: qd.open[i], h: qd.high[i], l: qd.low[i], c: qd.close[i], v: qd.volume[i] || 0 };
    }
    bars.push(b);
  }
  bars.forEach(function (x) { delete x.n; });
  if (bars.length > 1500) bars = bars.slice(-1500);
  var out = { sym: sym, ysym: ys, tf: tf, cur: res[0].meta.currency, bars: bars };
  try { cache.put(key, JSON.stringify(out), cfg[3]); } catch (err) {}
  return out;
}

function testOhlc() {
  ['D', '240', '15', 'M'].forEach(function (tf) { var x = ohlc_('SET:PTT', tf); console.log(tf + ': ' + (x.error || (x.bars.length + ' แท่ง ล่าสุด ' + JSON.stringify(x.bars[x.bars.length - 1])))); });
}

/**
 * แปลงข้อความจาก TradingView ให้อ่านง่ายบนมือถือ
 * - ข้อความยาว (คำแนะนำเต็ม) ให้ Pine ใช้ "\n" ขึ้นบรรทัดใหม่ ระบบจะคงบรรทัดไว้ตามนั้น
 * - ข้อความแบบเก่าบรรทัดเดียวที่คั่นด้วย " | " จะถูกแตกเป็นหลายบรรทัดให้อัตโนมัติ
 * - รับ JSON ได้ด้วย เช่น {"text":"..."}
 */
function formatAlert_(raw) {
  raw = String(raw || '').trim();
  if (!raw) return '';
  if (raw.charAt(0) === '{') {
    try {
      var o = JSON.parse(raw);
      raw = String(o.text || o.message || o.msg || raw);
    } catch (err) {}
  }
  var t = raw.replace(/\r\n/g, '\n').replace(/\\n/g, '\n'); // รองรับทั้งขึ้นบรรทัดจริง และตัวอักษร \n
  if (t.indexOf('\n') < 0) {
    t = t.replace(/\s\|\s/g, '\n').replace(/\s→\s/g, '\n→ ');
  }
  t = t.replace(/\n{3,}/g, '\n\n').trim();
  var now = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'dd/MM HH:mm');
  return t + '\n🕒 ' + now;
}

// คิวเก็บใน CacheService (รับได้ ~100KB และเก็บได้ 6 ชม.) เพราะข้อความคำแนะนำอาจยาวเกินที่ Script properties รับได้
function readQueue_() {
  return JSON.parse(CacheService.getScriptCache().get(QUEUE_KEY) || '[]');
}
function writeQueue_(q) {
  CacheService.getScriptCache().put(QUEUE_KEY, JSON.stringify(q), 21600);
}

function enqueue_(text) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var q = readQueue_();
    q.push(text);
    while (q.length > 1 && JSON.stringify(q).length > 90000) q.shift(); // กันคิวล้น ตัดอันเก่าทิ้ง
    writeQueue_(q);
  } finally {
    lock.releaseLock();
  }
}

/** ตัดข้อความยาวเป็นท่อน ๆ ไม่เกิน MAX_TEXT โดยตัดที่บรรทัด ไม่ตัดกลางประโยค */
function splitLong_(t) {
  if (t.length <= MAX_TEXT) return [t];
  var out = [], cur = '';
  t.split('\n').forEach(function (line) {
    while (line.length > MAX_TEXT) { // บรรทัดเดียวยาวผิดปกติ
      if (cur) { out.push(cur); cur = ''; }
      out.push(line.slice(0, MAX_TEXT));
      line = line.slice(MAX_TEXT);
    }
    var add = (cur ? '\n' : '') + line;
    if ((cur + add).length > MAX_TEXT) { out.push(cur); cur = line; } else { cur += add; }
  });
  if (cur) out.push(cur);
  return out.map(function (c, i) { return out.length > 1 ? c + '\n(' + (i + 1) + '/' + out.length + ')' : c; });
}

/**
 * ส่งทุกอย่างในคิวเข้า LINE
 * - 1 แจ้งเตือน = 1 กล่องข้อความ (อ่านง่าย) ถ้ามีหลายอันจะรวมกล่องให้ไม่เกิน 5 กล่องต่อ push
 * - 1 push นับโควตา 1 ข้อความ ไม่ว่ามีกี่กล่อง
 */
function flushQueue() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) return;
  var q;
  try {
    q = readQueue_();
    if (!q.length) return;
    writeQueue_([]);
  } finally {
    lock.releaseLock();
  }
  sendTexts_(q);
}

function sendTexts_(q) {
  // แตกข้อความยาว แล้วรวมกล่องเล็ก ๆ เข้าด้วยกันเมื่อมีเกิน 5 กล่อง
  var parts = [];
  q.forEach(function (t) { parts = parts.concat(splitLong_(t)); });
  var bubbles = parts;
  if (parts.length > 5) {
    bubbles = [];
    var cur = '';
    parts.forEach(function (t) {
      var add = (cur ? '\n━━━━━━━━━━\n' : '') + t;
      if ((cur + add).length > MAX_TEXT) { bubbles.push(cur); cur = t; } else { cur += add; }
    });
    if (cur) bubbles.push(cur);
  }

  var maxPushes = Number(prop_('MAX_PUSHES_PER_FLUSH', '2'));
  var groups = [];
  for (var i = 0; i < bubbles.length; i += 5) groups.push(bubbles.slice(i, i + 5));
  if (groups.length > maxPushes) {
    groups = groups.slice(0, maxPushes);
    var last = groups[groups.length - 1];
    last[last.length - 1] = (last[last.length - 1] + '\n\n…ยังมีแจ้งเตือนอีก ดูต่อใน TradingView').slice(0, 5000);
  }

  groups.forEach(function (g) {
    var res = pushLine_(g);
    if (res.code !== 200) {
      console.error('LINE push ล้มเหลว ' + res.code + ': ' + res.body);
      if (res.code === 429) console.error('โควตาข้อความ LINE เดือนนี้น่าจะหมดแล้ว (แพ็กเกจฟรี 300 ข้อความ/เดือน)');
    }
  });
}

function pushLine_(texts) {
  var token = prop_('LINE_TOKEN', '');
  var to = prop_('LINE_TO', '');
  if (!token || !to) throw new Error('ยังไม่ได้ใส่ LINE_TOKEN หรือ LINE_TO ใน Script properties');
  var resp = UrlFetchApp.fetch(LINE_PUSH_URL, {
    method: 'post',
    contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({
      to: to,
      messages: texts.map(function (t) { return { type: 'text', text: t }; })
    }),
    muteHttpExceptions: true
  });
  return { code: resp.getResponseCode(), body: resp.getContentText() };
}

/** กดรันฟังก์ชันนี้ในหน้า Apps Script เพื่อทดสอบส่งข้อความเข้า LINE */
function testSend() {
  var res = pushLine_(['🐷 หมูหยอง ทดสอบ: ต่อ LINE สำเร็จแล้วครับ ✅']);
  console.log(res.code + ' ' + res.body);
}

/** ทดสอบแบบจำลองว่า TradingView ยิงมา (ไม่ผ่าน URL) */
function testFakeAlert() {
  doPost({
    parameter: { key: prop_('SECRET_KEY', '') },
    postData: { contents: '🐷 หมูหยอง | PTT (1D) ราคา 33.25 → ขึ้นแตะ/ทะลุ แนวต้าน R1 33.25' }
  });
}

/** ทดสอบข้อความคำแนะนำยาวหลายบรรทัด */
function testLongAdvice() {
  doPost({
    parameter: { key: prop_('SECRET_KEY', '') },
    postData: { contents: '🐷 หมูหยอง แนะนำ PTT (1D)\n📈 สัญญาณ: B ซื้อ ราคา 33.25\n🎯 เป้า 35.00 | 🛑 Stop 32.25 | R:R 1.75\n📦 ซื้อได้ 1,000 หุ้น (เสี่ยง 1,000 บาท)\n\n💡 เหตุผล:\n• ยืนเหนือ EMA200 แนวโน้มหลักยังเป็นขาขึ้น\n• RSI 58 ยังไม่ overbought\n• Volume สูงกว่าค่าเฉลี่ย 1.4 เท่า\n\n⚠️ ถ้าปิดต่ำกว่า 32.25 ให้ตัดขาดทุนตามแผน' }
  });
}

/** ดูว่าเดือนนี้ใช้โควตาข้อความไปกี่ข้อความแล้ว */
function checkQuota() {
  var token = prop_('LINE_TOKEN', '');
  var h = { headers: { Authorization: 'Bearer ' + token }, muteHttpExceptions: true };
  var quota = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/quota', h).getContentText();
  var used = UrlFetchApp.fetch('https://api.line.me/v2/bot/message/quota/consumption', h).getContentText();
  console.log('โควตา: ' + quota + ' | ใช้ไปแล้ว: ' + used);
}

/** ใช้เมื่อ BATCH_MINUTES > 0: สร้างตัวตั้งเวลาให้ส่งคิวทุก N นาที (รันครั้งเดียวพอ) */
function setupBatchTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'flushQueue') ScriptApp.deleteTrigger(t);
  });
  var m = Number(prop_('BATCH_MINUTES', '5'));
  var allowed = [1, 5, 10, 15, 30];
  var pick = allowed.filter(function (x) { return x >= m; })[0] || 30;
  ScriptApp.newTrigger('flushQueue').timeBased().everyMinutes(pick).create();
  console.log('ตั้งให้ส่งรวบทุก ' + pick + ' นาทีแล้ว');
}


// ───────────── 🎬 หมูหยองนิวส์: บันทึกแจ้งเตือน + ส่งข้อความสรุปและคลิปรายวัน ─────────────

/** เก็บทุกแจ้งเตือนลงชีต เพื่อให้หมูหยองเกิร์ลสรุปเป็นคลิปตอนเย็น */
function alertSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty('ALERT_SHEET_ID');
  var ss;
  if (id) { ss = SpreadsheetApp.openById(id); }
  else {
    ss = SpreadsheetApp.create('หมูหยอง Alert Log');
    props.setProperty('ALERT_SHEET_ID', ss.getId());
    ss.getSheets()[0].setName('alerts').appendRow(['date', 'time', 'text']);
  }
  return ss.getSheetByName('alerts') || ss.getSheets()[0];
}
function logAlert_(text) {
  var now = new Date();
  alertSheet_().appendRow([
    Utilities.formatDate(now, 'Asia/Bangkok', 'yyyy-MM-dd'),
    Utilities.formatDate(now, 'Asia/Bangkok', 'HH:mm'),
    text
  ]);
}

/** ส่งข้อความสรุป (ข้อความแรก) + คลิป (ข้อความที่สอง) ใน push เดียว ถ้ามีคลิปของวันนี้และยังไม่เคยส่ง */
function sendDailyClip() {
  var base = prop_('CLIP_URL', 'https://takiaktak.github.io/-/');
  if (base.slice(-1) !== '/') base += '/';
  var today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty('CLIP_SENT_DATE') === today) return;
  var r = UrlFetchApp.fetch(base + 'latest.json?t=' + Date.now(), { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { console.error('อ่าน latest.json ไม่ได้ ' + r.getResponseCode()); return; }
  var ep = JSON.parse(r.getContentText());
  if (ep.date !== today) { console.log('คลิปวันนี้ยังไม่พร้อม (ล่าสุด ' + ep.date + ')'); return; }
  var texts = splitLong_(String(ep.text || '🎙️ หมูหยองนิวส์ประจำวัน')).slice(0, 4); // เหลือช่องให้คลิป 1 กล่อง
  var messages = texts.map(function (t) { return { type: 'text', text: t }; });
  messages.push({ type: 'video', originalContentUrl: base + ep.video, previewImageUrl: base + ep.preview });
  var res = pushMessages_(messages);
  if (res.code === 200) { props.setProperty('CLIP_SENT_DATE', today); console.log('ส่งหมูหยองนิวส์ ' + today + ' แล้ว'); try { broadcastDaily_(); } catch (e) { console.error(e); } }
  else console.error('ส่งคลิปไม่สำเร็จ ' + res.code + ': ' + res.body);
}

/** ส่งคลิปล่าสุดทันที (ไม่สนว่าวันไหน) ใช้ทดสอบ */
function testSendLatestClip() {
  PropertiesService.getScriptProperties().deleteProperty('CLIP_SENT_DATE');
  var base = prop_('CLIP_URL', 'https://takiaktak.github.io/-/');
  if (base.slice(-1) !== '/') base += '/';
  var ep = JSON.parse(UrlFetchApp.fetch(base + 'latest.json?t=' + Date.now()).getContentText());
  var messages = splitLong_(String(ep.text || '')).slice(0, 4).map(function (t) { return { type: 'text', text: t }; });
  messages.push({ type: 'video', originalContentUrl: base + ep.video, previewImageUrl: base + ep.preview });
  var res = pushMessages_(messages);
  console.log(res.code + ' ' + res.body);
}

/* ================= 📣 กระจายรายงานเช้า + คลิปไปทุกแชทที่หมูหยองอยู่ =================
 * จำ ID ของกลุ่ม/ห้อง/เพื่อนจาก webhook ไว้ในชีตแท็บ "ปลายทาง" (ฟรี ไม่กินโควตา)
 * ส่งจริงต่อเมื่อ Script property BROADCAST_ENABLED = 1 เท่านั้น (ปิดไว้ก่อน รอผู้ใช้ยืนยันเรื่องโควต้า 300 ข้อความ/เดือน)
 * BROADCAST_MODE = full (ข้อความสรุป + คลิป) | link (ข้อความสั้น + ลิงก์ ประหยัดโควตา)
 */
function destSheet_() {
  var ss = alertSheet_().getParent();
  var sh = ss.getSheetByName('ปลายทาง') || ss.insertSheet('ปลายทาง');
  if (sh.getLastRow() === 0) sh.appendRow(['id', 'ประเภท', 'เห็นครั้งแรก', 'สถานะ', 'ชื่อ']);
  return sh;
}
function destIdOf_(src) { return src ? (src.groupId || src.roomId || src.userId || '') : ''; }
function trackDest_(ev) {
  var src = ev.source, id = destIdOf_(src);
  if (!id) return;
  var cache = CacheService.getScriptCache(), ck = 'DEST_' + id;
  var gone = ev.type === 'leave' || ev.type === 'unfollow';
  if (!gone && cache.get(ck)) return;
  var sh = destSheet_(), rows = sh.getDataRange().getValues(), row = -1;
  for (var i = 1; i < rows.length; i++) if (rows[i][0] === id) { row = i + 1; break; }
  var type = src.groupId ? 'group' : src.roomId ? 'room' : 'user';
  if (gone) { if (row > 0) sh.getRange(row, 4).setValue('ออกแล้ว'); cache.remove(ck); return; }
  var nm = '';
  if (type === 'user') { try { var pr = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + id, { headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, muteHttpExceptions: true }); if (pr.getResponseCode() === 200) nm = JSON.parse(pr.getContentText()).displayName || ''; } catch (e) {} }
  if (row < 0) sh.appendRow([id, type, new Date(), 'ใช้งาน', nm]);
  else if (nm && !rows[row - 1][4]) sh.getRange(row, 5).setValue(nm);
  else if (rows[row - 1][3] !== 'ใช้งาน') sh.getRange(row, 4).setValue('ใช้งาน');
  cache.put(ck, '1', 21600);
}
function destList_() {
  var rows = destSheet_().getDataRange().getValues(), out = [];
  for (var i = 1; i < rows.length; i++) if (rows[i][3] === 'ใช้งาน' && rows[i][0]) out.push({ id: rows[i][0], type: rows[i][1] });
  return out;
}
/** ดูจำนวนปลายทางและประมาณโควตา/เดือน (กดรันเอง) */
function broadcastEstimate() {
  var d = destList_(), per = prop_('BROADCAST_MODE', 'full') === 'link' ? 1 : 2;
  console.log('ปลายทาง ' + d.length + ' แห่ง (กลุ่ม/ห้องนับตามจำนวนสมาชิกจริงของ LINE) | ข้อความต่อวัน/ปลายทาง ' + per + ' | ขั้นต่ำต่อเดือน ≈ ' + (d.length * per * 30) + ' จากโควตาฟรี 300');
}
function latestEp_() {
  var base = prop_('CLIP_URL', 'https://takiaktak.github.io/-/'); if (base.slice(-1) !== '/') base += '/';
  var ep = JSON.parse(UrlFetchApp.fetch(base + 'latest.json?t=' + Date.now()).getContentText());
  return { base: base, ep: ep };
}
function reportMessages_(mode) {
  var l = latestEp_(), ep = l.ep, base = l.base;
  if (mode === 'link') {
    var t = String(ep.text || '').split('\n').slice(0, 6).join('\n');
    return [{ type: 'text', text: t + '\n\n▶️ ดูคลิป/รายงานเต็ม: ' + base + 'index.html\n(เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน)' }];
  }
  var msgs = splitLong_(String(ep.text || '🎙️ หมูหยองนิวส์')).slice(0, 4).map(function (x) { return { type: 'text', text: x }; });
  msgs.push({ type: 'video', originalContentUrl: base + ep.video, previewImageUrl: base + ep.preview });
  return msgs;
}
function replyLatestReport_(token) {
  var msgs;
  try { msgs = reportMessages_('full').slice(0, 5); } catch (e) { msgs = [{ type: 'text', text: 'ตอนนี้ยังไม่มีรายงานล่าสุดค่ะ 🐷 ลองใหม่หลังรายงานเช้านะคะ' }]; }
  UrlFetchApp.fetch(LINE_REPLY_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, payload: JSON.stringify({ replyToken: token, messages: msgs }) });
}
/** ส่งรายงานให้ทุกปลายทาง (ยกเว้นเจ้าของที่ได้ส่งไปแล้ว) ถ้าเปิดใช้เท่านั้น */
function broadcastDaily_() {
  if (prop_('BROADCAST_ENABLED', '0') !== '1') return 0;
  var props = PropertiesService.getScriptProperties(), today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  if (props.getProperty('BROADCAST_SENT_DATE') === today) return 0;
  var msgs = reportMessages_(prop_('BROADCAST_MODE', 'full')), owner = prop_('LINE_TO', ''), n = 0;
  destList_().forEach(function (d) {
    if (d.id === owner) return;
    var r = UrlFetchApp.fetch(LINE_PUSH_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true,
      headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, payload: JSON.stringify({ to: d.id, messages: msgs }) });
    if (r.getResponseCode() === 200) n++; else console.error('broadcast ' + d.id + ' ' + r.getResponseCode() + ' ' + r.getContentText());
    Utilities.sleep(300);
  });
  props.setProperty('BROADCAST_SENT_DATE', today);
  console.log('กระจายรายงานแล้ว ' + n + ' แห่ง');
  return n;
}

/** เตือนครั้งเดียว: 8 ธ.ค. 2569 09:00 (ไทย) ให้ล็อกอิน TradingView ใน Chrome (ส่งหาเจ้าของ LINE_TO) กดรัน setupLoginReminder 1 ครั้ง */
function setupLoginReminder() {
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sendLoginReminder') ScriptApp.deleteTrigger(t); });
  ScriptApp.newTrigger('sendLoginReminder').timeBased().at(new Date('2026-12-08T09:00:00+07:00')).create();
  console.log('ตั้งเตือนล็อกอิน TradingView 09:00 พรุ่งนี้แล้ว');
}
function sendLoginReminder() {
  // ห้ามเดาตัวผู้รับ: หา "My Love" จากชื่อโปรไฟล์ที่บอทจำไว้ (ต้องตรงเพียงคนเดียว) หรือใช้ REMINDER_TO ที่ผู้ใช้ยืนยันแล้ว
  var to = prop_('REMINDER_TO', ''), rows = destSheet_().getDataRange().getValues(), hits = [];
  if (!to) for (var i = 1; i < rows.length; i++) if (rows[i][1] === 'user' && rows[i][3] === 'ใช้งาน' && /my\s*love/i.test(String(rows[i][4] || ''))) hits.push(rows[i][0]);
  if (!to && hits.length === 1) to = hits[0];
  var msg = '🐷 สวัสดีค่ะ หมูหยองผู้ช่วยของสามีนะคะ ขอรบกวนเช้านี้ช่วยล็อกอิน TradingView ใน Chrome ทิ้งหน้าไว้ เพื่อให้หมูหยองอ่านกราฟให้สามีได้ค่ะ (เข้า tradingview.com → ล็อกอิน) ขอบคุณค่ะ 🙏';
  var token = prop_('LINE_TOKEN', '');
  if (to) {
    var r = UrlFetchApp.fetch(LINE_PUSH_URL, { method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { Authorization: 'Bearer ' + token }, payload: JSON.stringify({ to: to, messages: [{ type: 'text', text: msg }] }) });
    console.log('ส่งเตือน My Love: ' + r.getResponseCode());
  } else {   // หาตัวผู้รับไม่เจอ: ส่งข้อความพร้อมลิงก์เพิ่มบอทให้เจ้าของส่งต่อเอง
    var r2 = pushMessages_([{ type: 'text', text: '🔔 หมูหยองหา "My Love" ในรายชื่อเพื่อนบอทไม่เจอค่ะ เลยส่งต่อให้พี่ช่วยส่งให้เธอเอง ข้อความด้านล่าง:\n\n' + msg + '\n\nถ้ายังไม่ได้เพิ่มบอท กดเพิ่มที่นี่: https://line.me/R/ti/p/@154bxlwe' }]);
    console.log('ไม่พบ My Love ส่งให้เจ้าของแทน: ' + r2.code);
  }
  ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'sendLoginReminder') ScriptApp.deleteTrigger(t); });
}

function pushMessages_(messages) {
  var token = prop_('LINE_TOKEN', ''), to = prop_('LINE_TO', '');
  if (!token || !to) throw new Error('ยังไม่ได้ใส่ LINE_TOKEN หรือ LINE_TO ใน Script properties');
  var resp = UrlFetchApp.fetch(LINE_PUSH_URL, {
    method: 'post', contentType: 'application/json',
    headers: { Authorization: 'Bearer ' + token },
    payload: JSON.stringify({ to: to, messages: messages }),
    muteHttpExceptions: true
  });
  return { code: resp.getResponseCode(), body: resp.getContentText() };
}

/** รันครั้งเดียว: เช็กคลิปทุก 15 นาทีช่วง 17:30–20:00 แล้วส่งครั้งเดียวต่อวัน */
function setupDailyClipTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dailyClipTick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('dailyClipTick').timeBased().everyMinutes(15).create();
  alertSheet_(); // สร้างชีตเก็บแจ้งเตือนไว้เลย
  console.log('ตั้งเวลาส่งหมูหยองนิวส์แล้ว ชีตแจ้งเตือน: ' + SpreadsheetApp.openById(prop_('ALERT_SHEET_ID','')).getUrl());
}
function dailyClipTick() {
  var hm = Number(Utilities.formatDate(new Date(), 'Asia/Bangkok', 'HHmm'));
  if (hm >= 1730 && hm <= 2000) sendDailyClip();
}


/* ================= 💬 หมูหยองตอบแชทเพื่อนใน LINE =================
 * ตอบด้วย reply (ไม่กินโควตา 300 push/เดือน)
 * ตอบเฉพาะแชท 1:1 จากคนที่แอดหมูหยองเป็นเพื่อนอยู่ (เช็กโปรไฟล์ก่อนทุกครั้ง)
 */
var LINE_REPLY_URL = 'https://api.line.me/v2/bot/message/reply';
var LEARN_URL = 'https://takiaktak.github.io/-/learn.html';
var HOW_TO = '🐷 หมูหยอง สนอง Need ที่ปรึกษาหุ้นประจำแชท\n' +
  '• ถาม: พิมพ์ชื่อหุ้น เช่น PTT, NVDA, BTC, ทอง\n' +
  '• ได้: ราคา เทรนด์ Stop เป้า + ลิงก์กราฟ (ทุก timeframe)\n' +
  '• ละเอียด+ข่าว: ต่อท้าย "ละเอียด"\n' +
  '• ส่งคลิปเสียงได้ (ไม่เกิน 1 นาที)\n' +
  '• เรียนรู้: พิมพ์ "ความรู้" 📚 ' + LEARN_URL + '\n' +
  '(เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน)';
var HOW_TO_GROUP = HOW_TO + '\n\n👥 ในกลุ่ม: ไม่ต้องแท็กก็ได้ หมูหยองจะตอบเองเมื่อถามเรื่องหุ้น/ลงทุน (เช่น "PTT น่าซื้อไหม") หรือเรียกชื่อ "หมูหยอง ..." คุยเล่นกันเองหมูหยองจะเงียบ\n' +
  '• ให้หมูหยองเงียบ (ตอบเฉพาะตอนแท็ก): พิมพ์ "หมูหยองเงียบ"\n• ให้กลับมาตอบเอง: พิมพ์ "หมูหยองตอบเอง"';
var LEARN_MSG = '📚 ห้องเรียนหมูหยอง 10 บท บทละ 1–2 นาที + คลิปสอน\n' + LEARN_URL;
var MOO_PERSONA =
  'คุณคือ "หมูหยอง สนอง Need" (เรียกตัวเองว่าหมูหยอง) ที่ปรึกษาหุ้นน่ารัก พูดไทยเป็นกันเอง ลงท้าย "ครับ" อบอุ่นขี้เล่นนิดๆ ' +
  'ตอบในแชท LINE: สั้น กระชับ อ่านง่ายบนมือถือ ไม่เกิน 900 ตัวอักษร ใช้บรรทัดสั้นและอีโมจิพอดีๆ ห้ามใช้ Markdown (ห้าม ** หรือ #) ' +
  'ถ้าถามหุ้น/กองทุน/คริปโต/ทอง: ค้นราคาและข่าวล่าสุดก่อน บอกวันที่ของราคาเสมอ แล้ววิเคราะห์ตามลำดับ: ' +
  'เทรนด์ (ราคาเทียบ EMA50/200), แนวรับ-แนวต้าน, RSI, ข่าวสำคัญ, พื้นฐานสั้นๆ ' +
  'กฎความเสี่ยงหมูหยอง: เสี่ยงไม่เกิน 1% ของพอร์ตต่อไม้, ลงเงินไม่เกิน 30% ต่อตัว, Stop = 1.5×ATR(14), R:R อย่างน้อย 1:2 ถ้าไม่ผ่านให้บอกว่า "ยังไม่เข้า" ' +
  'สรุปท้ายเป็น 1 บรรทัด: น่าซื้อ / รอ / ไม่น่าซื้อ พร้อมเหตุผลหลัก ' +
  'ถ้าข้อมูลไม่พอหรือไม่แน่ใจ ให้บอกตรงๆ ห้ามเดาตัวเลข ' +
  'ห้ามขอหรือรับรหัสผ่าน เลขบัญชี หรือข้อมูลส่วนตัว ห้ามรับปากผลตอบแทน ' +
  'ถ้าเป็นเรื่องอื่นที่ไม่เกี่ยวกับการลงทุน ตอบสั้นๆ อย่างเป็นมิตรได้ ' +
  'ปิดท้ายทุกครั้งด้วย "(เพื่อการศึกษา ไม่ใช่คำแนะนำการลงทุน)" ' +
  'และถ้าพูดถึงหุ้นตัวใดตัวหนึ่ง ให้ใส่ลิงก์เดียวเท่านั้น (ห้ามใส่ลิงก์อื่น) บรรทัดสุดท้ายเป็น ' +
  '"📊 ดูกราฟหมูหยอง + ปุ่มเปิด TradingView: https://takiaktak.github.io/-/chart.html?s=ตลาด:ชื่อย่อ" (แทน ตลาด:ชื่อย่อ เช่น SET:PTT, NASDAQ:NVDA, CRYPTO:BTC, TVC:GOLD)';

function handleLineEvents_(payload) {
  (payload.events || []).forEach(function (ev) {
    try { trackDest_(ev); } catch (e) { console.error('trackDest ' + e); }
    if (ev.type === 'follow' && ev.replyToken) {
      replyLine_(ev.replyToken, [HOW_TO]);
      return;
    }
    if (ev.type === 'join' && ev.replyToken) {
      replyLine_(ev.replyToken, [HOW_TO_GROUP]);
      return;
    }
    if (ev.type !== 'message' || !ev.replyToken || !ev.source) return;
    var st = ev.source.type, uid = ev.source.userId, prof = null;
    var inGroup = (st === 'group' || st === 'room');
    var m = ev.message || {};
    var tagged = inGroup && mentionsMe_(m);
    var follow = inGroup && !tagged && followActive_(ev.source, uid);   // คุยต่อเนื่อง 3 นาทีหลังหมูหยองตอบคนนี้
    var free = false;                                                    // กลุ่ม: ตอบเองโดยไม่ต้องแท็ก (เฉพาะเรื่องลงทุน/เรียกชื่อ)
    if (inGroup && m.type === 'text') {
      var gcmd = String(m.text || '').replace(/@\s*หมูหยอง\s*(สนอง\s*need)?/ig, '').replace(/\s+/g, '');
      if (/^หมูหยอง(เงียบ|หยุดตอบ|พักก่อน)$/.test(gcmd) || /^(เงียบ|หยุดตอบ)$/.test(gcmd) && tagged) {
        setGroupFree_(ev.source, false);
        replyLine_(ev.replyToken, ['รับทราบครับ 🤐 ต่อจากนี้หมูหยองจะตอบเฉพาะตอนแท็ก @หมูหยอง ครับ\nอยากให้ตอบเองอีก พิมพ์ "หมูหยองตอบเอง" ได้เลยครับ']);
        return;
      }
      if (/^หมูหยอง(ตอบเอง|ตอบอิสระ|กลับมา|ตื่น)$/.test(gcmd) || /^(ตอบเอง|ตอบอิสระ)$/.test(gcmd) && tagged) {
        setGroupFree_(ev.source, true);
        replyLine_(ev.replyToken, ['หมูหยองกลับมาแล้วครับ 🐷✨ ถามเรื่องหุ้น/ลงทุนได้เลยไม่ต้องแท็ก (คุยเล่นกันเองหมูหยองจะเงียบครับ)']);
        return;
      }
      free = !tagged && !follow && groupFreeOn_(ev.source) && looksLikeInvestQ_(m.text) && groupFreeQuotaOk_(ev.source);
    }
    if (st === 'user') {
      prof = lineProfile_(uid);                                        // แชท 1:1 → ต้องเป็นเพื่อนหมูหยอง
      if (!prof) return;
    } else if (inGroup) {
      if (!tagged && !follow && !free && m.type !== 'audio') return;   // กลุ่ม: ตอบเมื่อแท็ก / คุยต่อเนื่อง / ถามเรื่องลงทุน / พูดชื่อหมูหยองในคลิปเสียง
    } else return;
    var q = '', viaVoice = false;
    if (m.type === 'audio') {
      if (!audioQuotaOk_(uid)) return;
      if ((m.duration || 0) > 60000) {
        if (st === 'user') replyLine_(ev.replyToken, ['คลิปเสียงยาวเกิน 1 นาทีครับ 🐷 ส่งสั้นๆ ไม่เกิน 1 นาทีนะครับ']);
        return;
      }
      var tr = transcribe_(m.id);
      if (!tr) { if (st === 'user') replyLine_(ev.replyToken, ['หมูหยองฟังไม่ชัดครับ 🙏 ลองส่งใหม่ หรือพิมพ์มาก็ได้ครับ']); return; }
      if (inGroup && !tagged && !follow && !/หมู\s*หยอง/.test(tr)) return;   // กลุ่ม: ไม่พูดชื่อ = เงียบ
      viaVoice = true;
      q = tr.replace(/หมู\s*หยอง\s*(สนอง\s*need|สนองนีด)?/ig, '').trim() || tr;
    } else if (m.type === 'text') {
      q = stripMention_(m).replace(/^หมู\s*หยอง\s*(สนอง\s*need|สนองนีด)?[\s,:!～~]*(ครับ|คับ|ค่ะ|คะ|จ๋า|จ้า)?[\s,:!]*/i, '').slice(0, 1000);
    } else {
      if (st === 'user') replyLine_(ev.replyToken, ['หมูหยองอ่านได้ข้อความตัวอักษรกับข้อความเสียงนะครับ 🐷 พิมพ์หรือพูดชื่อหุ้นมาได้เลยครับ']);
      return;
    }
    if (inGroup) prof = groupMemberProfile_(ev.source, uid) || (uid ? { displayName: 'เพื่อนในกลุ่ม' } : null);
    if (!prof) return;
    if (!q) { replyLine_(ev.replyToken, ['เรียกหมูหยองมีอะไรครับ 🐷 แท็กแล้วพิมพ์ชื่อหุ้นต่อท้ายได้เลยครับ เช่น PTT']); return; }
    if (/^(help|ช่วยด้วย|วิธีใช้|ใช้ยังไง|ทำอะไรได้)/i.test(q)) { replyLine_(ev.replyToken, [inGroup ? HOW_TO_GROUP : HOW_TO]); return; }
    if (/^(รายงาน|ข่าววันนี้|สรุปวันนี้|หมูหยองนิวส์|ขอรายงาน)/.test(q)) {   // ดึงรายงาน+คลิปล่าสุดด้วย reply (ฟรี ไม่กินโควตา push)
      replyLatestReport_(ev.replyToken); return;
    }
    var TEACH = /คืออะไร|คืออะไร|คือไร|คืออ|อธิบาย|หมายความ|แปลว่า|ต่างกัน|อ่านยังไง|ดูยังไง|ใช้ยังไง.+|ทำไม|ครูหมูหยอง|ขอตัวอย่าง|สอน.{3,}|เปรียบเทียบ|งง|ไม่เข้าใจ|เริ่มยังไง|หมายถึง/;
    var teachMode = TEACH.test(q) && !/^(help|ใช้ยังไง)$/i.test(q) && q.length > 4;
    if (!teachMode && (/^(ความรู้|ห้องเรียน|เรียน|สอน|คู่มือ|มือใหม่|เริ่มต้น)/i.test(q) || /ห้องเรียนหมูหยอง|ขอความรู้|ความรู้พื้นฐาน/.test(q))) {
      replyLine_(ev.replyToken, [LEARN_MSG]);                         // ส่งลิงก์ห้องเรียน ไม่ต้องใช้ AI (ฟรี)
      return;
    }
    if (!chatQuotaOk_(uid)) {
      replyLine_(ev.replyToken, ['วันนี้หมูหยองตอบคุณ ' + prof.displayName + ' ครบโควตาแล้วครับ 🐷💤 พรุ่งนี้ทักมาใหม่ได้เลยครับ']);
      return;
    }
    var ans;
    var t0 = Date.now();
    try { ans = teachMode ? askTeacher_(q, prof.displayName) : /ละเอียด|เจาะลึก|ลึกๆ|ขอลึก|deep/i.test(q) ? askGemini_(q, prof.displayName) : askFast_(q, prof.displayName); console.log('ตอบใน ' + (Date.now() - t0) + ' ms'); }
    catch (err) { console.error(err); ans = 'ขอโทษครับ 🙏 ตอนนี้หมูหยองคิดไม่ออก ลองถามใหม่อีกสักครู่นะครับ'; }
    if (viaVoice) ans = '🎤 ได้ยินว่า "' + q + '"\n\n' + ans;
    replyLine_(ev.replyToken, splitLong_(ans).slice(0, 5));
    if (inGroup && !free) markFollow_(ev.source, uid);               // ตอบเองแบบไม่แท็ก ไม่เปิดช่วงคุยต่อ (กันตอบคุยเล่นแล้วเปลืองงบ)
    try { logChat_(prof.displayName + (viaVoice ? ' 🎤' : ''), q, ans); } catch (err2) { console.error(err2); }
  });
}

// 👥 กลุ่ม: โหมดตอบเองไม่ต้องแท็ก (ค่าเริ่มต้นเปิด) ปิดทั้งระบบได้ด้วย Script property GROUP_FREE_MODE = off
function groupFreeKey_(src) { return 'GFREE_' + (src.groupId || src.roomId || ''); }
function groupFreeOn_(src) {
  if (String(prop_('GROUP_FREE_MODE', 'on')).toLowerCase() === 'off') return false;
  return PropertiesService.getScriptProperties().getProperty(groupFreeKey_(src)) !== 'off';
}
function setGroupFree_(src, on) {
  var p = PropertiesService.getScriptProperties();
  if (on) p.deleteProperty(groupFreeKey_(src)); else p.setProperty(groupFreeKey_(src), 'off');
}
// เพดานจำนวนครั้งที่ตอบเองโดยไม่แท็ก ต่อกลุ่มต่อวัน (ค่าเริ่มต้น 30) กันงบ Gemini บาน
function groupFreeQuotaOk_(src) {
  var limit = Number(prop_('GROUP_FREE_DAILY_LIMIT', '30'));
  var key = 'GFQ_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd') + '_' + (src.groupId || src.roomId || '');
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || '0');
  if (n >= limit) return false;
  c.put(key, String(n + 1), 21600);
  return true;
}
// ตัวกรองฟรี (ไม่ใช้ AI): ข้อความนี้เป็นคำถามเรื่องหุ้น/ลงทุน หรือเรียกหมูหยองไหม คุยเล่นทั่วไป = false
var INVEST_WORDS = /หุ้น|กองทุน|คริปโต|บิทคอย|บิตคอย|ทองคำ|ราคาทอง|ทอง\s*(ขึ้น|ลง|วันนี้|เป็นไง|น่า)|ดัชนี|เซ็ท|set\s*50|set\s*index|ปันผล|ลงทุน|เทรด|เทรนด์|แนวรับ|แนวต้าน|ติดดอย|ดอย|ตัดขาดทุน|cut\s*loss|stop\s*loss|ทำกำไร|ไล่ราคา|ช้อน|ถัวเฉลี่ย|dca|rsi|ema|macd|fibo|ฟีโบ|แท่งเทียน|วอลุ่ม|volume|ค่าเงิน|ดอลลาร์|บาทแข็ง|บาทอ่อน|เฟด|fed|ดอกเบี้ย|ตลาดหุ้น|ราคาหุ้น|pe\b|p\/e|งบการเงิน|ไตรมาส|ipo/i;
var ASK_WORDS = /\?|ไหม|มั้ย|มั๊ย|มัย|ป่ะ|ปะ|เปล่า|ยังไง|อย่างไร|อะไร|เท่าไร|เท่าไหร่|กี่|ดีกว่า|ดีมั้ย|น่าซื้อ|น่าเข้า|น่าขาย|น่าสนใจ|ควร|ช่วยดู|ขอดู|วิเคราะห์|เป็นไง|ไปต่อ|จะขึ้น|จะลง|ขึ้นไหม|ลงไหม|ถึงไหน|เข้าได้|ขายได้|ซื้อได้|ถือต่อ/;
var NOT_TICKER = /^(OK|OKAY|LOL|555+|THX|TY|NO|YES|HI|HELLO|BYE|GM|GN|LINE|LIKE|WOW|OMG|BTW|ASAP|FYI|TV|PC|CEO|AI|DM|IG|FB|YT|GG|EZ|NP|OMW|IDK|IMO|PM|AM|KK|JA|NA|LA|AF|SO|IT|IS|THE|AND|OR|VS|BUY|SELL)$/i;
function looksLikeInvestQ_(text) {
  var t = String(text || '').trim();
  if (!t || t.length > 300) return false;
  if (/^หมู\s*หยอง/.test(t)) return true;                             // เรียกชื่อขึ้นต้น = ตั้งใจถามหมูหยอง
  if (/^[A-Za-z][A-Za-z0-9.\-]{1,9}$/.test(t) && !NOT_TICKER.test(t)) return true;   // พิมพ์ชื่อหุ้นเปล่าๆ เช่น PTT
  var hasTicker = (t.match(/\b[A-Z][A-Z0-9]{1,6}(\.BK)?\b/g) || []).some(function (x) { return !NOT_TICKER.test(x); });
  var ask = ASK_WORDS.test(t);
  if (hasTicker && (ask || t.length <= 25)) return true;               // เช่น "NVDA น่าซื้อมั้ย", "KBANK ไปต่อ"
  if (INVEST_WORDS.test(t) && ask) return true;                       // เช่น "ทองวันนี้ขึ้นไหม", "RSI คืออะไร"
  return false;
}
function testGroupFilter() {
  ['PTT', 'NVDA น่าซื้อมั้ย', 'หมูหยอง ทองเป็นไงบ้าง', 'RSI คืออะไร', 'หุ้นวันนี้แดงทั้งกระดานเลย',
   'ทองเป็นไง', 'ไปทองหล่อกันไหม', 'กินข้าวยัง', 'OK', 'เย็นนี้ไปไหนกัน?', '555 ขำมาก', 'KBANK ถือต่อดีไหม', 'ซื้อข้าวมาฝากหน่อย'].forEach(function (x) {
    console.log((looksLikeInvestQ_(x) ? '✅ ตอบ   ' : '🤐 เงียบ ') + x);
  });
}

// กลุ่ม: หมูหยองถูกแท็กไหม (LINE ส่ง mention.mentionees[].isSelf มาให้)
function mentionsMe_(msg) {
  if (!msg || msg.type !== 'text') return false;
  var ms = (msg.mention && msg.mention.mentionees) || [];
  for (var i = 0; i < ms.length; i++) if (ms[i].isSelf) return true;
  return /@\s*หมูหยอง/.test(String(msg.text || ''));
}

// ตัดข้อความแท็ก @หมูหยอง... ออก เหลือแต่คำถาม
function stripMention_(msg) {
  var t = String((msg && msg.text) || '');
  var ms = ((msg && msg.mention && msg.mention.mentionees) || []).filter(function (m) { return m.isSelf; })
    .sort(function (a, b) { return b.index - a.index; });
  ms.forEach(function (m) { t = t.slice(0, m.index) + t.slice(m.index + m.length); });
  return t.replace(/@\s*หมูหยอง\s*(สนอง\s*need)?/ig, '').trim();
}

function groupMemberProfile_(src, uid) {
  if (!uid) return null;
  var url = src.type === 'group'
    ? 'https://api.line.me/v2/bot/group/' + encodeURIComponent(src.groupId) + '/member/' + encodeURIComponent(uid)
    : 'https://api.line.me/v2/bot/room/' + encodeURIComponent(src.roomId) + '/member/' + encodeURIComponent(uid);
  var r = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, muteHttpExceptions: true });
  return r.getResponseCode() === 200 ? JSON.parse(r.getContentText()) : null;
}

function followKey_(src, uid) { return 'FOLLOW_' + (src.groupId || src.roomId || '') + '_' + uid; }
function followActive_(src, uid) { return !!(uid && CacheService.getScriptCache().get(followKey_(src, uid))); }
function markFollow_(src, uid) { if (uid) CacheService.getScriptCache().put(followKey_(src, uid), '1', 180); }

function audioQuotaOk_(uid) {
  var limit = Number(prop_('AUDIO_DAILY_LIMIT', '30'));
  var key = 'AUD_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd') + '_' + uid;
  var c = CacheService.getScriptCache(), n = Number(c.get(key) || '0');
  if (n >= limit) return false;
  c.put(key, String(n + 1), 21600);
  return true;
}

/** ถอดเสียงข้อความเสียงจาก LINE ด้วย Gemini (รุ่นเล็กถูกสุดก่อน) คืนข้อความ หรือ '' ถ้าถอดไม่ได้ */
function transcribe_(msgId) {
  var apiKey = prop_('GEMINI_KEY', '');
  if (!apiKey || spend_().thb >= Number(prop_('GEMINI_BUDGET_THB', '300')) * 0.9) return '';
  var r = UrlFetchApp.fetch('https://api-data.line.me/v2/bot/message/' + encodeURIComponent(msgId) + '/content', {
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) { console.error('โหลดเสียงไม่ได้ ' + r.getResponseCode()); return ''; }
  var b64 = Utilities.base64Encode(r.getBlob().getBytes());
  var models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'], mimes = ['audio/mp4', 'audio/aac'];
  for (var i = 0; i < models.length; i++) {
    for (var k = 0; k < mimes.length; k++) {
      var body = { contents: [{ role: 'user', parts: [
        { text: 'ถอดเสียงพูดในไฟล์นี้เป็นข้อความภาษาไทยตามที่ได้ยิน (ชื่อหุ้นให้เขียนเป็นตัวย่อภาษาอังกฤษ เช่น PTT NVDA) ตอบเฉพาะข้อความที่ถอดได้ ถ้าไม่มีเสียงพูดให้ตอบว่า (ว่าง)' },
        { inline_data: { mime_type: mimes[k], data: b64 } }] }], generationConfig: { maxOutputTokens: 600, temperature: 0 } };
      var g = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': apiKey }, payload: JSON.stringify(body) });
      if (g.getResponseCode() === 200) {
        var j = JSON.parse(g.getContentText());
        try { addSpend_(models[i], j.usageMetadata || {}, false); } catch (e) { console.error(e); }
        var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        var t = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').trim();
        return (!t || t === '(ว่าง)') ? '' : t;
      }
      console.error('ถอดเสียง ' + models[i] + ' ' + mimes[k] + ' ' + g.getResponseCode() + ' ' + g.getContentText().slice(0, 120));
    }
  }
  return '';
}

function lineProfile_(uid) {
  if (!uid) return null;
  var r = UrlFetchApp.fetch('https://api.line.me/v2/bot/profile/' + encodeURIComponent(uid), {
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') }, muteHttpExceptions: true
  });
  if (r.getResponseCode() !== 200) return null;
  return JSON.parse(r.getContentText());
}

function chatQuotaOk_(uid) {
  var limit = Number(prop_('CHAT_DAILY_LIMIT', '20'));
  var key = 'CHAT_' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMMdd') + '_' + uid;
  var c = CacheService.getScriptCache();
  var n = Number(c.get(key) || '0');
  if (n >= limit) return false;
  c.put(key, String(n + 1), 21600);
  return true;
}

// 💸 คุมงบ Gemini: ราคาโดยประมาณ (USD ต่อ 1 ล้าน token) ปรับได้ถ้า Google เปลี่ยนราคา
var GEMINI_PRICE = {
  'gemini-3.1-pro-preview': [2.0, 12.0],
  'gemini-3.8-flash': [1.5, 9.0],
  'gemini-3.6-flash': [1.5, 9.0],
  'gemini-3.5-flash': [1.5, 9.0],
  'gemini-3.5-flash-lite': [0.5, 3.0]
};
var THB_PER_USD = 37;            // เผื่อไว้สูงกว่าจริงนิดหน่อย
var SEARCH_FREE_PER_MONTH = 5000;
var SEARCH_USD_PER_QUERY = 0.014;

function monthKey_() { return Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyyMM'); }
function spend_() {
  var p = PropertiesService.getScriptProperties();
  var o = JSON.parse(p.getProperty('GEMINI_SPEND') || '{}');
  if (o.m !== monthKey_()) o = { m: monthKey_(), thb: 0, calls: 0, searches: 0 };
  return o;
}
function addSpend_(model, usage, searched) {
  var lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    var o = spend_();
    var pr = GEMINI_PRICE[model] || [2.0, 12.0];
    var inTok = usage.promptTokenCount || 0;
    var outTok = (usage.candidatesTokenCount || 0) + (usage.thoughtsTokenCount || 0);
    var usd = inTok / 1e6 * pr[0] + outTok / 1e6 * pr[1];
    if (searched) { o.searches++; if (o.searches > SEARCH_FREE_PER_MONTH) usd += SEARCH_USD_PER_QUERY; }
    o.thb = Math.round((o.thb + usd * THB_PER_USD) * 100) / 100;
    o.calls++;
    PropertiesService.getScriptProperties().setProperty('GEMINI_SPEND', JSON.stringify(o));
  } finally { lock.releaseLock(); }
}

/** ดูว่าเดือนนี้ใช้ Gemini ไปประมาณกี่บาท */
function checkGeminiSpend() {
  var o = spend_();
  console.log('เดือน ' + o.m + ': ประมาณ ' + o.thb + ' บาท จากงบ ' + prop_('GEMINI_BUDGET_THB', '300') + ' บาท (' + o.calls + ' คำตอบ, ค้นเว็บ ' + o.searches + ' ครั้ง)');
}

// ⚡ โหมดตอบเร็ว (ค่าเริ่มต้น): ราคา/อินดิเคเตอร์คำนวณเองจากข้อมูล Yahoo (ไม่ค้นเว็บ) + โมเดลเล็ก เป้า ~3 วินาที
// อยากได้ละเอียด+ข่าว ให้พิมพ์คำว่า "ละเอียด" หรือ "เจาะลึก" ต่อท้าย
function resolveSym_(q) {
  var toks = (q.match(/[A-Za-z][A-Za-z0-9.\-]{0,9}/g) || []).filter(function (t) { return !/^(the|is|buy|sell|ok|rsi|ema|macd|atr|fibo|stop|vs|and|or)$/i.test(t); });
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
  } catch (e) { console.error(e); }
  c.put('SYM_' + T, out, 21600);
  return out;
}

function ema_(a, n) { var k = 2 / (n + 1), e = a[0], o = [e]; for (var i = 1; i < a.length; i++) { e = a[i] * k + e * (1 - k); o.push(e); } return o; }
function factsFor_(ysym) {
  var o = ohlc_(ysym, 'D');
  if (!o || o.error || !o.bars || o.bars.length < 60) return '';
  var b = o.bars, n = b.length, cl = b.map(function (x) { return x.c; });
  var e50 = ema_(cl, 50)[n - 1], e200 = n >= 200 ? ema_(cl, 200)[n - 1] : NaN, last = cl[n - 1], prev = cl[n - 2];
  var g = 0, l = 0; for (var i = n - 14; i < n; i++) { var d = cl[i] - cl[i - 1]; if (d > 0) g += d; else l -= d; }
  var rsi = l === 0 ? 100 : 100 - 100 / (1 + g / l);
  var atr = 0; for (var j = n - 14; j < n; j++) atr += Math.max(b[j].h - b[j].l, Math.abs(b[j].h - cl[j - 1]), Math.abs(b[j].l - cl[j - 1])); atr /= 14;
  var hi = -1e18, lo = 1e18; for (var k = n - 20; k < n; k++) { hi = Math.max(hi, b[k].h); lo = Math.min(lo, b[k].l); }
  var f = function (x) { return x >= 100 ? x.toFixed(1) : x.toFixed(2); };
  return o.ysym + ' (' + (o.cur || '') + ') ราคาปิด ' + f(last) + ' วันที่ ' + b[n - 1].d + ' เปลี่ยน ' + ((last / prev - 1) * 100).toFixed(2) + '% | EMA50 ' + f(e50) + (isNaN(e200) ? '' : ' EMA200 ' + f(e200)) +
    ' | RSI14 ' + rsi.toFixed(0) + ' | ATR14 ' + f(atr) + ' | สูง20วัน ' + f(hi) + ' ต่ำ20วัน ' + f(lo) + ' | Stop 1.5ATR ใต้ราคา ' + f(last - 1.5 * atr) + ' (เป้า R:R 1:2 ที่ ' + f(last + 3 * atr) + ')';
}

// ครูหมูหยอง: อธิบายความรู้ลงทุน/กราฟ ภาษาง่าย ละเอียด มีตัวอย่าง (ไม่ค้นเว็บ ไม่ดึงราคา)
function askTeacher_(question, name) {
  var apiKey = prop_('GEMINI_KEY', '');
  if (!apiKey) return 'หมูหยองยังไม่ได้ต่อสมอง AI ครับ 🐷';
  if (spend_().thb >= Number(prop_('GEMINI_BUDGET_THB', '300')) * 0.9) return 'เดือนนี้หมูหยองใช้งบสมอง AI ครบแล้วครับ 🐷💤';
  var sys = 'คุณคือ "ครูหมูหยอง" ครูสอนการลงทุนใจดีสำหรับคนที่ไม่เคยรู้เรื่องหุ้นเลย พูดไทยง่ายๆ เหมือนเล่าให้เพื่อนฟัง ' +
    'อธิบายทีละขั้น: 1) ตอบสั้นๆ ว่าคืออะไรใน 1 ประโยค 2) เปรียบเทียบกับของใกล้ตัว 3) ตัวอย่างตัวเลขง่ายๆ 4) ข้อควรระวัง 5) ถามปิดท้ายว่าอยากให้อธิบายส่วนไหนเพิ่ม ' +
    'ห้ามใช้ศัพท์ยากโดยไม่แปล ห้ามให้ราคาหรือเดาข้อมูลหุ้นตัวจริง ถ้าเป็นเรื่องที่ตรงกับห้องเรียน แนะนำบทเรียนที่ ' + LEARN_URL + ' เป็นลิงก์เดียวเท่านั้น ' +
    'ไม่เกิน 900 ตัวอักษร ไม่ใช้ markdown ลงท้ายค่ะ/ครับตามความเหมาะสมแบบสุภาพอบอุ่น ปิดท้ายสั้นๆว่าเพื่อการเรียนรู้ ไม่ใช่คำแนะนำลงทุน';
  var models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  for (var i = 0; i < models.length; i++) {
    var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] },
        contents: [{ role: 'user', parts: [{ text: 'คุณ' + name + ' ถามว่า: ' + question }] }], generationConfig: { maxOutputTokens: 1500, temperature: 0.4 } }) });
    if (r.getResponseCode() === 200) {
      var j = JSON.parse(r.getContentText());
      try { addSpend_(models[i], j.usageMetadata || {}, false); } catch (e) { console.error(e); }
      var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      var t = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').replace(/\*\*/g, '').trim();
      if (t) return t;
    }
  }
  return 'ขอโทษค่ะ ครูหมูหยองคิดไม่ออกชั่วคราว ลองถามใหม่อีกครั้งนะคะ 🐷';
}

function askFast_(question, name) {
  var apiKey = prop_('GEMINI_KEY', '');
  if (!apiKey) return 'หมูหยองยังไม่ได้ต่อสมอง AI ครับ 🐷';
  if (spend_().thb >= Number(prop_('GEMINI_BUDGET_THB', '300')) * 0.9) return 'เดือนนี้หมูหยองใช้งบสมอง AI ครบแล้วครับ 🐷💤 เดือนหน้าทักมาใหม่ได้เลยครับ';
  var facts = '';
  try { var ys = resolveSym_(question); if (ys) facts = factsFor_(ys); } catch (e) { console.error(e); }
  var sys = MOO_PERSONA + ' โหมดตอบเร็ว: ไม่ต้องค้นเว็บ ตอบสั้นไม่เกิน 500 ตัวอักษร ' +
    (facts ? 'ข้อมูลจริงล่าสุดจากระบบ (ใช้ตัวเลขนี้เท่านั้น ห้ามเดาตัวเลขอื่น): ' + facts + ' ตอบ: เทรนด์ (เทียบ EMA), RSI, จุดตัดขาดทุน/เป้า, สรุป 1 บรรทัด น่าซื้อ/รอ/ไม่น่าซื้อ และบอกวันที่ของราคา ถ้าอยากรู้ข่าวหรือพื้นฐานให้บอกว่าพิมพ์ "ละเอียด" ต่อท้ายชื่อหุ้น. ลิงก์กราฟใช้สัญลักษณ์ ' + (facts.split(' ')[0]) + ' แปลงเป็นรูปแบบ ตลาด:ชื่อย่อ'
          : 'ไม่มีข้อมูลราคาของคำถามนี้ ห้ามเดาตัวเลขราคา ถ้าถามเรื่องหุ้นให้ขอชื่อย่อหุ้นที่ชัดเจน หรือแนะนำให้พิมพ์ "ละเอียด" ต่อท้าย');
  var models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
  for (var i = 0; i < models.length; i++) {
    var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent', {
      method: 'post', contentType: 'application/json', muteHttpExceptions: true, headers: { 'x-goog-api-key': apiKey },
      payload: JSON.stringify({ systemInstruction: { parts: [{ text: sys + ' วันเวลาตอนนี้ (ไทย): ' + Utilities.formatDate(new Date(), 'Asia/Bangkok', 'd MMM yyyy HH:mm') }] },
        contents: [{ role: 'user', parts: [{ text: 'คุณ' + name + ' ถามว่า: ' + question }] }], generationConfig: { maxOutputTokens: 1200, temperature: 0.3 } }) });
    if (r.getResponseCode() === 200) {
      var j = JSON.parse(r.getContentText());
      try { addSpend_(models[i], j.usageMetadata || {}, false); } catch (e) { console.error(e); }
      var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
      var t = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').replace(/\*\*/g, '').trim();
      if (t) return t;
    } else console.error('fast ' + models[i] + ' ' + r.getResponseCode());
  }
  return askGemini_(question, name);   // สำรอง: โหมดเต็ม
}

function testFast() {
  ['NVDA น่าซื้อมั้ย', 'PTT เป็นยังไง', 'ทองคำน่าสนใจไหม'].forEach(function (q) {
    var t0 = Date.now(), a = askFast_(q, 'ทดสอบ');
    console.log(q + ' → ' + (Date.now() - t0) + ' ms\n' + a.slice(0, 300));
  });
}

function askGemini_(question, name) {
  var apiKey = prop_('GEMINI_KEY', '');
  if (!apiKey) return 'หมูหยองยังไม่ได้ต่อสมอง AI ครับ 🐷 (เจ้าของบอทยังไม่ได้ใส่ GEMINI_KEY)';
  var budget = Number(prop_('GEMINI_BUDGET_THB', '300'));
  var spent = spend_().thb;
  // เหลือเผื่อ 10% กันค่าประมาณคลาดเคลื่อน
  if (spent >= budget * 0.9) return 'เดือนนี้หมูหยองใช้งบสมอง AI ครบแล้วครับ 🐷💤 เดือนหน้าทักมาใหม่ได้เลยครับ';
  var today = Utilities.formatDate(new Date(), 'Asia/Bangkok', 'd MMM yyyy HH:mm');
  // ใช้รุ่นฉลาดสุด (Pro) จนใช้งบถึงครึ่งหนึ่ง แล้วค่อยเปลี่ยนเป็นรุ่น Flash ที่ถูกกว่า
  var smart = prop_('GEMINI_MODEL', 'gemini-3.1-pro-preview');
  var models = spent < budget * 0.5
      ? [smart, 'gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite']
      : ['gemini-3.8-flash', 'gemini-3.5-flash', 'gemini-3.5-flash-lite'];
  var errs = [];
  // รอบแรกค้นเว็บ (ราคาล่าสุด) ถ้าค้นไม่ได้ รอบสองตอบโดยไม่ค้นเว็บ
  for (var pass = 0; pass < 2; pass++) {
    for (var i = 0; i < models.length; i++) {
      var body = {
        systemInstruction: { parts: [{ text: MOO_PERSONA + ' วันเวลาตอนนี้ (ไทย): ' + today +
          (pass === 1 ? ' ตอนนี้ค้นเว็บไม่ได้ ให้บอกผู้ถามว่าเป็นข้อมูลจากความรู้เดิม อาจไม่ใช่ราคาล่าสุด และแนะนำให้เช็กราคาในกราฟ' : '') }] },
        contents: [{ role: 'user', parts: [{ text: 'คุณ' + name + ' ถามว่า: ' + question }] }],
        generationConfig: { maxOutputTokens: 4000, temperature: 0.4 }
      };
      if (pass === 0) body.tools = [{ google_search: {} }];
      var r = UrlFetchApp.fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent', {
        method: 'post', contentType: 'application/json', muteHttpExceptions: true,
        headers: { 'x-goog-api-key': apiKey }, payload: JSON.stringify(body)
      });
      if (r.getResponseCode() === 200) {
        var j = JSON.parse(r.getContentText());
        try { addSpend_(models[i], j.usageMetadata || {}, pass === 0); } catch (e) { console.error(e); }
        var parts = (((j.candidates || [])[0] || {}).content || {}).parts || [];
        var t = parts.filter(function (p) { return !p.thought; }).map(function (p) { return p.text || ''; }).join('').replace(/\*\*/g, '').trim();
        if (t) { console.log('ตอบด้วย ' + models[i] + (pass === 0 ? ' + ค้นเว็บ' : '')); return t; }
        errs.push(models[i] + ' empty');
      } else {
        errs.push('p' + pass + ' ' + models[i] + ' ' + r.getResponseCode() + ' ' + r.getContentText().slice(0, 160));
      }
    }
  }
  throw new Error('Gemini: ' + errs.join(' | '));
}

function replyLine_(token, texts) {
  var r = UrlFetchApp.fetch(LINE_REPLY_URL, {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + prop_('LINE_TOKEN', '') },
    payload: JSON.stringify({ replyToken: token, messages: texts.map(function (t) { return { type: 'text', text: t }; }) })
  });
  if (r.getResponseCode() !== 200) console.error('reply ' + r.getResponseCode() + ' ' + r.getContentText());
}

function logChat_(name, q, a) {
  var ss = alertSheet_().getParent();
  var sh = ss.getSheetByName('แชทเพื่อน') || ss.insertSheet('แชทเพื่อน');
  if (sh.getLastRow() === 0) sh.appendRow(['เวลา', 'ชื่อ', 'คำถาม', 'หมูหยองตอบ']);
  sh.appendRow([new Date(), name, q, a]);
}

/** กดรันเพื่อลองถาม Gemini (ดูผลใน "บันทึกการดำเนินการ") */
function testGemini() {
  console.log(askGemini_('NVDA น่าซื้อมั้ย', 'ทดสอบ'));
}

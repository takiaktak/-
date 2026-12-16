/* หมูหยอง app: data layer.
   Demo mode keeps members in this browser (localStorage).
   Every function here maps 1:1 to a table in supabase/schema.sql,
   so the real backend can replace this file without touching app.js. */
var Store = (function () {
  var KEY = 'mooapp.v1';
  var DAY = 86400000;
  var PLANS = {
    free:  { name: 'ฟรี', price: 0, days: 0 },
    m1:    { name: 'รายเดือน', price: 249, days: 30 },
    m6:    { name: '6 เดือน', price: 1290, days: 182 },
    y1:    { name: 'รายปี', price: 2390, days: 365 }
  };
  var FREE_LOOKUPS = 3;

  function now() { return Date.now(); }
  function uid() { return 'u' + Math.random().toString(36).slice(2, 10); }

  function seed() {
    var t = now();
    return {
      users: [
        { id: 'owner', name: 'พี่หมูหยอง (เจ้าของ)', email: 'owner@mooyong.app', role: 'owner', plan: 'y1', trialEnd: 0, expires: t + 365 * DAY, created: t - 30 * DAY, status: 'active', lookups: {} },
        { id: 'u_s1', name: 'สมาชิกตัวอย่าง ก', email: 'member.a@example.com', role: 'member', plan: 'm1', trialEnd: 0, expires: t + 12 * DAY, created: t - 18 * DAY, status: 'active', lookups: {} },
        { id: 'u_s2', name: 'สมาชิกตัวอย่าง ข', email: 'member.b@example.com', role: 'member', plan: 'free', trialEnd: t + 9 * DAY, expires: 0, created: t - 5 * DAY, status: 'active', lookups: {} },
        { id: 'u_s3', name: 'สมาชิกตัวอย่าง ค', email: 'member.c@example.com', role: 'member', plan: 'm1', trialEnd: 0, expires: t - 2 * DAY, created: t - 60 * DAY, status: 'active', lookups: {} }
      ],
      payments: [
        { id: 'p1', user: 'u_s1', plan: 'm1', amount: 249, method: 'PromptPay', at: t - 18 * DAY, status: 'paid', sample: true },
        { id: 'p2', user: 'u_s3', plan: 'm1', amount: 249, method: 'PromptPay', at: t - 32 * DAY, status: 'paid', sample: true }
      ],
      log: [{ at: t, who: 'system', what: 'สร้างข้อมูลตัวอย่าง (โหมดทดลอง)' }],
      settings: { safeWords: true, trialDays: 14, aiDailyCap: 150 },
      session: null
    };
  }

  var db;
  function load() {
    try { db = JSON.parse(localStorage.getItem(KEY)); } catch (e) { db = null; }
    if (!db || !db.users) db = seed();
  }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(db)); } catch (e) {} }
  function log(what) { db.log.unshift({ at: now(), who: db.session || 'guest', what: what }); db.log = db.log.slice(0, 200); save(); }

  function me() { return db.users.find(function (u) { return u.id === db.session; }) || null; }

  /* access level: guest | free | trial | paid | expired, plus admin flag */
  function access(u) {
    u = u || me();
    if (!u) return 'guest';
    if (u.status === 'banned') return 'banned';
    var t = now();
    if (u.plan !== 'free' && u.expires > t) return 'paid';
    if (u.trialEnd > t) return 'trial';
    if (u.plan !== 'free' && u.expires && u.expires <= t) return 'expired';
    return 'free';
  }
  function isAdmin(u) { u = u || me(); return !!u && (u.role === 'owner' || u.role === 'admin'); }
  function full(u) { var a = access(u); return a === 'paid' || a === 'trial' || isAdmin(u); }

  function todayKey() { var d = new Date(); return d.getFullYear() + '-' + (d.getMonth() + 1) + '-' + d.getDate(); }
  function lookupsLeft() {
    var u = me(); if (!u) return 0; if (full(u)) return Infinity;
    return Math.max(0, FREE_LOOKUPS - (u.lookups[todayKey()] || 0));
  }
  function useLookup() { var u = me(); if (!u || full(u)) return; var k = todayKey(), n = (u.lookups[k] || 0) + 1; u.lookups = {}; u.lookups[k] = n; save(); }

  /* sign-in: email + one-time code. Demo code is shown on screen. */
  var pending = null;
  function requestCode(email) { pending = { email: email.trim().toLowerCase(), code: String(100000 + Math.floor(Math.random() * 900000)) }; return pending.code; }
  function verifyCode(code, name) {
    if (!pending || code.trim() !== pending.code) return { ok: false, msg: 'รหัสไม่ถูกต้อง' };
    var u = db.users.find(function (x) { return x.email === pending.email; });
    if (!u) {
      u = { id: uid(), name: name || pending.email.split('@')[0], email: pending.email, role: 'member', plan: 'free', trialEnd: now() + db.settings.trialDays * DAY, expires: 0, created: now(), status: 'active', lookups: {} };
      db.users.push(u); db.session = u.id; log('สมัครใหม่ + เริ่มทดลองฟรี ' + db.settings.trialDays + ' วัน: ' + u.email);
    } else { db.session = u.id; log('เข้าสู่ระบบ: ' + u.email); }
    pending = null; save(); return { ok: true, user: u };
  }
  function demoLogin(id) { db.session = id; save(); log('เข้าแบบทดลองเป็น ' + id); }
  function logout() { log('ออกจากระบบ'); db.session = null; save(); }
  function deleteMe() { var u = me(); if (!u || u.role === 'owner') return false; db.users = db.users.filter(function (x) { return x.id !== u.id; }); log('ลบบัญชีตัวเอง: ' + u.email); db.session = null; save(); return true; }

  /* payments: demo marks paid instantly; real one waits for the PromptPay webhook */
  function checkout(plan) {
    var u = me(); if (!u) return null; var p = PLANS[plan];
    var start = Math.max(now(), u.expires || 0);
    var pay = { id: 'p' + now(), user: u.id, plan: plan, amount: p.price, method: 'PromptPay (ทดลอง)', at: now(), status: 'paid' };
    db.payments.unshift(pay); u.plan = plan; u.expires = start + p.days * DAY; u.trialEnd = 0;
    log('ชำระเงิน (ทดลอง) ' + p.name + ' ' + p.price + ' บาท: ' + u.email); save(); return pay;
  }

  /* admin */
  function adminSet(id, patch, why) {
    var u = db.users.find(function (x) { return x.id === id; }); if (!u || !isAdmin()) return;
    if (u.role === 'owner' && me().role !== 'owner') return;
    Object.keys(patch).forEach(function (k) { u[k] = patch[k]; }); log(why + ': ' + u.email); save();
  }
  function extend(id, days) { var u = db.users.find(function (x) { return x.id === id; }); if (!u) return; if (u.plan === 'free') u.plan = 'm1'; adminSet(id, { expires: Math.max(now(), u.expires || 0) + days * DAY }, 'ต่ออายุ ' + days + ' วัน'); }
  function setting(k, v) { if (!isAdmin()) return; db.settings[k] = v; log('ตั้งค่า ' + k + ' = ' + v); save(); }
  function stats() {
    var t = now(), month = t - 30 * DAY;
    var c = { all: 0, paid: 0, trial: 0, free: 0, expired: 0 };
    db.users.forEach(function (u) { if (u.role === 'owner') return; c.all++; var a = access(u); if (c[a] != null) c[a]++; });
    c.revenue30 = db.payments.filter(function (p) { return p.at > month && p.status === 'paid'; }).reduce(function (s, p) { return s + p.amount; }, 0);
    c.expSoon = db.users.filter(function (u) { return u.expires > t && u.expires < t + 7 * DAY; }).length;
    return c;
  }
  function reset() { db = seed(); save(); }

  load();
  return {
    mode: 'demo', PLANS: PLANS, FREE_LOOKUPS: FREE_LOOKUPS, DAY: DAY,
    db: function () { return db; }, me: me, access: access, isAdmin: isAdmin, full: full,
    lookupsLeft: lookupsLeft, useLookup: useLookup,
    requestCode: requestCode, verifyCode: verifyCode, demoLogin: demoLogin, logout: logout, deleteMe: deleteMe,
    checkout: checkout, adminSet: adminSet, extend: extend, setting: setting, stats: stats, reset: reset
  };
})();

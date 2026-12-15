// หมูหยอง ตุ๊กตา 3 มิติ เดินเล่นบนหน้าจอ Mac
// - หน้าต่างโปร่งใส ลอยเหนือทุกหน้าต่าง คลิกทะลุส่วนที่ไม่ใช่ตัวหมูได้
// - เดินไปมาเองตามขอบล่างจอ (หรือตามที่ลากไปวาง) คลิกตัวหมูเพื่อเปิดแชทถามตอบ
// - ถามตอบผ่าน Google Apps Script เดิม (?pet=) ไม่มีรหัสลับในแอป
const { app, BrowserWindow, Menu, Tray, nativeImage, screen, ipcMain, globalShortcut, net, shell } = require('electron');
const path = require('path');
const { synth } = require('./edgetts');
const fs = require('fs');

const RELAY = 'https://script.google.com/macros/s/AKfycbyeff2aeJZhPVIvIovslPuxMgJ7ZoBdam5fRitiPlQkgyomRfoChLxZXZQed28rZ9_A/exec';
const PET = { w: 208, h: 218 };   // ใหญ่ขึ้น 30% จาก 160×168 (ตามที่ขอ)
const RANGE = 45;                  // เดินห่างจากจุดตั้งต้นได้ข้างละ 45 จุด (รวมไป-กลับไม่เกิน ~1 นิ้ว)
const CHAT = { w: 380, h: 600 };
const STYLES = { boyphoto: '📸 พ่อหนุ่มรูปจริง', boyface: '🙂 พ่อหนุ่มหัวโตหน้าจริง', boy: '👦 พ่อหนุ่มการ์ตูน', pink: '🐷 หมูชมพู', floss: '🍖 หมูหยองฟู', news: '📺 หมูผู้ประกาศข่าว', wizard: '🧙 หมูพ่อมด', robot: '🤖 หมูหุ่นยนต์' };

let win, tray;
let mode = 'pet';            // pet | chat
let pos = null;              // {x,y} มุมซ้ายบนของหน้าต่างโหมดหมู
let homeX = null;            // จุดตั้งต้นที่เดินไปมารอบๆ
let userHidden = false;       // ซ่อนเองจากเมนูเท่านั้น ไม่งั้นจะดึงกลับมาบนจอเสมอ
let vx = 0, cur = 0, idleUntil = 0, walkUntil = 0, dragging = false;

// ---------- ตั้งค่าที่จำไว้ ----------
const cfgFile = () => path.join(app.getPath('userData'), 'settings.json');
let cfg = { walk: true, style: 'boyphoto', sound: true, v: 4 };
function loadCfg() { try { const o = JSON.parse(fs.readFileSync(cfgFile(), 'utf8')); if (!o.v || o.v < 4 || !STYLES[o.style]) { o.style = 'boyphoto'; o.v = 4; } if (!o.v) delete o.pos; cfg = { ...cfg, ...o }; } catch (e) {} }
function saveCfg() { try { fs.writeFileSync(cfgFile(), JSON.stringify(cfg)); } catch (e) {} }

// กันค่าตำแหน่งเสีย (NaN) ที่ทำให้เด้งป๊อปอัป "A JavaScript error occurred": ถ้าเสียให้กลับมุมขวาล่าง
function fixPos() {
  if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y)) { const a = screen.getPrimaryDisplay().workArea; pos = { x: a.x + a.width - PET.w - 40, y: a.y + a.height - PET.h }; homeX = pos.x; }
  if (homeX !== null && !Number.isFinite(homeX)) homeX = pos.x;
  if (!Number.isFinite(cur)) cur = 0; if (!Number.isFinite(vx)) vx = 0;
}
// ข้อผิดพลาดใดๆ ในโปรแกรมหลัก: จดไว้เงียบๆ ไม่เด้งหน้าต่างให้ต้องกด OK
process.on('uncaughtException', e => { try { console.log('[moo] error:', e && e.stack || e); } catch (_) {} });
process.on('unhandledRejection', e => { try { console.log('[moo] rejection:', e && e.stack || e); } catch (_) {} });
function area() { return screen.getDisplayNearestPoint(pos ? { x: pos.x + PET.w / 2, y: pos.y + PET.h / 2 } : screen.getCursorScreenPoint()).workArea; }
function clampPos() {
  fixPos(); const a = area();
  pos.x = Math.round(Math.min(Math.max(pos.x, a.x - 30), a.x + a.width - PET.w + 30));
  pos.y = Math.round(Math.min(Math.max(pos.y, a.y), a.y + a.height - PET.h));
}
function send(ch, v) { if (win && !win.isDestroyed()) win.webContents.send(ch, v); }

// ลอยอยู่บนสุดเสมอ: เหนือทุกแอป ทุก Desktop/Space และเหนือแอปที่เปิดเต็มจอ
function pinOnTop() {
  if (!win || win.isDestroyed()) return;
  win.setAlwaysOnTop(true, 'screen-saver', 1);
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true });
  win.setFullScreenable(false);
}
function keepVisible() { try { keepVisibleInner(); } catch (e) { console.log('[moo] keepVisible:', e.message); fixPos(); } }
function keepVisibleInner() {
  if (!win || win.isDestroyed() || userHidden) return;
  if (!win.isVisible() || win.isMinimized()) { if (win.isMinimized()) win.restore(); win.showInactive(); }
  if (!win.isAlwaysOnTop()) pinOnTop();
  win.moveTop();
  if (mode === 'pet' && !dragging) { const b = win.getBounds(), before = { ...pos }; clampPos(); if (pos.x !== before.x || pos.y !== before.y || b.x !== Math.round(pos.x) || b.y !== Math.round(pos.y)) win.setPosition(Math.round(pos.x), Math.round(pos.y)); }
}
function create() {
  if (!pos) { const a = screen.getPrimaryDisplay().workArea; pos = { x: a.x + a.width - PET.w - 40, y: a.y + a.height - PET.h }; }
  if (cfg.pos) { pos = { ...cfg.pos }; clampPos(); }
  win = new BrowserWindow({
    width: PET.w, height: PET.h, x: pos.x, y: pos.y,
    frame: false, transparent: true, hasShadow: false, resizable: false, alwaysOnTop: true,
    skipTaskbar: true, fullscreenable: false, show: false, backgroundColor: '#00000000', title: 'หมูหยอง',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false, contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false }
  });
  pinOnTop();
  win.setIgnoreMouseEvents(true, { forward: true });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', e => e.preventDefault());   // ห้ามหน้าแอปเปลี่ยนไปเว็บอื่น
  win.loadFile(path.join(__dirname, 'app', 'index.html'));
  win.once('ready-to-show', () => { win.showInactive(); send('init', { style: cfg.style, sound: cfg.sound, styles: STYLES }); });
  win.on('closed', () => { win = null; });
}

// ---------- เดินเล่น ----------
function tick() { try { tickInner(); } catch (e) { console.log('[moo] tick:', e.message); fixPos(); } }
function tickInner() {
  if (!win || mode !== 'pet' || dragging || !win.isVisible()) return;
  fixPos();
  const now = Date.now();
  if (!cfg.walk) { if (vx) { vx = 0; send('walk', 0); } return; }
  if (vx === 0 && now > idleUntil) {            // เริ่มเดิน
    if (homeX === null) homeX = pos.x;
    vx = (pos.x > homeX + RANGE / 2 ? -1 : pos.x < homeX - RANGE / 2 ? 1 : (Math.random() < .5 ? -1 : 1)) * (1.0 + Math.random() * .3);
    walkUntil = now + 1500 + Math.random() * 2500; send('walk', vx);
  } else if (vx !== 0 && now > walkUntil) {     // หยุดพัก
    vx = 0; idleUntil = now + 4000 + Math.random() * 9000; send('walk', 0);
  }
  cur += (vx - cur) * .12;                   // ค่อยๆ เร่ง / ค่อยๆ ชะลอ
  if (Math.abs(cur) > .02) {
    const a = area(); pos.x += cur;
    if (pos.x < a.x - 30 || pos.x > a.x + a.width - PET.w + 30 || pos.x < homeX - RANGE || pos.x > homeX + RANGE) { pos.x = Math.min(Math.max(pos.x, homeX - RANGE), homeX + RANGE); vx = 0; cur = 0; idleUntil = Date.now() + 1200 + Math.random() * 2500; send('walk', 0); clampPos(); }
    win.setPosition(Math.round(pos.x), Math.round(pos.y));
  }
}

function setMode(m) {
  if (!win) return;
  mode = m;
  const a = area();
  if (m === 'chat') {
    vx = 0; cur = 0; send('walk', 0);
    // ให้ตัวหมูอยู่ตำแหน่งเดิม หน้าต่างแชทขยายขึ้นด้านบน
    let x = Math.round(pos.x + PET.w / 2 - CHAT.w / 2), y = Math.round(pos.y + PET.h - CHAT.h);
    x = Math.min(Math.max(x, a.x), a.x + a.width - CHAT.w); y = Math.min(Math.max(y, a.y), a.y + a.height - CHAT.h);
    win.setIgnoreMouseEvents(false);
    win.setBounds({ x, y, width: CHAT.w, height: CHAT.h });
    pinOnTop();
    app.focus({ steal: true }); win.focus();
  } else {
    idleUntil = Date.now() + 3000;
    win.setBounds({ x: Math.round(pos.x), y: Math.round(pos.y), width: PET.w, height: PET.h });
    win.setIgnoreMouseEvents(true, { forward: true });
    pinOnTop();
  }
  send('mode', m);
  buildTray();
}
function openChat() { userHidden = false; if (!win) create(); win.show(); if (mode !== 'chat') setMode('chat'); else win.focus(); }

// ---------- คุยกับหน้าเว็บในแอป ----------
ipcMain.on('hover', (_e, over) => { if (win && mode === 'pet' && !dragging) win.setIgnoreMouseEvents(!over, { forward: true }); });
ipcMain.on('drag-start', () => { dragging = true; vx = 0; cur = 0; send('walk', 0); });
ipcMain.on('drag-move', (_e, d) => { if (!win || mode !== 'pet' || !d || !isFinite(d.dx) || !isFinite(d.dy)) return; pos.x += d.dx; pos.y += d.dy; win.setPosition(Math.round(pos.x), Math.round(pos.y)); });
ipcMain.on('drag-end', () => { dragging = false; clampPos(); homeX = pos.x; if (win) try { win.setPosition(Math.round(pos.x), Math.round(pos.y)); } catch (e) {} cfg.pos = { ...pos }; saveCfg(); idleUntil = Date.now() + 5000; });
ipcMain.on('open-chat', openChat);
ipcMain.on('close-chat', () => setMode('pet'));
ipcMain.on('set-style', (_e, k) => { if (STYLES[k]) { cfg.style = k; saveCfg(); buildTray(); } });
ipcMain.on('set-sound', (_e, s) => { cfg.sound = !!s; saveCfg(); });
// เสียงพ่อหนุ่ม: เสียงผู้ชายนิวัฒน์ ความเร็ว -10% ระดับเสียง -4Hz เหมือนคลิปห้องเรียนหมูหยอง
ipcMain.handle('tts', async (_e, text) => {
  const t = String(text || '').replace(/\p{Extended_Pictographic}|\uFE0F/gu, '').replace(/[*_#`>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 1500);
  if (!t) return null;
  for (let i = 0; i < 2; i++) { try { return await synth(t, { voice: 'th-TH-NiwatNeural', rate: '-10%', pitch: '-4Hz' }); } catch (e) { console.log('tts', e.message); } }
  return null;
});
ipcMain.handle('ask', async (_e, text) => {
  try {
    const ac = new AbortController(), to = setTimeout(() => ac.abort(), 25000);   // รอไม่เกิน 25 วินาที
    const r = await net.fetch(RELAY + '?pet=' + encodeURIComponent(String(text).slice(0, 500)), { signal: ac.signal });
    clearTimeout(to);
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j.a === 'string' ? j.a.slice(0, 4000) : '';
  } catch (e) { return null; }
});

// ---------- ไอคอนบนแถบเมนูด้านบนจอ ----------
function trayIcon() {
  if (process.platform !== 'darwin') { const w = nativeImage.createFromPath(path.join(__dirname, 'app', 'trayWin.png')); if (!w.isEmpty()) return w; }
  const img = nativeImage.createFromPath(path.join(__dirname, 'app', 'trayTemplate.png'));
  if (!img.isEmpty()) { img.setTemplateImage(true); return img; }
  return nativeImage.createEmpty();
}
function hidePet() { if (!win) return; userHidden = true; if (mode === 'chat') setMode('pet'); win.hide(); buildTray(); }
function showPet() { userHidden = false; if (!win) create(); else { win.showInactive(); pinOnTop(); } buildTray(); }
function homeCorner() { const a = screen.getPrimaryDisplay().workArea; pos = { x: a.x + a.width - PET.w - 40, y: a.y + a.height - PET.h }; cfg.pos = { ...pos }; homeX = pos.x; saveCfg(); setMode('pet'); showPet(); }
// เมนู "การตั้งค่า"
function settingsMenu() {
  const login = app.getLoginItemSettings().openAtLogin;
  return [
    { label: 'ให้เดินเล่นไปมา', type: 'checkbox', checked: cfg.walk, click: i => { cfg.walk = i.checked; saveCfg(); } },
    { label: 'เสียงพูดตอบ', type: 'checkbox', checked: cfg.sound !== false, click: i => { cfg.sound = i.checked; saveCfg(); send('sound', cfg.sound); } },
    { label: 'เลือกตุ๊กตา / ชุด', submenu: Object.entries(STYLES).map(([k, n]) => ({ label: n, type: 'radio', checked: cfg.style === k, click: () => { cfg.style = k; saveCfg(); send('style', k); } })) },
    { label: 'เรียกกลับมาที่มุมขวาล่างของจอ', click: homeCorner },
    { type: 'separator' },
    { label: 'เปิดเองทุกครั้งที่เปิดเครื่อง', type: 'checkbox', checked: login, click: i => { app.setLoginItemSettings({ openAtLogin: i.checked }); } }
  ];
}
// เมนูคลิกขวา / แตะสองนิ้ว ที่ตัวตุ๊กตา
function petMenu() {
  return Menu.buildFromTemplate([
    { label: '💬 คุยกับพ่อหนุ่ม', click: openChat },
    { type: 'separator' },
    { label: '🙈 ซ่อน (เรียกกลับด้วย ⌘⇧Y หรือไอคอนบนแถบเมนู)', click: hidePet },
    { label: '⚙️ การตั้งค่า', submenu: settingsMenu() },
    { type: 'separator' },
    { label: '❌ ปิดโปรแกรม', click: () => app.quit() }
  ]);
}
ipcMain.on('pet-menu', () => { if (win) petMenu().popup({ window: win }); });
function buildTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'คุยกับหมูหยอง  (⌘⇧Y)', click: openChat },
    { label: win && win.isVisible() ? 'ซ่อนหมูหยอง' : 'แสดงหมูหยอง', click: () => { if (win && win.isVisible()) hidePet(); else showPet(); } },
    { label: 'การตั้งค่า', submenu: settingsMenu() },
    { type: 'separator' },
    { label: 'ออกจากหมูหยอง', click: () => app.quit() }
  ]));
}

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', openChat);
app.whenReady().then(() => {
  loadCfg();
  if (!cfg.loginSet) { try { app.setLoginItemSettings({ openAtLogin: true }); } catch (e) {} cfg.loginSet = true; saveCfg(); }   // เปิดเครื่องใหม่ก็กลับมาเอง (ปิดได้ในเมนู)
  if (process.platform === 'darwin' && app.dock) app.dock.hide();
  create();
  try { const ti = trayIcon(); tray = new Tray(ti); if (ti.isEmpty()) tray.setTitle('🐷'); tray.setToolTip('หมูหยอง'); buildTray();
    if (process.platform === 'win32') tray.on('click', () => { if (userHidden) showPet(); else if (mode === 'chat') setMode('pet'); else setMode('chat'); }); } catch (e) {}
  try { globalShortcut.register('CommandOrControl+Shift+Y', () => { if (userHidden) { showPet(); return; } if (mode === 'chat' && win && win.isFocused()) setMode('pet'); else openChat(); }); } catch (e) {}
  // เดิน/ลาก = อัปเดตทุก 33ms, ยืนนิ่ง = เช็กแค่ทุก 250ms (ประหยัดแบต)
  let tickN = 0; setInterval(() => { tickN++; if (vx || Math.abs(cur) > .02 || dragging || tickN % 8 === 0) tick(); }, 33);
  setInterval(keepVisible, 3000);
  app.on('browser-window-blur', () => setTimeout(keepVisible, 200));
  screen.on('display-metrics-changed', () => setTimeout(keepVisible, 300));
  screen.on('display-removed', () => { pos = null; const a = screen.getPrimaryDisplay().workArea; pos = { x: a.x + a.width - PET.w - 40, y: a.y + a.height - PET.h }; homeX = pos.x; if (mode === 'chat') setMode('pet'); else keepVisible(); });
});
app.on('will-quit', () => globalShortcut.unregisterAll());
app.on('window-all-closed', () => { if (!quitting) create(); });
let quitting = false; app.on('before-quit', () => { quitting = true; });

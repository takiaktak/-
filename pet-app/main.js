const { app, BrowserWindow, Menu, Tray, nativeImage, screen } = require('electron');
const URL = 'https://takiaktak.github.io/-/pet.html?desktop=1';
let win, tray;
function create() {
  const { workArea } = screen.getPrimaryDisplay();
  win = new BrowserWindow({
    width: 340, height: 470, x: workArea.x + workArea.width - 360, y: workArea.y + workArea.height - 490,
    frame: false, transparent: true, hasShadow: false, resizable: true, alwaysOnTop: true,
    backgroundColor: '#00000000', title: 'หมูหยอง',
    webPreferences: { backgroundThrottling: false }
  });
  win.setAlwaysOnTop(true, 'floating');
  win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  win.webContents.session.setPermissionRequestHandler((wc, perm, cb) => cb(['media', 'microphone', 'audioCapture'].includes(perm)));
  win.loadURL(URL);
  win.on('closed', () => { win = null; });
}
app.whenReady().then(() => {
  create();
  const icon = nativeImage.createFromDataURL('data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32"><circle cx="16" cy="17" r="12" fill="#ffa6c1"/><circle cx="16" cy="20" r="5" fill="#ff7fa3"/></svg>').toString('base64')).resize({ width: 18, height: 18 });
  try {
    tray = new Tray(icon); tray.setToolTip('หมูหยอง');
    tray.setContextMenu(Menu.buildFromTemplate([
      { label: 'แสดง/ซ่อนหมูหยอง', click: () => { if (!win) create(); else win.isVisible() ? win.hide() : win.show(); } },
      { label: 'โหลดใหม่', click: () => win && win.loadURL(URL) },
      { label: 'ออก', click: () => app.quit() }]));
    tray.on('click', () => { if (!win) create(); else win.isVisible() ? win.hide() : win.show(); });
  } catch (e) {}
});
app.on('window-all-closed', () => app.quit());

const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('moo', {
  platform: process.platform,
  hover: over => ipcRenderer.send('hover', over),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragMove: (dx, dy) => ipcRenderer.send('drag-move', { dx, dy }),
  dragEnd: () => ipcRenderer.send('drag-end'),
  openChat: () => ipcRenderer.send('open-chat'),
  closeChat: () => ipcRenderer.send('close-chat'),
  setStyle: k => ipcRenderer.send('set-style', k),
  setSound: s => ipcRenderer.send('set-sound', s),
  ask: text => ipcRenderer.invoke('ask', text),
  tts: text => ipcRenderer.invoke('tts', text),
  petMenu: () => ipcRenderer.send('pet-menu'),
  on: (ch, fn) => { if (['init', 'walk', 'mode', 'style', 'sound'].includes(ch)) ipcRenderer.on(ch, (_e, v) => fn(v)); }
});

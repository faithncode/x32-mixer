'use strict';
const { contextBridge, ipcRenderer, webFrame } = require('electron');

const listen = (channel) => (cb) => {
  const h = (_e, payload) => cb(payload);
  ipcRenderer.on(channel, h);
  return () => ipcRenderer.removeListener(channel, h);
};

contextBridge.exposeInMainWorld('x32', {
  connect: (host, port) => ipcRenderer.invoke('x32:connect', host, port),
  disconnect: () => ipcRenderer.invoke('x32:disconnect'),
  discover: () => ipcRenderer.invoke('x32:discover'),
  status: () => ipcRenderer.invoke('x32:status'),
  query: (paths) => ipcRenderer.invoke('x32:query', paths),
  snapshot: () => ipcRenderer.invoke('x32:snapshot'),
  read: (paths) => ipcRenderer.invoke('x32:read', paths),
  set: (path, value) => ipcRenderer.send('x32:set', path, value),
  command: (address, args) => ipcRenderer.send('x32:command', address, args),
  setRta: (on) => ipcRenderer.send('x32:rta', on),
  recorder: {
    status: () => ipcRenderer.invoke('rec:status'),
    start: (opts) => ipcRenderer.invoke('rec:start', opts),
    stop: () => ipcRenderer.invoke('rec:stop'),
    mark: (part) => ipcRenderer.invoke('rec:mark', part),
    heard: (kind) => ipcRenderer.send('rec:heard', kind),
    list: () => ipcRenderer.invoke('rec:list'),
    read: (name) => ipcRenderer.invoke('rec:read', name),
    openFolder: () => ipcRenderer.invoke('rec:folder'),
    onStatus: listen('rec:status'),
  },
  loadSettings: () => ipcRenderer.sendSync('store:load'),
  saveSetting: (key, value) => ipcRenderer.send('store:set', key, value),
  setZoom: (factor) => webFrame.setZoomFactor(factor),
  platform: process.platform,
  onStatus: listen('x32:status'),
  onUpdates: listen('x32:updates'),
  onMeters: listen('x32:meters'),
});

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('coasterDesktop', {
  isDesktop: true,
  platform: process.platform,
  getPendingProjectFile: () => ipcRenderer.invoke('coaster:get-pending-project'),
  onOpenProjectFile: (callback) => {
    const listener = (_event, payload) => callback(payload);
    ipcRenderer.on('coaster:open-project', listener);
    return () => ipcRenderer.removeListener('coaster:open-project', listener);
  },
});

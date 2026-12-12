const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("mjDesktop", {
  hasTwelveDataKey: () => ipcRenderer.invoke("twelve-data:has-key"),
  saveTwelveDataKey: key => ipcRenderer.invoke("twelve-data:set-key", key),
  clearTwelveDataKey: () => ipcRenderer.invoke("twelve-data:clear-key")
});

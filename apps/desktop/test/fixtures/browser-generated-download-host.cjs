const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("createTestTab", (url) => ipcRenderer.invoke("jidai:browser:createTab", url));

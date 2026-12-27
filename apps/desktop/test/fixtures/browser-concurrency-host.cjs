const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("browser", {
  refreshWebsiteRules: () => ipcRenderer.invoke("jidai:browser:setAgentPermissionRules", []),
  selectSession: (id) => ipcRenderer.invoke("jidai:browser:setVisibleSession", id),
  show: (id) => ipcRenderer.invoke("jidai:browser:show", { x: 40, y: 40, width: 540, height: 400 }, id),
  hide: () => ipcRenderer.invoke("jidai:browser:hide"),
  state: () => ipcRenderer.invoke("jidai:browser:state"),
  size: (id, key) => ipcRenderer.invoke("jidai:browser:setTabPageSize", id, key),
  startTurn: (id) => ipcRenderer.invoke("jidai:browser:startAgentTurn", id),
  endTurn: (id) => ipcRenderer.invoke("jidai:browser:endAgentTurn", id),
  closeSession: (id) => ipcRenderer.invoke("jidai:browser:closeSessionTabs", id),
});

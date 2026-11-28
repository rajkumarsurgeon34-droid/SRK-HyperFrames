const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('srk', {
  info: () => ipcRenderer.invoke('info'),
  projects: () => ipcRenderer.invoke('projects'),
  create: (opts) => ipcRenderer.invoke('create', opts),
  render: (opts) => ipcRenderer.invoke('render', opts),
  cancel: (jobId) => ipcRenderer.invoke('cancel', jobId),
  preview: (name) => ipcRenderer.invoke('preview', name),
  setupBrowser: () => ipcRenderer.invoke('setup-browser'),
  doctor: () => ipcRenderer.invoke('doctor'),
  openPath: (p) => ipcRenderer.invoke('open-path', p),
  showItem: (p) => ipcRenderer.invoke('show-item', p),
  openRoot: () => ipcRenderer.invoke('open-root'),
  edit: (name) => ipcRenderer.invoke('edit', name),
  remove: (name) => ipcRenderer.invoke('delete', name),
  pickVideo: () => ipcRenderer.invoke('pick-video'),
  importFolder: () => ipcRenderer.invoke('import-folder'),
  on: (channel, fn) => {
    if (!['log', 'job', 'jobdone'].includes(channel)) return;
    ipcRenderer.on(channel, (_e, data) => fn(data));
  },
});

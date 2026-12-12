'use strict';
const {contextBridge,ipcRenderer}=require('electron');
contextBridge.exposeInMainWorld('desktopUpdates',{
  info:()=>ipcRenderer.invoke('updates:info'),
  check:()=>ipcRenderer.invoke('updates:check'),
  status:()=>ipcRenderer.invoke('updates:status'),
  preferences:value=>ipcRenderer.invoke('updates:preferences',value),
  download:()=>ipcRenderer.invoke('updates:download'),
  cancel:()=>ipcRenderer.invoke('updates:cancel'),
  install:()=>ipcRenderer.invoke('updates:install'),
  releaseNotes:()=>ipcRenderer.invoke('updates:notes')
});

contextBridge.exposeInMainWorld('desktopComponents',{
 info:()=>ipcRenderer.invoke('components:info'),set:enabled=>ipcRenderer.invoke('components:set',enabled),source:()=>ipcRenderer.invoke('components:source')
});

contextBridge.exposeInMainWorld('desktopImageStudio',{
 info:()=>ipcRenderer.invoke('image-studio:info'),set:enabled=>ipcRenderer.invoke('image-studio:set',enabled),source:()=>ipcRenderer.invoke('image-studio:source'),
 save:bytes=>ipcRenderer.invoke('image-studio:save',bytes)
});

contextBridge.exposeInMainWorld('desktopConverter',{
 info:()=>ipcRenderer.invoke('converter:info'),
 select:kind=>ipcRenderer.invoke('converter:select',kind),
 start:options=>ipcRenderer.invoke('converter:start',options),
 status:()=>ipcRenderer.invoke('converter:status'),
 cancel:()=>ipcRenderer.invoke('converter:cancel'),
 reveal:()=>ipcRenderer.invoke('converter:reveal')
});

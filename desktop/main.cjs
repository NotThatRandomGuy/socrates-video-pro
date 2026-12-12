'use strict';
const { app, BrowserWindow, Menu, session, dialog, desktopCapturer, ipcMain, shell } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const { pathToFileURL } = require('node:url');
// Do not inherit a packaging launcher's request to disable Chromium's sandbox.
app.commandLine.removeSwitch('no-sandbox');
app.enableSandbox();

// The portable build keeps its cache beside the executable, including media and recovery.
if (process.env.PORTABLE_EXECUTABLE_DIR) {
  const data = path.join(process.env.PORTABLE_EXECUTABLE_DIR, 'SocratesVideoPro-data');
  fs.mkdirSync(data, { recursive: true }); app.setPath('userData', data);
}
const smoke = process.argv.includes('--smoke-test');
const isMac = process.platform === 'darwin';
if (process.platform === 'win32') app.setAppUserModelId('io.github.notthatrandomguy.socrates-video-pro');
if (smoke) { app.setPath('userData', path.join(app.getPath('temp'), 'socrates-smoke-' + process.pid)); app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required'); }
let win,converter;
function supportsMacSystemAudio() {
  const [major, minor] = process.getSystemVersion().split('.').map(Number);
  return major > 14 || (major === 14 && minor >= 2);
}
function editMenuItem(label, accelerator, key, nativeAction) {
  return { label, accelerator, async click() {
    const contents = win?.webContents;
    if (!contents || contents.isDestroyed()) return;
    const handled = await contents.executeJavaScript(`(() => {
      const focus = document.activeElement;
      if (document.querySelector('.modal-back') || focus?.matches('input, textarea, select') || focus?.isContentEditable) return false;
      return !document.dispatchEvent(new KeyboardEvent('keydown', {
        key: ${JSON.stringify(key)}, metaKey: true, shiftKey: ${nativeAction === 'redo'}, bubbles: true, cancelable: true
      }));
    })()`);
    if (!handled && !contents.isDestroyed()) contents[nativeAction]();
  } };
}
async function createWindow() {
  const entry = pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  win = new BrowserWindow({ width: 1600, height: 1000, minWidth: 1000, minHeight: 700, show: !smoke, backgroundColor: '#10131b', icon: path.join(__dirname, '..', 'assets', process.platform === 'win32' ? 'icon.ico' : 'icon.png'), webPreferences: { nodeIntegration: false, contextIsolation: true, sandbox: true, preload: path.join(__dirname,'preload.cjs') } });
  win.on('close',event=>{
    if(!converter?.busy())return;
    event.preventDefault();
    const answer=dialog.showMessageBoxSync(win,{type:'question',buttons:['Keep converting','Cancel conversion and close'],defaultId:0,cancelId:0,message:'A file conversion is still running.',detail:'You can keep editing while it finishes. Closing now will cancel it and remove the unfinished output.'});
    if(answer===1)converter.cancel().then(()=>win?.close()).catch(error=>console.error(error));
  });
  win.on('closed', () => { win = null; });
  if (isMac) {
    // Leave Command-M available for the editor's Export command.
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { role: 'appMenu' },
      { label: 'Edit', submenu: [
        editMenuItem('Undo', 'Cmd+Z', 'z', 'undo'), editMenuItem('Redo', 'Cmd+Shift+Z', 'z', 'redo'),
        { type: 'separator' }, editMenuItem('Cut', 'Cmd+X', 'x', 'cut'), editMenuItem('Copy', 'Cmd+C', 'c', 'copy'),
        editMenuItem('Paste', 'Cmd+V', 'v', 'paste'), editMenuItem('Select All', 'Cmd+A', 'a', 'selectAll')
      ] },
      { label: 'Window', submenu: [{ role: 'close' }, { role: 'zoom' }, { role: 'front' }] }
    ]));
  } else Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event, url) => { if (url !== entry) event.preventDefault(); });
  win.webContents.on('will-prevent-unload', event => {
    if (smoke || dialog.showMessageBoxSync(win, { type: 'question', buttons: ['Keep editing', 'Discard and close'], defaultId: 0, cancelId: 0, message: 'Close without saving your project file?', detail: 'Save your project before closing if you need a portable backup.' }) === 1) event.preventDefault();
  });
  session.defaultSession.setPermissionCheckHandler((contents, permission) => contents === win?.webContents && !!win && ['media', 'display-capture', 'fullscreen'].includes(permission));
  session.defaultSession.setPermissionRequestHandler(async (contents, permission, callback) => {
    if (!win || contents !== win.webContents || !['media', 'display-capture', 'fullscreen'].includes(permission)) return callback(false);
    if (permission === 'fullscreen') return callback(true);
    const result = await dialog.showMessageBox(win, { type: 'question', buttons: ['Allow', 'Cancel'], defaultId: 1, cancelId: 1, message: permission === 'media' ? 'Allow camera or microphone for recording?' : 'Allow screen capture?' }); callback(result.response === 0);
  });
  session.defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    try {
      if (!win || request.frame?.url !== entry) return callback({});
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      if (!sources.length) return callback({});
      // PipeWire has already shown the desktop portal's picker and returns one source.
      if (process.platform === 'linux' && sources.length === 1) return callback({ video: sources[0] });
      const result = await dialog.showMessageBox(win, { title: 'Choose what to record', message: 'Choose a screen or window to share', buttons: [...sources.map(s => s.name), 'Cancel'], cancelId: sources.length, defaultId: sources.length });
      callback(result.response < sources.length ? { video: sources[result.response], ...((process.platform === 'win32' || (isMac && supportsMacSystemAudio())) && request.audioRequested ? { audio: 'loopback' } : {}) } : {});
    } catch { callback({}); }
  }, { useSystemPicker: true });
  await win.loadURL(entry);
  if (smoke) {
    try {
      await new Promise(resolve => setTimeout(resolve, 3000));
      if(app.isPackaged && !fs.existsSync(path.join(process.resourcesPath,'short-form-payload','studio.js')))throw Error('Optional component payload missing');
      if(app.isPackaged)for(const file of ['document.js','painting.js','studio.js'])if(!fs.existsSync(path.join(process.resourcesPath,'image-studio-payload',file)))throw Error('Packaged Image Studio is incomplete');
      if(process.platform==='win32' && app.isPackaged) {
        const verifier=path.join(process.resourcesPath,'app.asar.unpacked','desktop','verify-update.ps1');
        if(!fs.existsSync(verifier))throw Error('Packaged Windows update verifier missing');
      }
      const {convert}=require('./conversion-engine.cjs');
      const sample=path.join(app.getPath('userData'),'converter-input.png'),converted=path.join(app.getPath('userData'),'converter-output.heic');
      fs.writeFileSync(sample,require('electron').nativeImage.createFromPath(path.join(__dirname,'..','assets','icon.png')).resize({width:32,height:32}).toPNG());
      await convert({engines:converter.engines,input:sample,output:converted,kind:'image',format:'heic'});
      await convert({engines:converter.engines,input:converted,output:converted+'.png',kind:'image',format:'png'});
      const result = await win.webContents.executeJavaScript(`(async () => {
        if (document.body.classList.contains('booting')) throw Error('Boot failed');
        if (typeof require !== 'undefined') throw Error('Renderer Node integration enabled');
        if (!document.querySelector('.welcome') || !document.querySelector('.welcome-tutorial')) throw Error('Welcome screen missing');
        const componentInfo=await window.desktopComponents.info();
        if(componentInfo.enabled || !componentInfo.decided) throw Error('Base-only component state failed');
        if((await desktopImageStudio.info()).enabled || document.querySelector('.studio-switch'))throw Error('Base installation unexpectedly enabled Image Studio');
        await Components.setImage(true);
        if(!Components.imageEnabled)throw Error('Packaged Image Studio did not load');
        const artwork=ImageDocument.create(14,12),pixels=ImageDocument.canvas(14,12);
        pixels.getContext('2d').fillRect(0,0,14,12);artwork.layers[0].pixels=ImageDocument.store(pixels);
        await ImageDocument.prepare(JSON.parse(JSON.stringify(artwork)));
        if(!await desktopImageStudio.save({name:artwork.name,text:JSON.stringify(artwork)}))throw Error('Packaged layered save failed');
        const png=await (await fetch(ImageDocument.render(artwork).toDataURL())).arrayBuffer();
        const imageExport=await desktopConverter.start({kind:'image',format:'heic',artwork:new Uint8Array(png)});
        if(imageExport.name!=='canvas-export.heic')throw Error('Packaged Image Studio export failed');
        await Components.setImage(false);
        if (!window.desktopConverter || !(await desktopConverter.info()).formats.image.includes('heic')) throw Error('Converter bridge failed');
        if (!document.getElementById('btnConvert')) throw Error('Converter button missing');
        if (!window.desktopUpdates || typeof require !== 'undefined') throw Error('Update bridge or sandbox failed');
        const updateInfo=await window.desktopUpdates.info();
        if(updateInfo.version!==APP_VERSION) throw Error('Updater version mismatch');
        const updateStatus=await window.desktopUpdates.status();
        if(updateStatus.phase!=='idle' || updateStatus.ready || updateStatus.installing) throw Error('Updater startup state failed');
        await window.desktopUpdates.preferences({enabled:false,skipped:[],remindUntil:0});
        Startup.close();
        Cmd.addGenerated('shape'); Cmd.cropCanvas({x:100,y:100,width:1000,height:800}); Cmd.centerClip();
        const cv=document.createElement('canvas');cv.width=1000;cv.height=800;Compositor.renderFrame(cv.getContext('2d'),0);
        const pixel=cv.getContext('2d').getImageData(500,400,1,1).data;
        if (pixel[3] !== 255 || !History.canUndo()) throw Error('Render/history failed');
        const saved = Project.serialize();
        await Project.load(JSON.parse(JSON.stringify(saved)));
        if (state.project.width !== 1000 || allClips().length !== 1) throw Error('Packaged project round trip failed');
        Cmd.select(allClips()[0].id);
        let output; const download=U.download; U.download=(blob)=>output=blob;
        try { await Exporter.exportWebCodecs({format:Exporter.FORMATS[1],width:160,height:128,fps:10,bitrate:300000,audio:false,from:0,to:.2,name:'desktop-smoke'}); } finally { U.download=download; }
        if (!output || output.size < 100) throw Error('Packaged video export failed');
        state.dirty=false;return {width:state.project.width,height:state.project.height,webCodecs:typeof VideoEncoder!=='undefined',sandboxed:typeof require==='undefined',exportBytes:output.size};
      })()`);
      if (isMac) {
        const edit = Menu.getApplicationMenu().items.find(item => item.label === 'Edit').submenu;
        await edit.items.find(item => item.label === 'Copy').click();
        if (!await win.webContents.executeJavaScript("state.clipboard?.[0]?.clip.kind === 'shape'")) throw Error('Mac Edit menu did not copy the selected clip');
        await edit.items.find(item => item.label === 'Undo').click();
      }
      const savedArtwork=JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'layered-smoke.svi'),'utf8'));
      if(savedArtwork.format!=='SocratesImageStudio'||!savedArtwork.layers[0].pixels)throw Error('Layered save did not preserve artwork');
      console.log('DESKTOP_SMOKE_PASS ' + JSON.stringify(result)); app.exit(0);
    } catch (e) { console.error(e); app.exit(1); }
  }
}
app.whenReady().then(() => {
  ipcMain.handle('image-studio:save',async(event,value)=>{
    const entry=pathToFileURL(path.join(__dirname,'..','index.html')).href;
    if(!win || event.sender!==win.webContents || event.senderFrame!==win.webContents.mainFrame || event.senderFrame.url!==entry)throw Error('Untrusted image project request');
    if(typeof value?.text!=='string'||Buffer.byteLength(value.text)>128*1024*1024)throw Error('Image project exceeds the save limit.');
    const name=String(value.name||'Untitled image').replace(/[^\p{L}\p{N} ._-]/gu,'_').slice(0,100);
    const choice=smoke?{filePath:path.join(app.getPath('userData'),'layered-smoke.svi')}:await dialog.showSaveDialog(win,{title:'Save layered image project',defaultPath:name+'.svi',filters:[{name:'Image Studio project',extensions:['svi']}]});
    if(choice.canceled)return false;
    if(path.extname(choice.filePath).toLowerCase()!=='.svi')throw Error('Please choose a file ending in .svi');
    const temp=choice.filePath+'.'+require('node:crypto').randomUUID()+'.tmp';
    try{await fs.promises.writeFile(temp,value.text,{flag:'wx'});await fs.promises.rename(temp,choice.filePath);return true;}
    finally{await fs.promises.rm(temp,{force:true}).catch(()=>{});}
  });
  // Package smoke tests use an isolated temporary profile and scripted native dialogs.
  const componentDialog=smoke?{showMessageBox:async()=>({response:1})}:dialog;
  require('./components.cjs').register({app,ipcMain,dialog:componentDialog,getWindow:()=>win,smoke});
  converter=require('./converter.cjs').register({app,ipcMain,dialog:smoke?{showSaveDialog:async()=>({filePath:path.join(app.getPath('userData'),'canvas-export.heic')})}:dialog,shell,getWindow:()=>win});
  require('./updates.cjs').register({app,ipcMain,dialog,shell,getWindow:()=>win,isBusy:converter.busy});
  return createWindow();
}).catch(error => { console.error(error); app.exit(1); });
app.on('before-quit',event=>{
  if(!converter?.busy())return;
  event.preventDefault();
  const answer=dialog.showMessageBoxSync(win,{type:'question',buttons:['Keep converting','Cancel conversion and quit'],defaultId:0,cancelId:0,message:'A file conversion is still running.',detail:'You can keep the editor open while it finishes, or cancel the unfinished conversion before quitting.'});
  if(answer===1)converter.cancel().then(()=>app.quit()).catch(error=>console.error(error));
});
app.on('activate', () => {
  if (app.isReady() && !win) createWindow().catch(error => { console.error(error); app.exit(1); });
});
app.on('window-all-closed', () => { if (!isMac) app.quit(); });

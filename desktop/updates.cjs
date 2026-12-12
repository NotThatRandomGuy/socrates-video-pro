'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {createHash, verify, X509Certificate, randomUUID} = require('node:crypto');
const {execFile, spawn} = require('node:child_process');
const {promisify} = require('node:util');
const Core = require('../js/core/update-core.js');
const API = 'https://api.github.com/repos/NotThatRandomGuy/socrates-video-pro/releases/latest';

function verifyManifest(manifest, signature, certificate) {
  const cert = new X509Certificate(certificate);
  if (!verify('sha256', manifest, cert.publicKey, signature)) throw Error('The update signature could not be verified');
  const hashes = new Map();
  for (const line of manifest.toString('utf8').trim().split(/\r?\n/)) {
    const match = /^([a-f0-9]{64})  ([\w.-]+)$/.exec(line);
    if (!match || hashes.has(match[2])) throw Error('The download list is invalid');
    hashes.set(match[2], match[1]);
  }
  return hashes;
}
function kindFor(platform, arch, env) {
  if (platform === 'darwin') return arch === 'arm64' ? 'arm64' : arch === 'x64' ? 'x64' : null;
  if (platform === 'win32') return arch === 'x64' ? (env.PORTABLE_EXECUTABLE_DIR ? 'portable' : 'setup') : null;
  return platform === 'linux' && arch === 'x64' ? (env.APPIMAGE ? 'appimage' : 'deb') : null;
}
function launchInstaller(file) {
  return new Promise((resolve, reject) => {
    const child = spawn(file, [], {detached:true, stdio:'ignore', windowsHide:false});
    const timer = setTimeout(() => reject(Error('The installer did not start. Please try opening the downloaded file.')), 15000);
    child.once('error', error => {clearTimeout(timer); reject(error);});
    child.once('spawn', () => {clearTimeout(timer); child.unref(); resolve();});
  });
}
async function hashFile(file, signal, progress = () => {}) {
  const hash = createHash('sha256');
  let size = 0;
  for await (const chunk of fs.createReadStream(file, {signal})) {
    hash.update(chunk); size += chunk.length; progress(size);
  }
  return hash.digest('hex');
}
function atomicJSON(file, data) {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  const temp = file + '.' + randomUUID() + '.tmp';
  try {fs.writeFileSync(temp, JSON.stringify(data)); fs.renameSync(temp, file);}
  finally {fs.rmSync(temp, {force:true});}
}
function register({app, ipcMain, dialog, shell, getWindow, startInstaller = launchInstaller, isBusy = () => false}) {
  const entry = require('node:url').pathToFileURL(path.join(__dirname, '..', 'index.html')).href;
  const prefsPath = path.join(app.getPath('userData'), 'update-preferences.json');
  const readyPath = path.join(app.getPath('userData'), 'downloaded-update.json');
  const certificate = fs.readFileSync(path.join(__dirname, '..', 'signing', 'release-signing.cer'));
  const kind = kindFor(process.platform, process.arch, process.env);
  let prefs = Core.preferences(), latest = null, pending = null, downloaded = null, installing = false;
  let status = {phase:'idle', received:0, total:0, error:null};
  try {prefs = Core.preferences(JSON.parse(fs.readFileSync(prefsPath, 'utf8')));} catch {}
  function validateReady(value) {
    if (!value || value.kind !== kind || !Core.newer(value.version, app.getVersion()) ||
        value.name !== Core.assetName(value.version, kind) || !path.isAbsolute(value.path)) throw Error('Invalid downloaded update');
    const hashes = verifyManifest(Buffer.from(value.manifest, 'base64'), Buffer.from(value.signature, 'base64'), certificate);
    if (hashes.get(value.name) !== value.hash) throw Error('Invalid downloaded update hash');
    if (!fs.statSync(value.path).isFile()) throw Error('The downloaded update is no longer available');
    return value;
  }
  try {downloaded = validateReady(JSON.parse(fs.readFileSync(readyPath, 'utf8')));} catch {}
  function ready() {
    if (!downloaded) return null;
    if (!fs.existsSync(downloaded.path)) {downloaded = null; return null;}
    return {name:downloaded.name, version:downloaded.version, kind:downloaded.kind, verified:true};
  }
  function updatePhase(phase, details = {}) {status = {...status, phase, ...details};}
  function checkAbort(signal) {if (signal.aborted) throw signal.reason || Error('Update cancelled');}
  // Time out an idle connection while allowing slow downloads that are progressing.
  async function consume(url, signal, limit, write) {
    const controller = new AbortController();
    let timeout, idle = false, size = 0;
    const reset = () => {clearTimeout(timeout); timeout = setTimeout(() => {idle = true; controller.abort();}, 45000);};
    const abort = () => controller.abort(signal?.reason);
    signal?.addEventListener('abort', abort, {once:true});
    if (signal?.aborted) abort();
    reset();
    try {
      const response = await fetch(url, {signal:controller.signal, headers:{Accept:url === API ? 'application/vnd.github+json' : 'application/octet-stream'}});
      if (!response.ok) throw Error('The update service is unavailable right now. Please try again later.');
      reset();
      for await (const chunk of response.body) {
        checkAbort(controller.signal);
        size += chunk.length;
        if (size > limit) throw Error('The update download has an unexpected size');
        await write(chunk, size); reset();
      }
      return size;
    } catch (error) {
      if (idle) throw Error('The download stopped receiving data. Please check your connection and try again.');
      throw error;
    } finally {clearTimeout(timeout); signal?.removeEventListener('abort', abort);}
  }
  async function request(url, signal) {
    const chunks = [];
    await consume(url, signal, 2 * 1024 * 1024, async chunk => chunks.push(chunk));
    return Buffer.concat(chunks);
  }
  function abortable(operation, signal) {
    return new Promise((resolve, reject) => {
      const abort = () => reject(signal.reason || new DOMException('Cancelled', 'AbortError'));
      signal.addEventListener('abort', abort, {once:true});
      if (signal.aborted) abort();
      Promise.resolve(operation).then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
    });
  }
  async function safeToInstall(signal) {
    if(isBusy())throw Error('Please finish or cancel your file conversion before opening the installer');
    const win = getWindow();
    if (!win || win.isDestroyed()) throw Error('Please reopen the editor to continue');
    if (await abortable(win.webContents.executeJavaScript('window.ImageStudio?.active || state.dirty || !!state.exporting || state.playing || Recorder.recording'), signal)) {
      throw Error('Please save your project and finish playback, recording, or export before opening the update');
    }
    return win;
  }
  const handlers = {
    info: () => ({version:app.getVersion(), kind, preferences:prefs, ready:ready()}),
    status: () => ({...status, ready:ready(), installing}),
    preferences: value => {
      const next = Core.preferences(value);
      atomicJSON(prefsPath, next); prefs = next; return prefs;
    },
    check: async () => {
      const release = Core.release(JSON.parse((await request(API, AbortSignal.timeout(12000))).toString('utf8')));
      latest = release; return release;
    },
    notes: async () => {if (latest) await shell.openExternal(latest.url);},
    cancel: () => {pending?.abort(); return true;},
    download: async () => {
      if (pending || installing) throw Error('An update operation is already in progress');
      if (!latest || !Core.newer(latest.version, app.getVersion()) || !kind) throw Error('Please check for an update first');
      const release = latest, name = Core.assetName(release.version, kind);
      const asset = release.assets.find(a => a.name === name);
      if (!asset) throw Error('A download for this edition is not available yet');
      const win = getWindow();
      if (!win || await win.webContents.executeJavaScript('!!state.exporting')) throw Error('Please finish your export first');
      const controller = pending = new AbortController();
      let temporary, timer;
      updatePhase('choosing', {received:0, total:asset.size, error:null});
      try {
        const choice = await dialog.showSaveDialog(win, {
          title:'Save your optional update', defaultPath:path.join(app.getPath('downloads'), name), buttonLabel:'Download update',
          filters:[{name:'Socrates Video Pro update', extensions:[path.extname(name).slice(1)]}]
        });
        if (choice.canceled || controller.signal.aborted) {updatePhase('cancelled'); return {cancelled:true};}
        const destination = path.resolve(choice.filePath);
        const samePath = file => file && (process.platform === 'win32' ? path.resolve(file).toLowerCase() === destination.toLowerCase() : path.resolve(file) === destination);
        if ([process.execPath, process.env.APPIMAGE, process.env.PORTABLE_EXECUTABLE_FILE].some(samePath)) throw Error('Please save the update separately from your current application');
        temporary = destination + '.' + randomUUID() + '.partial' + path.extname(name);
        timer = setTimeout(() => controller.abort(), 45 * 60 * 1000);
        const fetchAsset = async assetName => {
          const item = release.assets.find(a => a.name === assetName);
          if (!item) throw Error('This release is missing its signed download list');
          return request(item.browser_download_url, controller.signal);
        };
        updatePhase('checking-signature');
        const manifest = await fetchAsset('SHA256SUMS.txt'), signature = await fetchAsset('SHA256SUMS.txt.sig');
        const hash = verifyManifest(manifest, signature, certificate).get(name);
        if (!hash) throw Error('The update is missing from the signed download list');
        updatePhase('downloading');
        const handle = await fs.promises.open(temporary, 'wx'), digest = createHash('sha256');
        let size;
        try {
          size = await consume(asset.browser_download_url, controller.signal, asset.size, async (chunk, received) => {
            digest.update(chunk); await handle.writeFile(chunk);
            updatePhase('downloading', {received});
          });
        } finally {await handle.close();}
        if (size !== asset.size || digest.digest('hex') !== hash) throw Error('The downloaded update did not pass verification');
        checkAbort(controller.signal);
        if (kind === 'setup' || kind === 'portable') {
          updatePhase('checking-windows-signature');
          const verifier = app.isPackaged ? path.join(process.resourcesPath, 'app.asar.unpacked', 'desktop', 'verify-update.ps1') : path.join(__dirname, 'verify-update.ps1');
          const result = await promisify(execFile)('powershell.exe', ['-NoProfile','-NonInteractive','-File',verifier,'-FilePath',temporary], {windowsHide:true, timeout:60000, signal:controller.signal});
          if (result.stdout.trim() !== new X509Certificate(certificate).fingerprint.replaceAll(':','')) throw Error('The Windows update has an unexpected signer');
        }
        checkAbort(controller.signal);
        if (kind === 'appimage') await fs.promises.chmod(temporary, 0o755);
        await fs.promises.rename(temporary, destination); temporary = null;
        downloaded = {path:destination, hash, kind, name, version:release.version, manifest:manifest.toString('base64'), signature:signature.toString('base64')};
        // A cache write failure must not hide an otherwise verified download.
        let persistent = true;
        try {atomicJSON(readyPath, downloaded);} catch {persistent = false;}
        updatePhase('ready');
        return {...ready(), persistent};
      } catch (error) {
        updatePhase(controller.signal.aborted ? 'cancelled' : 'failed', {error:error.message});
        throw error;
      } finally {
        clearTimeout(timer);
        if (temporary) await fs.promises.rm(temporary, {force:true}).catch(() => {});
        pending = null;
      }
    },
    install: async () => {
      if (pending || installing) throw Error('An update operation is already in progress');
      if (!ready()) throw Error('Please download and verify an update first');
      installing = true;
      let win, disabled = false, closing = false;
      const controller = pending = new AbortController();
      let timer = setTimeout(() => controller.abort(), 120000);
      try {
        const file = validateReady(downloaded);
        win = file.kind === 'setup' ? await safeToInstall(controller.signal) : getWindow();
        updatePhase('verifying-file', {received:0, total:fs.statSync(file.path).size, error:null});
        if (await hashFile(file.path, controller.signal, received => updatePhase('verifying-file', {received})) !== file.hash) {
          downloaded = null; fs.rmSync(readyPath, {force:true});
          throw Error('The saved update has changed. Please download it again.');
        }
        if (file.kind === 'setup') {
          clearTimeout(timer); updatePhase('waiting-confirmation');
          const answer = await dialog.showMessageBox(win, {
            type:'question', buttons:['Keep editing','Open installer and close editor'], defaultId:0, cancelId:0,
            message:'Would you like to open the installer and close this editor?',
            detail:'Please keep your saved project file. A recovery checkpoint will also be written before closing. The installer needs the current app to close so it can replace its files. You choose the installation options in the setup window.'
          });
          if (answer.response !== 1) {updatePhase('ready'); return false;}
          timer = setTimeout(() => controller.abort(), 120000);
          await safeToInstall(controller.signal); checkAbort(controller.signal);
          win.setEnabled?.(false); disabled = true;
          updatePhase('saving-recovery');
          const checkpoint = await abortable(win.webContents.executeJavaScript(`(async()=>{
            const busy=()=>window.ImageStudio?.active||state.dirty||state.playing||state.exporting||Recorder.recording;
            if(busy())return false;
            const fingerprint=()=>JSON.stringify({project:state.project,media:Project.serialize().media,mix:[state.masterVolume,state.muted]});
            const before=fingerprint(),snapshot=ProjectValidation.validate(Project.serialize());
            return await DB.set('autosave',snapshot)==='autosave' && !busy() && fingerprint()===before;
          })()`), controller.signal);
          if (!checkpoint) throw Error('We could not safely save a recovery checkpoint. Please keep editing and try again after saving.');
          checkAbort(controller.signal);
          updatePhase('starting-installer');
          await startInstaller(file.path);
          updatePhase('installer-opened');
          // Closing is allowed only by the explicit native confirmation above.
          closing = true;
          setTimeout(() => app.quit(), 100);
          return {opened:true, closing:true};
        }
        checkAbort(controller.signal);
        shell.showItemInFolder(file.path); updatePhase('ready'); return {opened:true, closing:false};
      } catch (error) {
        updatePhase('failed', {error:error.message}); throw error;
      } finally {
        clearTimeout(timer); pending = null; installing = false;
        if (disabled && !closing && !win.isDestroyed()) win.setEnabled?.(true);
      }
    }
  };
  for (const [name, handler] of Object.entries(handlers)) ipcMain.handle('updates:' + name, async (event, value) => {
    const win = getWindow();
    if (!win || event.sender !== win.webContents || event.senderFrame !== win.webContents.mainFrame || event.senderFrame.url !== entry) throw Error('Untrusted update request');
    try {return await handler(value);}
    catch (error) {
      if (error.name === 'AbortError') throw Error('The update was cancelled or timed out. Your downloaded update can be opened again from Help if it was already verified.');
      if (error.code || error instanceof TypeError) throw Error('We could not complete the update. Please check your connection, download folder, and security prompts, then try again.');
      throw Error(error.message);
    }
  });
}
module.exports = {register, verifyManifest, kindFor, hashFile, launchInstaller};

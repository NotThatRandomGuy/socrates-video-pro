import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url);
const {register,hashFile,launchInstaller,kindFor}=require('../desktop/updates.cjs');
const root=fs.mkdtempSync(path.join(process.cwd(),'tests','.transfer-test-'));
const original=globalThis.fetch;
try {
 const frame={url:pathToFileURL(path.join(process.cwd(),'index.html')).href};
 const window={isDestroyed:()=>false,webContents:{mainFrame:frame,executeJavaScript:async()=>false}};
 const handlers={},event={sender:window.webContents,senderFrame:frame};
 const kind=kindFor(process.platform,process.arch,process.env);
 const Core=require('../js/core/update-core.js'),name=Core.assetName('1.2.5',kind);
 const fixtureManifest=fs.readFileSync('tests/fixtures/1.2.5-SHA256SUMS.txt');
 const fixtureSignature=fs.readFileSync('tests/fixtures/1.2.5-SHA256SUMS.txt.sig');
 const transferName=name;
 const release={tag_name:'v1.2.5',html_url:Core.repo+'/releases/tag/v1.2.5',assets:[transferName,'SHA256SUMS.txt','SHA256SUMS.txt.sig'].map(name=>({
  name,state:'uploaded',size:name===transferName?2:1000,browser_download_url:Core.repo+'/releases/download/v1.2.5/'+name
 }))};
 let mode='corrupt',payloadRequests=0;
 globalThis.fetch=async(url,{signal}={})=>{
  if(url.endsWith('/latest'))return new Response(JSON.stringify(release));
  if(url.endsWith('SHA256SUMS.txt'))return new Response(fixtureManifest);
  if(url.endsWith('SHA256SUMS.txt.sig'))return new Response(fixtureSignature);
  payloadRequests++;
  if(mode==='corrupt')return new Response(new Uint8Array([1,2]));
  return new Response(new ReadableStream({
   start(controller){controller.enqueue(new Uint8Array([1]));signal.addEventListener('abort',()=>controller.error(new DOMException('Cancelled','AbortError')),{once:true});}
  }));
 };
 register({app:{getVersion:()=> '1.0.0',getPath:()=>root},ipcMain:{handle:(n,fn)=>handlers[n]=fn},
 dialog:{showSaveDialog:async()=>({filePath:path.join(root,name)})},shell:{},getWindow:()=>window});
 await handlers['updates:check'](event);
 assert.equal(payloadRequests,0);
  await assert.rejects(handlers['updates:download'](event),/verification/);
  assert.equal((await handlers['updates:status'](event)).phase,'failed');
  assert(!fs.readdirSync(root).some(n=>n.includes('.partial')));
  mode='waiting';
  const download=handlers['updates:download'](event);
  while((await handlers['updates:status'](event)).received!==1)await new Promise(r=>setTimeout(r,5));
  await handlers['updates:cancel'](event);
  await assert.rejects(download);
  assert.equal((await handlers['updates:status'](event)).phase,'cancelled');
  assert(!fs.readdirSync(root).some(n=>n.includes('.partial')));
 assert.equal((await handlers['updates:info'](event)).ready,null);
 await handlers['updates:preferences'](event,{enabled:false,skipped:['1.2.5']});
 const preferences=JSON.parse(fs.readFileSync(path.join(root,'update-preferences.json')));
 assert.equal(preferences.enabled,false);assert.equal(preferences.skipped[0],'1.2.5');
 const file=path.join(root,'hash-test');fs.writeFileSync(file,'sample');
 assert.equal((await hashFile(file)).length,64);
 const ac=new AbortController();ac.abort();await assert.rejects(hashFile(file,ac.signal));
 // A child launch acknowledges process creation without waiting for it to exit.
 await launchInstaller(process.execPath);
 await assert.rejects(launchInstaller(path.join(root,'missing-installer.exe')));
 console.log('PASS update corruption, cancellation, cleanup, preference persistence, streaming hash and installer-launch acknowledgement');
}finally{
 globalThis.fetch=original;
 if(path.dirname(root)!==path.join(process.cwd(),'tests')||!path.basename(root).startsWith('.transfer-test-'))throw Error('Unexpected test folder');
 fs.rmSync(root,{recursive:true,force:true});
}

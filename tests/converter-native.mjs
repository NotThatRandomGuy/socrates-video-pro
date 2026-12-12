import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {pathToFileURL} from 'node:url';
const require=createRequire(import.meta.url),{register}=require('../desktop/converter.cjs'),E=require('../desktop/conversion-engine.cjs');
const root=fs.mkdtempSync(path.join(process.cwd(),'tests','.converter-native-'));
const input=path.join(root,'音楽 & sound.wav'),output=path.join(root,'result.mp3'),engines=path.resolve('dist/converter');
try{
 await E.run(E.binary(engines,'ffmpeg'),['-v','error','-f','lavfi','-i','sine=frequency=440:duration=30',input]);
 const handlers={},frame={url:pathToFileURL(path.resolve('index.html')).href},win={webContents:{mainFrame:frame,executeJavaScript:async()=>false}},event={sender:win.webContents,senderFrame:frame};
 let source=input,destination=output,reveals=0;
 const api=register({app:{isPackaged:false,getPath:()=>root},ipcMain:{handle:(n,fn)=>handlers[n]=fn},dialog:{showOpenDialog:async()=>({filePaths:[source]}),showSaveDialog:async()=>({filePath:destination})},shell:{showItemInFolder:()=>reveals++},getWindow:()=>win});
 const call=(name,v)=>handlers['converter:'+name](event,v);
 await assert.rejects(handlers['converter:info']({...event,senderFrame:{url:frame.url}}),/Untrusted/);
 const selected=await call('select','audio');
 assert(!('path'in selected));assert.equal(selected.name,path.basename(input));
 destination=input;await assert.rejects(call('start',{id:selected.id,kind:'audio',format:'wav'}),/separate file/);
 assert(fs.statSync(input).size>0);destination=output;
 await call('start',{id:selected.id,kind:'audio',format:'mp3'});
 assert.equal((await call('status')).state,'complete');assert(!api.busy());await call('reveal');assert.equal(reveals,1);
 // Abort an actual encoder and keep the previous completed destination intact.
 const original=fs.readFileSync(output),pending=call('start',{id:selected.id,kind:'audio',format:'mp3'});
 while(!(await call('status')).phase.startsWith('Converting'))await new Promise(r=>setTimeout(r,1));
 await assert.rejects(call('start',{id:selected.id,kind:'audio',format:'mp3'}),/already/);
 await api.cancel();assert((await pending).cancelled);assert(fs.readFileSync(output).equals(original));
 // Cancellation during the final destination check must not replace an existing output.
 const stat=fs.promises.stat;let outputReads=0;
 fs.promises.stat=async file=>{const value=await stat(file);if(file===output&&++outputReads===2)void api.cancel();return value;};
 try{const cancelled=await call('start',{id:selected.id,kind:'audio',format:'mp3',quality:'high'});assert(cancelled.cancelled);assert(fs.readFileSync(output).equals(original));}
 finally{fs.promises.stat=stat;}
 source=path.join(root,'broken.wav');fs.writeFileSync(source,'broken');
 const bad=await call('select','audio');
 await assert.rejects(call('start',{id:bad.id,kind:'audio',format:'mp3'}));
 assert(fs.readFileSync(output).equals(original));assert(!api.busy());
 assert(!fs.readdirSync(root).some(n=>n.startsWith('.socrates-convert-')));
 destination=path.join(root,'edited art.heic');
 const art=fs.readFileSync(path.resolve('assets/icon.png'));
 await call('start',{kind:'image',format:'heic',artwork:art});assert(fs.statSync(destination).size>0);
 await assert.rejects(call('start',{kind:'image',format:'heic',artwork:new Uint8Array(32)}),/valid Image Studio/);
 console.log('PASS native converter frame checks, opaque file selection, Unicode paths, original-file protection, output verification, concurrency, cancellation, failure recovery and cleanup');
}finally{
 if(path.dirname(root)!==path.join(process.cwd(),'tests')||!path.basename(root).startsWith('.converter-native-'))throw Error('Unsafe test folder');
 fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
}

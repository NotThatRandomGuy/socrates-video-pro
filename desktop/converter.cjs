'use strict';
const fs=require('node:fs'),path=require('node:path'),{randomUUID}=require('node:crypto');
const Engine=require('./conversion-engine.cjs');
function register({app,ipcMain,dialog,shell,getWindow}){
 const entry=require('node:url').pathToFileURL(path.join(__dirname,'..','index.html')).href;
 const engines=app.isPackaged?path.join(process.resourcesPath,'converter'):path.join(__dirname,'..','dist','converter');
 let inputs=new Map(),active=null,lastOutput=null,status={phase:'Ready',state:'idle',progress:null};
 const busy=()=>!!active;
 const cancel=async()=>{const job=active;if(job){job.controller.abort();await job.done;}return true;};
 async function select(kind){
  if(busy())throw Error('Please finish or cancel the current conversion first');
  if(!Object.hasOwn(Engine.formats,kind))throw Error('Please choose Audio, Video, or Image');
  const result=await dialog.showOpenDialog(getWindow(),{title:'Choose a '+kind+' file',properties:['openFile'],filters:[{name:kind+' files',extensions:[...Engine.formats[kind],...(kind==='image'?['jpg','tif','heif']:kind==='video'?['mpg']:[])]}]});
  if(result.canceled||!result.filePaths?.length)return null;
  const file=await fs.promises.realpath(result.filePaths[0]),stat=await fs.promises.stat(file);
  if(!stat.isFile()||!Engine.formats[kind].includes(Engine.canonical(path.extname(file).slice(1))))throw Error('Please choose a supported '+kind+' file');
  if(kind==='image'&&stat.size>256*1024*1024)throw Error('Please use an image file smaller than 256 MB');
  const id=randomUUID();inputs=new Map([[id,{path:file,kind}]]);status={phase:'Ready',state:'idle',progress:null};
  return {id,name:path.basename(file),size:stat.size,kind};
 }
 async function start(value){
  if(busy())throw Error('A conversion is already running');
  const config=Engine.options(value);
  const artwork=value.artwork;
  let input=inputs.get(value.id);
  if(artwork!==undefined){
   if(config.kind!=='image'||!(artwork instanceof Uint8Array)||artwork.length<24||artwork.length>128*1024*1024||!Buffer.from(artwork.buffer,artwork.byteOffset,8).equals(Buffer.from('89504e470d0a1a0a','hex')))throw Error('Please export a valid Image Studio canvas.');
   input={kind:'image',path:path.join(app.getPath('pictures'),'Image Studio.png')};
  }
  if(!input||input.kind!==config.kind)throw Error('Please choose the source file again');
  if(await getWindow().webContents.executeJavaScript('!!state.exporting || Recorder.recording'))throw Error('Please finish export or recording before starting a conversion');
  if(busy())throw Error('A conversion is already running');
  const controller=new AbortController();let resolveDone;
  const job=active={controller,done:new Promise(resolve=>resolveDone=resolve)};
  status={state:'running',phase:'Choose where to save',progress:null,source:path.basename(input.path)};
  let work;
  try{
   const choice=await dialog.showSaveDialog(getWindow(),{title:'Save converted '+config.kind,defaultPath:path.join(path.dirname(input.path),path.parse(input.path).name+'-converted.'+config.format),buttonLabel:'Convert and save',filters:[{name:config.format.toUpperCase(),extensions:[config.format]}]});
   if(choice.canceled||controller.signal.aborted){status={...status,state:'cancelled',phase:'Conversion cancelled',progress:null};return {cancelled:true};}
   const output=path.resolve(choice.filePath);
   if(Engine.canonical(path.extname(output).slice(1))!==config.format)throw Error('Please save with the .'+config.format+' extension');
   const sourceStat=artwork?null:await fs.promises.stat(input.path);
   let destinationStat;try{destinationStat=await fs.promises.stat(output);}catch(e){if(e.code!=='ENOENT')throw e;}
   if(destinationStat&&sourceStat&&sourceStat.dev===destinationStat.dev&&sourceStat.ino===destinationStat.ino)throw Error('Please save to a separate file. Your original will be kept.');
   if(!artwork&&path.resolve(input.path)===output)throw Error('Please save to a separate file. Your original will be kept.');
   if(controller.signal.aborted)throw Error('Conversion cancelled');
   work=await fs.promises.mkdtemp(path.join(path.dirname(output),'.socrates-convert-'));
   const temporary=path.join(work,'converted.'+config.format);
   let sourcePath=input.path;
   if(artwork){sourcePath=path.join(work,'canvas.png');await fs.promises.writeFile(sourcePath,artwork,{flag:'wx'});}
   await Engine.convert({engines,input:sourcePath,output:temporary,...config,signal:controller.signal,onProgress:update=>{status={...status,...update};}});
   if(controller.signal.aborted)throw Error('Conversion cancelled');
   if(!(await fs.promises.stat(temporary)).size)throw Error('The converted file was empty');
   // Recheck identity after encoding in case the destination changed while working.
   try{const now=await fs.promises.stat(output);if(sourceStat&&now.dev===sourceStat.dev&&now.ino===sourceStat.ino)throw Error('The destination now points to the original file. Please choose a separate file.');}catch(e){if(e.code!=='ENOENT')throw e;}
   if(controller.signal.aborted)throw Error('Conversion cancelled');
   // Commit only after the final cancellation check; do not yield between them.
   fs.renameSync(temporary,output);
   lastOutput=output;status={...status,state:'complete',phase:'Your converted file is ready',progress:1,output:path.basename(output)};
   return {name:path.basename(output)};
  }catch(error){
   const cancelled=controller.signal.aborted;
   status={...status,state:cancelled?'cancelled':'failed',phase:cancelled?'Conversion cancelled':'Conversion could not finish',progress:null};
   if(cancelled)return {cancelled:true};
   throw Error(error.code?'We could not save the conversion. Please check the file, available space, and output folder.':error.message);
  }finally{
   if(work){const parent=path.resolve(path.dirname(work));if(parent!==path.resolve(work)&&path.basename(work).startsWith('.socrates-convert-'))await fs.promises.rm(work,{recursive:true,force:true,maxRetries:3}).catch(()=>{});}
   if(active===job)active=null;resolveDone();
  }
 }
 for(const [name,fn]of Object.entries({info:()=>({formats:Engine.formats}),select,start,status:()=>({...status,busy:busy()}),cancel,reveal:()=>{if(lastOutput&&fs.existsSync(lastOutput))shell.showItemInFolder(lastOutput);}})){
  ipcMain.handle('converter:'+name,async(event,value)=>{
   const win=getWindow();
   if(!win||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame||event.senderFrame.url!==entry)throw Error('Untrusted conversion request');
   return fn(value);
  });
 }
 return {busy,cancel,engines};
}
module.exports={register};

'use strict';
const fs=require('node:fs'),path=require('node:path');
const {spawn}=require('node:child_process');
const {Worker}=require('node:worker_threads');
const formats={
 audio:['mp3','wav','flac','aac','ogg','m4a','wma','opus'],
 video:['mp4','mkv','avi','mov','webm','wmv','mpeg'],
 image:['png','jpeg','webp','bmp','tiff','ico','gif','heic']
};
const aliases={jpg:'jpeg',tif:'tiff',heif:'heic',mpg:'mpeg'};
const canonical=ext=>aliases[ext.toLowerCase()]||ext.toLowerCase();
function options(value){
 if(!value||!Object.hasOwn(formats,value.kind)||!formats[value.kind].includes(value.format))throw Error('Please choose a supported output format');
 return {kind:value.kind,format:value.format,quality:value.quality==='high'?'high':'standard'};
}
const binary=(engines,name)=>path.join(engines,name+(process.platform==='win32'?'.exe':''));
function run(exe,args,{signal,onLine=()=>{},timeout=30*60*1000}={}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Conversion cancelled'));
  const child=spawn(exe,args,{windowsHide:true,stdio:['ignore','pipe','pipe'],env:{...process.env,AV_LOG_FORCE_NOCOLOR:'1'}});
  let stdout='',stderr='',line='',failure;
  const stop=()=>{failure=Error('Conversion cancelled');child.kill('SIGKILL');};
  signal?.addEventListener('abort',stop,{once:true});
  const timer=setTimeout(()=>{failure=Error('The conversion took too long. Try a shorter or smaller file.');child.kill('SIGKILL');},timeout);
  child.stdout.on('data',chunk=>{
   stdout=(stdout+chunk).slice(-4*1024*1024);line+=chunk;
   const rows=line.split(/\r?\n/);line=rows.pop();for(const row of rows)onLine(row);
  });
  child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-12000);});
  child.once('error',error=>{failure=error;});
  child.once('close',code=>{
   clearTimeout(timer);signal?.removeEventListener('abort',stop);
   if(failure)reject(failure);else if(code!==0)reject(Error('The file could not be converted. It may be damaged, protected, or use an unsupported codec. '+stderr.slice(-1200)));
   else resolve(stdout);
  });
 });
}
async function probe(engines,input,signal){
 const text=await run(binary(engines,'ffprobe'),['-v','error','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,avi,asf,mpeg,mpegvideo,mp3,wav,flac,aac,ogg','-show_streams','-show_format','-of','json',input],{signal,timeout:30000});
 return JSON.parse(text);
}
function image({engines,input,output,format,quality,signal}){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted)return reject(Error('Conversion cancelled'));
  const worker=new Worker(path.join(__dirname,'image-worker.cjs').replace(/app\.asar([\\/])/,'app.asar.unpacked$1'),{workerData:{engines,input,output,format,quality:quality==='high'?95:85,inputFormat:canonical(path.extname(input).slice(1))},resourceLimits:{maxOldGenerationSizeMb:256}});
  let settled=false;
  const finish=(error,result)=>{if(settled)return;settled=true;clearTimeout(timer);signal?.removeEventListener('abort',cancel);worker.terminate().then(()=>error?reject(error):resolve(result),reject);};
  const cancel=()=>finish(Error('Conversion cancelled'));
  const timer=setTimeout(()=>finish(Error('The image took too long to convert. Please use a smaller file.')),120000);
  signal?.addEventListener('abort',cancel,{once:true});
  worker.once('message',result=>finish(result.error?Error(result.error):null,result));
  worker.once('error',error=>finish(error));worker.once('exit',code=>{if(!settled)finish(Error('The image conversion stopped unexpectedly ('+code+')'));});
 });
}
async function convert({engines,input,output,kind,format,quality='standard',signal,onProgress=()=>{}}){
 options({kind,format,quality});
 if(kind==='image'){
  const png=output+'.png',movie=output+'.mp4';
  onProgress({phase:'Converting image',progress:null});
  try{
   const size=await image({engines,input,output:format==='heic'?png:output,format,quality,signal});
   if(format==='heic'){
    onProgress({phase:'Encoding HEIC image',progress:null});
    const filters=[];let w=size.width,h=size.height;
    const targetW=Math.max(16,Math.ceil(w/2)*2),targetH=Math.max(16,Math.ceil(h/2)*2);
    while(w<targetW||h<targetH){const nextW=Math.min(targetW,w*2),nextH=Math.min(targetH,h*2);filters.push('pad='+nextW+':'+nextH+':0:0','fillborders=right='+(nextW-w)+':bottom='+(nextH-h)+':mode=smear');w=nextW;h=nextH;}
    filters.push('scale=in_range=full:out_range=full:out_color_matrix=bt601');
    await run(binary(engines,'ffmpeg'),['-nostdin','-hide_banner','-loglevel','error','-protocol_whitelist','file,pipe','-format_whitelist','png_pipe','-i',png,
     '-vf',filters.join(','),'-frames:v','1','-c:v','libx265','-pix_fmt','yuv420p',
     '-x265-params','log-level=error:pools=1:frame-threads=1:repeat-headers=0','-crf',quality==='high'?'18':'24','-color_range','pc','-color_primaries','bt709','-color_trc','iec61966-2-1','-colorspace','smpte170m','-tag:v','hvc1','-f','mp4',movie],{signal,timeout:120000});
    if(signal?.aborted)throw Error('Conversion cancelled');
    fs.writeFileSync(output,require('./heic.cjs').fromMP4(fs.readFileSync(movie),size.width,size.height),{flag:'wx'});
   }
   return size;
  }finally{for(const file of [png,movie])await fs.promises.rm(file,{force:true}).catch(()=>{});}
 }
 onProgress({phase:'Reading media',progress:null});
 const info=await probe(engines,input,signal),type=kind==='audio'?'audio':'video';
 const stream=info.streams?.find(s=>s.codec_type===type&&!(type==='video'&&s.disposition?.attached_pic));
 if(!stream)throw Error('Please choose a file containing '+type);
 const duration=Number(info.format?.duration||stream.duration);
 const bitrate=quality==='high'?'256k':'192k';
 const audio={
  mp3:['libmp3lame','mp3'],wav:['pcm_s16le','wav'],flac:['flac','flac'],aac:['aac','adts'],
  ogg:['libvorbis','ogg'],m4a:['aac','ipod'],wma:['wmav2','asf'],opus:['libopus','opus']
 };
 const video={mp4:['libx264','aac','mp4'],mkv:['libx264','aac','matroska'],avi:['mpeg4','mp3','avi'],
  mov:['libx264','aac','mov'],webm:['libvpx-vp9','libopus','webm'],wmv:['wmv2','wmav2','asf'],mpeg:['mpeg2video','mp2','mpeg']};
 const args=['-nostdin','-hide_banner','-loglevel','error','-progress','pipe:1','-stats_period','0.25','-protocol_whitelist','file,pipe','-format_whitelist','mov,matroska,avi,asf,mpeg,mpegvideo,mp3,wav,flac,aac,ogg','-i',input];
 if(kind==='audio'){
  const [codec,mux]=audio[format];args.push('-map','0:a:0','-vn','-sn','-dn','-c:a',codec);
  if(!['wav','flac'].includes(format))args.push('-b:a',bitrate);
  // WMA supports up to stereo; Opus has a fixed supported output clock.
  if(format==='wma')args.push('-ac','2','-ar','44100');
  if(format==='opus')args.push('-ar','48000');
  args.push('-f',mux);
 }else{
  const [codec,sound,mux]=video[format];
  args.push('-map','0:'+stream.index,'-map','0:a:0?','-sn','-dn','-vf','scale=ceil(iw*sar/2)*2:ceil(ih/2)*2,setsar=1','-pix_fmt','yuv420p','-c:v',codec,'-threads','2');
  if(codec==='libx264')args.push('-preset','medium','-crf',quality==='high'?'18':'23');
  else if(codec==='libvpx-vp9')args.push('-crf',quality==='high'?'24':'32','-b:v','0','-deadline','good','-cpu-used','3');
  else args.push('-q:v',quality==='high'?'2':'4');
  args.push('-c:a',sound,'-b:a',sound==='mp2'?'192k':bitrate,'-ac','2','-ar',format==='webm'?'48000':'44100');
  if(format==='mpeg')args.push('-r','25');
  if(['mp4','mov'].includes(format))args.push('-movflags','+faststart');
  args.push('-f',mux);
 }
 args.push(output);
 onProgress({phase:'Converting '+kind,progress:0});
 await run(binary(engines,'ffmpeg'),args,{signal,onLine:line=>{
  if(line.startsWith('out_time_us=')){const seconds=Number(line.slice(12))/1000000;onProgress({phase:'Converting '+kind,progress:Number.isFinite(duration)&&duration>0&&Number.isFinite(seconds)?Math.max(0,Math.min(.99,seconds/duration)):null});}
 }});
 if(signal?.aborted)throw Error('Conversion cancelled');
 const result=await probe(engines,output,signal);
 if(!result.streams?.some(s=>s.codec_type===type))throw Error('The output did not contain the expected media');
 return {duration:Number(result.format?.duration)||0};
}
module.exports={formats,canonical,options,convert,probe,run,binary};

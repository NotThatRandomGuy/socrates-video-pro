'use strict';
const {parentPort,workerData:d}=require('node:worker_threads');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
 const m=require(path.join(d.engines,'magick.cjs'));
 await m.initializeImageMagick(fs.readFileSync(path.join(d.engines,'magick.wasm')));
 m.ResourceLimits.memory=256n*1024n*1024n;m.ResourceLimits.maxMemoryRequest=256n*1024n*1024n;
 m.ResourceLimits.width=16000n;m.ResourceLimits.height=16000n;m.ResourceLimits.listLength=128n;m.ResourceLimits.time=90n;
 // Decode only a recognized raster coder, never arbitrary ImageMagick pseudo paths.
 const formats={png:'Png',jpeg:'Jpeg',jpg:'Jpeg',webp:'WebP',bmp:'Bmp',tiff:'Tiff',tif:'Tiff',ico:'Ico',gif:'Gif',heic:'Heic',heif:'Heic'};
 const settings=new m.MagickReadSettings();settings.format=m.MagickFormat[formats[d.inputFormat]];
 settings.frameIndex=0;settings.frameCount=1;
 const bytes=fs.readFileSync(d.input),info=m.MagickImageInfo.create(bytes,settings);
 if(info.width*info.height>60000000)throw Error('Please use an image below 60 megapixels');
 m.ImageMagick.read(bytes,settings,image=>{
  if(image.width*image.height>60000000)throw Error('Please use an image below 60 megapixels');
  image.autoOrient();image.colorSpace=m.ColorSpace.sRGB;
  if(d.format==='ico'&&(image.width>256||image.height>256))image.resize(256,256);
  if(['jpeg','bmp','heic'].includes(d.format)){
   image.backgroundColor=m.MagickColors.White;image.alpha(m.AlphaAction.Remove);
  }
  image.quality=d.quality;
  const width=image.width,height=image.height;
  image.write(m.MagickFormat[formats[d.format==='heic'?'png':d.format]],bytes=>fs.writeFileSync(d.output,bytes,{flag:'wx'}));
  parentPort.postMessage({width,height});
 });
})().catch(error=>parentPort.postMessage({error:error.message}));

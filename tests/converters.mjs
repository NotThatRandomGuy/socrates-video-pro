import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url),E=require('../desktop/conversion-engine.cjs');
const root=fs.mkdtempSync(path.join(process.cwd(),'tests','.converter-test-')),engines=path.resolve('dist/converter');
let pairs=0;
try{
 const wav=path.join(root,'tone.wav'),video=path.join(root,'clip.mp4'),png=path.join(root,'picture.png');
 await E.run(E.binary(engines,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','sine=frequency=440:duration=0.15','-c:a','pcm_s16le',wav]);
 await E.run(E.binary(engines,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','color=c=red:s=32x24:r=25:d=0.2','-i',wav,'-c:v','libx264','-threads','1','-pix_fmt','yuv420p','-c:a','aac',video]);
 await E.run(E.binary(engines,'ffmpeg'),['-nostdin','-v','error','-f','lavfi','-i','color=c=red:s=32x24','-frames:v','1',png]);
 for(const [kind,base]of [['audio',wav],['video',video],['image',png]]){
  const sources={};
  for(const format of E.formats[kind]){
   const output=path.join(root,'source.'+format);
   await E.convert({engines,input:base,output,kind,format});
   assert(fs.statSync(output).size>0);sources[format]=output;
  }
  for(const [source,input]of Object.entries(sources))for(const format of E.formats[kind]){
   const output=path.join(root,'out-'+source+'.'+format);
   await E.convert({engines,input,output,kind,format});
   assert(fs.statSync(output).size>0);pairs++;
  }
  console.log('PASS '+kind+' conversion: every requested input → every requested output');
 }

 const m=require(path.join(engines,'magick.cjs'));await m.initializeImageMagick(fs.readFileSync(path.join(engines,'magick.wasm')));
 for(const [width,height]of [[17,19],[1,1]]){
  const tiny=path.join(root,'tiny-'+width+'.png'),heic=tiny+'.heic';
  m.ImageMagick.read('xc:red',image=>{const g=new m.MagickGeometry(width,height);g.ignoreAspectRatio=true;image.resize(g);image.write(m.MagickFormat.Png,b=>fs.writeFileSync(tiny,b));});
  await E.convert({engines,input:tiny,output:heic,kind:'image',format:'heic'});
  m.ImageMagick.read(fs.readFileSync(heic),image=>{
   assert.equal(image.width,width);assert.equal(image.height,height);
   image.getPixels(pixels=>{const rgb=pixels.getPixel(0,0);assert(rgb[0]>240&&rgb[1]<15&&rgb[2]<15,'HEIC retains red pixels and matching range metadata');});
  });
 }
 const silent=path.join(root,'silent.mp4'),silentOut=path.join(root,'silent-out.webm'),wide=path.join(root,'wide.mp4'),wideOut=path.join(root,'wide-out.mov');
 await E.run(E.binary(engines,'ffmpeg'),['-v','error','-f','lavfi','-i','color=c=blue:s=32x24:d=0.2','-an','-c:v','libx264',silent]);
 await E.convert({engines,input:silent,output:silentOut,kind:'video',format:'webm'});
 assert((await E.probe(engines,silentOut)).streams.some(s=>s.codec_type==='video'));
 await E.run(E.binary(engines,'ffmpeg'),['-v','error','-i',silent,'-vf','setsar=2','-c:v','libx264',wide]);
 await E.convert({engines,input:wide,output:wideOut,kind:'video',format:'mov'});
 const stream=(await E.probe(engines,wideOut)).streams.find(s=>s.codec_type==='video');
 assert.equal(stream.width,64);assert.equal(stream.height,24);assert.equal(stream.sample_aspect_ratio,'1:1');
 console.log('PASS tiny and odd HEIC dimensions, decoded colors, silent video and anamorphic display proportions');
 const ac=new AbortController();ac.abort();
 await assert.rejects(E.convert({engines,input:video,output:path.join(root,'cancel.mp4'),kind:'video',format:'mp4',signal:ac.signal}),/cancelled/);
 const damaged=path.join(root,'broken.mp4');fs.writeFileSync(damaged,'broken');
 await assert.rejects(E.convert({engines,input:damaged,output:path.join(root,'invalid.mp4'),kind:'video',format:'mp4'}));
 assert.throws(()=>E.options({kind:'__proto__',format:'exe'}));
 assert.throws(()=>E.options({kind:'audio',format:'../../test'}));
 assert.throws(()=>require('../desktop/heic.cjs').fromMP4(Buffer.from('broken'),1,1));
 console.log('PASS '+pairs+' conversion pairs; cancelled, damaged and invalid requests are rejected');
}finally{
 if(path.dirname(root)!==path.join(process.cwd(),'tests')||!path.basename(root).startsWith('.converter-test-'))throw Error('Unsafe test folder');
 fs.rmSync(root,{recursive:true,force:true,maxRetries:4});
}

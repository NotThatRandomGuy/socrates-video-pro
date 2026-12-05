'use strict';
// Single-image HEIF container. The HEVC encoder configuration and length-prefixed
// sample come from our own one-frame MP4; no input-container offsets are trusted.
const u16=n=>{const b=Buffer.alloc(2);b.writeUInt16BE(n);return b;};
const u32=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n>>>0);return b;};
const box=(type,...parts)=>{const body=Buffer.concat(parts);return Buffer.concat([u32(body.length+8),Buffer.from(type),body]);};
const full=(type,version,flags,...parts)=>box(type,Buffer.from([version,flags>>16,flags>>8,flags]),...parts);
function boxes(data,start=0,end=data.length){
 const out=[];
 while(start<end){
  if(start+8>end)throw Error('Incomplete HEVC container');
  let size=data.readUInt32BE(start),header=8;
  if(size===1){if(start+16>end)throw Error('Incomplete HEVC box');size=Number(data.readBigUInt64BE(start+8));header=16;}
  if(!size)size=end-start;
  if(!Number.isSafeInteger(size)||size<header||start+size>end)throw Error('Invalid HEVC box size');
  out.push({type:data.toString('ascii',start+4,start+8),start:start+header,end:start+size});
  start+=size;
 }
 return out;
}
function fromMP4(data,width,height){
 const roots=boxes(data),mdat=roots.find(b=>b.type==='mdat');
 let config;
 function walk(start,end){
  for(const b of boxes(data,start,end)){
   if(b.type==='hvcC')config=data.subarray(b.start,b.end);
   else if(['moov','trak','mdia','minf','stbl'].includes(b.type))walk(b.start,b.end);
   else if(b.type==='stsd')walk(b.start+8,b.end);
   else if(['hvc1','hev1'].includes(b.type))walk(b.start+78,b.end);
  }
 }
 walk(0,data.length);
 if(!config||!mdat||mdat.end===mdat.start)throw Error('The HEVC encoder did not produce an image');
 const encodedWidth=Math.max(16,Math.ceil(width/2)*2),encodedHeight=Math.max(16,Math.ceil(height/2)*2);
 const props=[box('hvcC',config),full('ispe',0,0,u32(encodedWidth),u32(encodedHeight)),full('pixi',0,0,Buffer.from([3,8,8,8])),
  box('colr',Buffer.from('nclx'),u16(1),u16(13),u16(6),Buffer.from([128]))];
 if(width!==encodedWidth||height!==encodedHeight)props.push(box('clap',u32(width),u32(1),u32(height),u32(1),u32(width-encodedWidth),u32(2),u32(height-encodedHeight),u32(2)));
 const iprp=box('iprp',box('ipco',...props),full('ipma',0,0,u32(1),u16(1),Buffer.from([props.length,...props.map((_,i)=>(i+1)|(i===0?128:0))])));
 const ftyp=box('ftyp',Buffer.from('heic'),u32(0),Buffer.from('mif1heic'));
 const makeMeta=offset=>full('meta',0,0,
  full('hdlr',0,0,u32(0),Buffer.from('pict'),Buffer.alloc(12),Buffer.from('Socrates image\0')),
  full('pitm',0,0,u16(1)),
  full('iloc',0,0,Buffer.from([0x44,0]),u16(1),u16(1),u16(0),u16(1),u32(offset),u32(mdat.end-mdat.start)),
  full('iinf',0,0,u16(1),full('infe',2,0,u16(1),u16(0),Buffer.from('hvc1'),Buffer.from('Primary\0'))),iprp);
 const meta=makeMeta(0);
 return Buffer.concat([ftyp,makeMeta(ftyp.length+meta.length+8),box('mdat',data.subarray(mdat.start,mdat.end))]);
}
module.exports={fromMP4,boxes};

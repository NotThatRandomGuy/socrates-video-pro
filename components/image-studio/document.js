/* Layered image document, validation and compositor. All artwork is local. */
'use strict';
const ImageDocument = (() => {
  const blends = ['source-over','multiply','screen','overlay','darken','lighten','difference','soft-light','hard-light','color','luminosity'];
  const ranges = {brightness:[-100,100],contrast:[-100,100],saturation:[-100,200],exposure:[-4,4],black:[0,250],white:[5,255],curve:[-100,100],curveShadows:[-100,100],curveHighlights:[-100,100],blur:[0,30],sharpen:[0,5],glow:[0,32],distortion:[0,40],noise:[0,80],shadow:[0,40]};
  const defaults = Object.fromEntries(Object.keys(ranges).map(k=>[k,k==='white'?255:0]));
  const identity = [1,0,0,1,0,0];
  const images = new Map(), fonts = new Map();
  function size(w,h) {
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||w>8192||h>8192||w*h>12000000)throw Error('Choose dimensions up to 8,192 pixels per side and 12 megapixels in total.');
  }
  function canvas(w,h) {size(w,h);const c=document.createElement('canvas');c.width=w;c.height=h;return c;}
  function layer(type,w,h,name) {
    return {id:U.uid('layer'),name,type,w,h,visible:true,locked:false,opacity:1,blend:'source-over',matrix:[...identity],clip:false,mask:null,pixels:null,adjust:{...defaults},
      ...(type==='group'?{children:[]}:{}),...(type==='text'?{text:'Your text',font:'sans-serif',fontSize:64,color:'#ffffff',outline:0,outlineColor:'#000000',textShadow:0}: {})};
  }
  function create(w,h,name='Untitled image') {size(w,h);return {format:'SocratesImageStudio',version:1,name,width:w,height:h,fonts:[],layers:[layer('raster',w,h,'Layer 1')]};}
  function entries(doc) {return doc.layers.flatMap(l=>l.type==='group'?[l,...l.children]:[l]);}
  function parent(doc,id){return doc.layers.find(g=>g.type==='group'&&g.children.some(l=>l.id===id));}
  function locked(doc,l){return l.locked||!!parent(doc,l.id)?.locked;}
  function numeric(v,min,max){if(!Number.isFinite(v)||v<min||v>max)throw Error('Invalid image project setting');}
  function pngDimensions(data) {
    if(typeof data!=='string'||!data.startsWith('data:image/png;base64,iVBORw0KGgo')||data.length>128*1024*1024)throw Error('Invalid embedded PNG');
    const bytes=Uint8Array.from(atob(data.slice(22,54)),c=>c.charCodeAt(0));
    const header=new DataView(bytes.buffer);const w=header.getUint32(16),h=header.getUint32(20);size(w,h);return [w,h];
  }
  function validate(doc) {
    if(doc?.format!=='SocratesImageStudio'||doc.version!==1||typeof doc.name!=='string'||!Array.isArray(doc.layers)||!doc.layers.length||!Array.isArray(doc.fonts)||doc.fonts.length>16)throw Error('This file is not a supported Image Studio project.');
    size(doc.width,doc.height);
    const ids=new Set();let pixels=0,bytes=0;
    for(const font of doc.fonts){
      if(!/^StudioFont_[a-zA-Z0-9_]+$/.test(font.id)||ids.has(font.id)||typeof font.name!=='string'||typeof font.data!=='string'||!font.data.startsWith('data:application/octet-stream;base64,')||font.data.length>12e6)throw Error('Invalid embedded font');
      ids.add(font.id);bytes+=font.data.length;
    }
    const list=entries(doc);
    if(list.length>64)throw Error('An image project can contain up to 64 layers and groups.');
    for(const l of list){
      if(!l||typeof l.id!=='string'||!l.id||ids.has(l.id)||typeof l.name!=='string'||!['raster','text','group'].includes(l.type)||!blends.includes(l.blend))throw Error('Invalid or duplicate image layer');
      ids.add(l.id);size(l.w,l.h);numeric(l.opacity,0,1);
      for(const k of ['locked','visible','clip'])if(typeof l[k]!=='boolean')throw Error('Invalid layer option');
      if(!Array.isArray(l.matrix)||l.matrix.length!==6)throw Error('Invalid layer transform');
      l.matrix.forEach(v=>numeric(v,-1e9,1e9));
      if(Math.abs(l.matrix[0]*l.matrix[3]-l.matrix[1]*l.matrix[2])<1e-12)throw Error('Invalid layer scale');
      if(l.type!=='raster'&&l.pixels!==null || l.type==='group'&&l.mask!==null)throw Error('Unsupported layer pixel data');
      if(l.type==='group'&&(!Array.isArray(l.children)||!doc.layers.includes(l)||l.children.some(c=>c?.type==='group')))throw Error('Invalid layer group');
      for(const k of ['mask','pixels'])if(l[k]!==null){const [w,h]=pngDimensions(l[k]);if(w!==l.w||h!==l.h)throw Error('Layer dimensions do not match its embedded pixels');pixels+=w*h;bytes+=l[k].length;}
      for(const [k,[min,max]]of Object.entries(ranges))numeric(l.adjust?.[k],min,max);
      if(l.adjust.white<=l.adjust.black)throw Error('White level must be higher than black level.');
      if(l.type==='text'){
        if(typeof l.text!=='string'||l.text.length>16000||typeof l.font!=='string'||l.font.length>160||![l.color,l.outlineColor].every(v=>/^#[0-9a-f]{6}$/i.test(v)))throw Error('Invalid text layer');
        numeric(l.fontSize,1,2000);numeric(l.outline,0,50);numeric(l.textShadow,0,80);
      }
    }
    if(pixels>60e6||bytes>125e6)throw Error('This project exceeds the embedded artwork limit. Use smaller layers or images.');
    return doc;
  }
  async function prepare(doc){
    validate(doc);
    const needed=new Set();
    for(const l of entries(doc))for(const key of ['pixels','mask'])if(l[key])needed.add(l[key]);
    for(const src of needed)if(!images.has(src)){const img=new Image();img.src=src;await img.decode();images.set(src,img);}
    for(const f of doc.fonts)if(!fonts.has(f.data)){
      const face=new FontFace(f.id,'url('+f.data+')');await face.load();document.fonts.add(face);fonts.set(f.data,face);
    }
  }
  function prune(doc){
    const keep=new Set(entries(doc).flatMap(l=>[l.pixels,l.mask]));
    for(const k of images.keys())if(!keep.has(k))images.delete(k);
    for(const [data,face]of fonts)if(!doc.fonts.some(f=>f.data===data)){document.fonts.delete(face);fonts.delete(data);}
  }
  function store(c){const src=c.toDataURL('image/png');if(!src.startsWith('data:image/png;'))throw Error('Could not encode layer pixels');images.set(src,c);return src;}
  function raw(l){
    const c=canvas(l.w,l.h),ctx=c.getContext('2d');
    if(l.type==='text'){
      ctx.font=l.fontSize+'px "'+l.font.replace(/["\\]/g,'')+'"';
      if(['sans-serif','serif','monospace'].includes(l.font))ctx.font=l.fontSize+'px '+l.font;
      ctx.textBaseline='top';ctx.fillStyle=l.color;ctx.strokeStyle=l.outlineColor;ctx.lineWidth=l.outline*2;ctx.lineJoin='round';
      ctx.shadowColor='rgba(0,0,0,.8)';ctx.shadowBlur=l.textShadow;ctx.shadowOffsetY=l.textShadow/3;
      l.text.split('\n').forEach((line,i)=>{const y=l.outline+i*l.fontSize*1.2;if(l.outline)ctx.strokeText(line,l.outline,y);ctx.fillText(line,l.outline,y);});
    }else if(l.pixels)ctx.drawImage(images.get(l.pixels),0,0);
    return c;
  }
  function pointEffects(c,a){
    if(!a.sharpen&&!a.distortion&&!a.noise&&!a.curve&&!a.curveShadows&&!a.curveHighlights&&!a.exposure&&!a.black&&a.white===255)return;
    const ctx=c.getContext('2d'),data=ctx.getImageData(0,0,c.width,c.height),out=data.data;
    const src=a.distortion||a.sharpen?out.slice():out,w=c.width,h=c.height,table=new Uint8ClampedArray(256);
    const control=[0,a.curveShadows/200,a.curve/200,a.curveHighlights/200,0];
    for(let i=0;i<256;i++){
      const t=U.clamp((i*2**a.exposure-a.black)/(a.white-a.black),0,1);
      // Interpolate user control points at the shadows, midtones and highlights.
      const at=t*4,segment=Math.min(3,Math.floor(at)),f=at-segment;
      const offset=control[segment]+(control[segment+1]-control[segment])*f;
      table[i]=255*U.clamp(t+offset,0,1);
    }
    for(let y=0;y<h;y++){
      const shift=Math.round(a.distortion*Math.sin(y/18));
      for(let x=0;x<w;x++){
        const sx=U.clamp(x+shift,0,w-1),p=4*(y*w+sx),i=4*(y*w+x);
        const noise=a.noise*((((Math.imul(x+1,73856093)^Math.imul(y+1,19349663))>>>0)%1024)/1023-.5);
        for(let k=0;k<3;k++){
          let v=src[p+k];
          if(a.sharpen)v+=a.sharpen*(v-(src[4*(y*w+Math.max(0,sx-1))+k]+src[4*(y*w+Math.min(w-1,sx+1))+k]+src[4*(Math.max(0,y-1)*w+sx)+k]+src[4*(Math.min(h-1,y+1)*w+sx)+k])/4);
          out[i+k]=table[U.clamp(Math.round(v),0,255)]+noise;
        }
        out[i+3]=src[p+3];
      }
    }
    ctx.putImageData(data,0,0);
  }
  function render(doc){
    function stack(layers){
      const c=canvas(doc.width,doc.height),ctx=c.getContext('2d');let previous=null;
      for(const l of layers){
        if(!l.visible){if(previous)previous.width=1;previous=null;continue;}
        const group=l.type==='group',source=group?stack(l.children):raw(l);
        pointEffects(source,l.adjust);
        const rendered=canvas(doc.width,doc.height),p=rendered.getContext('2d'),a=l.adjust;
        if(l.mask){const m=source.getContext('2d');m.globalCompositeOperation='destination-in';m.drawImage(images.get(l.mask),0,0);m.globalCompositeOperation='source-over';}
        if(!group)p.setTransform(...l.matrix);
        const filters=[];
        if(a.brightness)filters.push('brightness('+(100+a.brightness)+'%)');
        if(a.contrast)filters.push('contrast('+(100+a.contrast)+'%)');
        if(a.saturation)filters.push('saturate('+(100+a.saturation)+'%)');
        if(a.blur)filters.push('blur('+a.blur+'px)');
        if(a.glow)filters.push('drop-shadow(0 0 '+a.glow+'px white)');
        if(a.shadow)filters.push('drop-shadow('+a.shadow/2+'px '+a.shadow/2+'px '+a.shadow+'px black)');
        p.filter=filters.join(' ')||'none';p.globalAlpha=l.opacity;p.drawImage(source,0,0);source.width=1;
        p.resetTransform();p.globalAlpha=1;p.filter='none';
        if(l.clip){if(previous){p.globalCompositeOperation='destination-in';p.drawImage(previous,0,0);}else p.clearRect(0,0,rendered.width,rendered.height);}
        ctx.globalCompositeOperation=l.blend;ctx.drawImage(rendered,0,0);if(previous)previous.width=1;previous=rendered;
      }
      if(previous)previous.width=1;
      return c;
    }
    return stack(doc.layers);
  }
  function transform(doc,matrix,w,h){
    size(w,h);
    for(const l of entries(doc))if(l.type!=='group'){
      const m=matrix.multiply(new DOMMatrix(l.matrix));l.matrix=[m.a,m.b,m.c,m.d,m.e,m.f];
    }
    doc.width=w;doc.height=h;
  }
  return {create,canvas,layer,entries,parent,locked,validate,prepare,prune,store,raw,render,transform,images,blends,ranges,size};
})();

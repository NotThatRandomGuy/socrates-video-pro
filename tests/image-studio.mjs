import fs from 'node:fs';
import {launch} from './harness.mjs';
const source=['document','painting','studio'].map(f=>fs.readFileSync('components/image-studio/'+f+'.js','utf8')).join('\n');
const {evalJs,check:runCheck,send,errors,results,done}=await launch({initialScript:`
 let enabled=false;
 window.desktopImageStudio={info:async()=>({enabled,decided:true}),set:async v=>({enabled:enabled=v,decided:true}),source:async()=>${JSON.stringify(source)},save:async v=>{window.savedImage=v.text;return true;}};
 window.desktopConverter={info:async()=>({formats:{image:['png','heic']}}),status:async()=>({busy:false}),start:async v=>{window.imageOutput=v;return {name:'Example.heic'};}};
`});
async function check(name,expression){await runCheck(name,expression);const result=results.at(-1)[1];if(result!=='PASS')throw Error(name+' '+result);}
try{
 await check('only the front dialog responds to Escape',`(async()=>{
   const one=UI.modal('First dialog',U.el('p',{},'First')),two=UI.modal('Second dialog',U.el('p',{},'Second'));
   document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await two;
   const remaining=document.querySelectorAll('.modal-back').length;document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));await one;return remaining===1;
 })()`);
 await check('splash shows image editing only after installation',`(async()=>{
   Startup.show();const absent=!document.querySelector('.studio-switch');Startup.close();
   await Components.setImage(true);Startup.show();document.querySelector('.studio-switch button:last-child').click();
   const valid=document.querySelector('.welcome-actions').textContent.includes('Open Image Studio Project');Startup.close();return absent&&valid;
 })()`);
 await evalJs(`
   window.D=ImageDocument;window.P=ImagePainting;
   window.pixel=(c,x,y)=>Array.from(c.getContext('2d').getImageData(x,y,1,1).data);
   window.makeArt=()=>{const c=D.canvas(32,24),ctx=c.getContext('2d');ctx.fillStyle='#ff0000';ctx.fillRect(0,0,16,24);ctx.fillStyle='#0000ff';ctx.fillRect(16,0,16,24);return c;};
   window.waitImage=async()=>{const end=Date.now()+5000;while(document.querySelector('#imageStudio[aria-busy=true]')){if(Date.now()>end)throw Error('Image command took too long');await U.sleep(15);}};
   window.clickImage=async label=>{const b=[...document.querySelectorAll('#imageStudio button')].find(b=>b.textContent===label);if(!b)throw Error('Missing '+label);b.click();await waitImage();};
   window.artFile=async()=>new File([await (await fetch(makeArt().toDataURL())).blob()],'Shared.png',{type:'image/png'});
 `);
 await check('wand stays contiguous; feathered lasso and ellipse preserve partial coverage',`(()=>{
   const c=makeArt(),ctx=c.getContext('2d');ctx.fillStyle='red';ctx.fillRect(24,0,3,24);
   const mask=P.selection(c,'Magic wand',[[1,1]],0,0),soft=P.selection(c,'Ellipse select',[[3,3],[20,20]],2,0),lasso=P.selection(c,'Lasso',[[1,1],[15,1],[1,15]],0,0);
   return P.bounds(mask).w===16&&pixel(mask,25,5)[3]===0&&pixel(soft,4,8)[3]>0&&pixel(soft,4,8)[3]<255&&pixel(lasso,4,4)[3]===255;
 })()`);
 await check('paint, erase, gradient and retouch respect the selection',`(()=>{
   const c=makeArt(),opts={color:'#00ff00',second:'#ffffff',size:7,anchor:[3,8]},mask=P.selection(c,'Rectangle select',[[0,0],[23,24]],0,0);
   for(const tool of ['Brush','Eraser','Pencil','Gradient','Rectangle','Ellipse','Clone stamp','Healing brush','Blemish removal']){
     const l=D.layer('raster',32,24,'Photo');l.pixels=D.store(c);
     const stroke=P.marks(c,tool,[[18,8],[26,14]],opts,mask);P.apply(l,stroke,tool==='Eraser');
     if(!P.bounds(stroke).w||pixel(D.raw(l),29,9).join()!=='0,0,255,255')return false;
     if(tool==='Clone stamp'&&pixel(D.raw(l),18,8)[0]<200)return false;
   }return true;
 })()`);
 await check('groups, layer opacity, clipping, masks and non-destructive effects compose pixels',`(async()=>{
   const d=D.create(32,24),base=d.layers[0];base.pixels=D.store(makeArt());
   const group=D.layer('group',32,24,'Group'),fill=D.layer('raster',32,24,'Fill');
   fill.pixels=base.pixels;P.maskLayer(fill,P.selection(makeArt(),'Rectangle select',[[0,0],[8,24]],0,0));group.children.push(fill);group.opacity=.5;d.layers=[group];
   const first=D.render(d);if(pixel(first,4,6)[3]!==128||pixel(first,20,6)[3]!==0)return false;
   const over=D.layer('raster',32,24,'Clipped');over.pixels=base.pixels;over.clip=true;over.blend='screen';d.layers.push(over);
   for(const k of Object.keys(D.ranges))if(k!=='white')over.adjust[k]=1;
   await D.prepare(JSON.parse(JSON.stringify(d)));
   return pixel(D.render(d),20,12)[3]===0&&over.pixels===base.pixels;
 })()`);
 await check('crop and resize keep source pixels, rotated masks and group lock state',`(async()=>{
   const d=D.create(32,24),l=d.layers[0];l.pixels=D.store(makeArt());const original=l.pixels;
   const group=D.layer('group',32,24,'Group');group.children=[l];group.locked=true;d.layers=[group];
   P.maskLayer(l,P.selection(makeArt(),'Rectangle select',[[8,0],[24,24]],0,0));
   D.transform(d,new DOMMatrix().translate(-8,0),16,24);D.transform(d,new DOMMatrix().scale(2,1),32,24);
   D.transform(d,new DOMMatrix().translate(24,0).rotate(90),24,32);
   const rendered=D.render(d);return D.locked(d,l)&&l.pixels===original&&pixel(rendered,12,3)[0]===255&&pixel(rendered,12,28)[2]===255;
 })()`);
 await check('standalone photo opens without changing the video project',`(async()=>{
   window.videoBefore=JSON.stringify(state.project);const file=await artFile(),pick=U.pickFiles;U.pickFiles=async()=>[file];
   try{return await ImageStudio.open('file')&&JSON.stringify(state.project)===videoBefore&&document.querySelector('.is-paper').clientWidth>0;}
   finally{U.pickFiles=pick;}
 })()`);
 const bounds=await evalJs("(()=>{const r=document.querySelector('.is-paper').getBoundingClientRect();return {x:r.x+r.width/4,y:r.y+r.height/2,w:r.width};})()");
 for(const [type,dx] of [['mousePressed',0],['mouseMoved',bounds.w/3],['mouseReleased',bounds.w/3]])await send('Input.dispatchMouseEvent',{type,x:bounds.x+dx,y:bounds.y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
 await check('canvas stroke, undo, redo, rotate and editable text survive a layered save',`(async()=>{
   if(!ImageStudio.dirty)return false;await clickImage('Undo');if(ImageStudio.dirty)return false;await clickImage('Redo');await clickImage('Rotate 90°');await clickImage('+ Text');
   const t=document.querySelector('#imageStudio textarea');t.value='Editable title';t.dispatchEvent(new Event('change'));await U.sleep(20);
   await clickImage('Save layers…');const saved=JSON.parse(savedImage);return saved.width===24&&saved.height===32&&saved.layers[1].text==='Editable title'&&!ImageStudio.dirty || [saved.width,saved.height,saved.layers[1]?.text,ImageStudio.dirty];
 })()`);
 await check('locked layer rejects edits and video shortcuts stay inside the image workspace',`(async()=>{
   await clickImage('Lock');await clickImage('Delete');document.dispatchEvent(new KeyboardEvent('keydown',{key:'s',bubbles:true}));await clickImage('Save layers…');
   return JSON.parse(savedImage).layers[1].locked&&JSON.stringify(state.project)===videoBefore;
 })()`);
 await check('reopening a project reproduces the composite and exports its pixels to the converter',`(async()=>{
   const original=document.querySelector('.is-paper canvas').toDataURL();await ImageStudio.leave();
   const pick=U.pickFiles;U.pickFiles=async()=>[new File([savedImage],'Layered.svi')];try{await ImageStudio.open('open');}finally{U.pickFiles=pick;}
   const output=document.querySelector('[aria-label="Export format"]');output.value='heic';output.dispatchEvent(new Event('change'));await U.sleep(10);await clickImage('Export image…');
   return original===document.querySelector('.is-paper canvas').toDataURL()&&imageOutput.format==='heic'&&imageOutput.artwork[0]===137&&await ImageStudio.leave();
 })()`);
 await check('damaged documents fail before replacing artwork',`(async()=>{
   const d=JSON.parse(savedImage);d.layers[0].pixels='data:image/png;base64,broken';try{await D.prepare(d);return false;}catch{}
   const invalid=JSON.parse(savedImage);invalid.layers.push(invalid.layers[0]);try{D.validate(invalid);return false;}catch{}
   return !ImageStudio.active&&JSON.stringify(state.project)===videoBefore || [ImageStudio.active,JSON.stringify(state.project)===videoBefore];
 })()`);
 await check('timeline edit preserves source bytes, sibling clip, timing and undo',`(async()=>{
   const [m]=await Media.importFiles([await artFile()]);const c=await Cmd.addMedia(m.id,{start:1}),other=await Cmd.addMedia(m.id,{start:8});
   const before=JSON.stringify(c),sourceBytes=await m.file.arrayBuffer();UI.clipContextMenu(10,10,c);
   const item=[...document.querySelectorAll('.ctx-menu .item')].find(e=>e.textContent.includes('Edit in Image Studio'));item.click();for(let n=0;n<200&&!ImageStudio.active;n++)await U.sleep(10);
   await clickImage('Flip horizontally');await clickImage('Apply to clip');if(ImageStudio.active||other.mediaId!==m.id||c.mediaId===m.id||JSON.stringify({...c,mediaId:m.id})!==before)return false;
   const id=c.mediaId;window.returnedId=id;window.returnedClip=c.id;
   const image=findMedia(id);if(!image.studioPNG||pixel((()=>{const c=D.canvas(32,24);c.getContext('2d').drawImage(image.el,0,0);return c;})(),1,1)[2]!==255)return false;
   History.undo();if(findClip(c.id).mediaId!==m.id)return false;History.redo();
   return findClip(c.id).mediaId===id&&new Uint8Array(await m.file.arrayBuffer()).every((v,i)=>v===new Uint8Array(sourceBytes)[i]);
 })()`);
 await check('base-only editor reopens embedded edited copies after cache removal',`(async()=>{
   const data=Project.serialize();await Components.setImage(false);Media.remove(returnedId);await Project.load(JSON.parse(JSON.stringify(data)));
   const m=findMedia(returnedId);return !Components.imageEnabled&&!!m?.studioProject&&!!m?.file&&!m.missing&&findClip(returnedClip).mediaId===m.id&&m.width===32&&m.height===24;
 })()`);
 await check('editable layers reopen from the returned clip, and cancelling keeps its previous version',`(async()=>{
   await Components.setImage(true);const c=findClip(returnedClip),m=findMedia(c.mediaId);
   await ImageStudio.editClip(c);await clickImage('+ Text');if(!ImageStudio.dirty)return false;
   const close=ImageStudio.leave();document.querySelector('.modal-foot .primary').click();await close;
   return !ImageStudio.active&&c.mediaId===m.id&&m.studioProject.layers.length===1;
 })()`);
 for(const [name,result]of results)console.log(result+': '+name);
 console.log('Console errors:',errors.length?errors:'(none)');
 if(results.some(([,r])=>r!=='PASS')||errors.length)process.exitCode=1;
}finally{await done();}

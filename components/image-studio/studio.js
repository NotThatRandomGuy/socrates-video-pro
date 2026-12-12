'use strict';
window.ImageStudio = (() => {
  const D=ImageDocument,P=ImagePainting,el=U.el;
  const tools={
    Select:['Move layer','Rectangle select','Ellipse select','Lasso','Magic wand'],
    Draw:['Brush','Pencil','Eraser','Rectangle','Ellipse','Gradient'],
    Retouch:['Clone stamp','Healing brush','Blemish removal']
  };
  const settings={tool:'Brush',color:'#4288ff',second:'#ffffff',size:22,feather:0,tolerance:24,anchor:null};
  let doc,saved,selected,sourceClip,root,stage,surface,overlay,inspector,layerList,title,status,undoButton,redoButton,selection,gesture;
  let undo=[],redo=[],busy=false,opening=false,exporting=false,exportFormat='png',previewFrame=0;
  const current=()=>D.entries(doc).find(l=>l.id===selected);
  function error(e){UI.toast(e.message||String(e),6500);}
  function act(fn){return async()=>{if(busy||gesture)return;busy=true;root?.setAttribute('aria-busy','true');try{await fn();}catch(e){error(e);}finally{busy=false;root?.setAttribute('aria-busy','false');}};}
  function button(text,fn,attrs={}){return el('button',{...attrs,onclick:act(fn)},text);}
  function options(list,value,onchange,label){
    const control=el('select',{'aria-label':label},list.map(v=>{
      const [id,text]=Array.isArray(v)?v:[v,v];return el('option',{value:id,selected:id===value},text);
    }));
    control.onchange=act(()=>onchange(control.value));return control;
  }
  function field(name,control){return el('label',{class:'is-field'},el('span',{},name),control);}
  function number(name,value,min,max,step,fn){
    const input=el('input',{type:'number',value,min,max,step,'aria-label':name});
    input.onchange=act(async()=>{if(!input.checkValidity()||!Number.isFinite(input.valueAsNumber)){input.value=value;throw Error('Choose a valid '+name.toLowerCase()+'.');}await fn(input.valueAsNumber);});return field(name,input);
  }
  function color(name,value,fn){const input=el('input',{type:'color',value,'aria-label':name});input.onchange=act(()=>fn(input.value));return field(name,input);}
  function section(label,contents,open=false){return el('details',{open},el('summary',{},label),el('div',{class:'is-fields'},contents));}
  function editable(l=current()){
    if(!l||D.locked(doc,l))throw Error('Unlock the layer and its group to edit it.');
    return l;
  }
  const locate=(d,id)=>D.entries(d).find(l=>l.id===id);
  function edit(change,{clearSelection=false}={}){
    const next=structuredClone(doc);const focus=change(next,locate(next,selected));
    let rendered;
    try{D.validate(next);rendered=D.render(next);}catch(error){D.prune(doc);throw error;}
    undo.push(doc);trimHistory(undo);redo=[];doc=next;
    if(typeof focus==='string')selected=focus;
    if(!current())selected=D.entries(doc).at(-1).id;
    if(clearSelection)selection=null;
    D.prune(doc);refresh(rendered);
  }
  function trimHistory(history){
    const assets=new Set();let bytes=0;
    for(let i=history.length-1;i>=0;i--){
      const d=history[i];
      for(const data of [...D.entries(d).flatMap(l=>[l.mask,l.pixels]),...d.fonts.map(f=>f.data)])if(data&&!assets.has(data)){assets.add(data);bytes+=data.length;}
      if(i<history.length-24||bytes>192*1024*1024){history.splice(0,i+1);break;}
    }
  }
  async function history(from,to){
    if(!from.length)return;
    const next=from.at(-1);await D.prepare(next);const img=D.render(next);
    to.push(doc);trimHistory(to);from.pop();doc=next;selection=null;
    if(!current())selected=D.entries(doc).at(-1).id;
    D.prune(doc);refresh(img);
  }
  function patch(key,value){editable();edit((_,l)=>{l[key]=value;});}
  function adjust(key,value){editable();edit((_,l)=>{l.adjust[key]=value;});}
  function dimensions(title,w,h){
    const width=el('input',{type:'number',value:w,min:1,max:8192}),height=el('input',{type:'number',value:h,min:1,max:8192});
    return UI.modal(title,el('div',{class:'is-fields'},field('Width in pixels',width),field('Height in pixels',height)),[{label:'Cancel'},{label:'Apply',primary:true}]).then(ok=>{if(!ok)return null;const size=[width.valueAsNumber,height.valueAsNumber];D.size(...size);return size;});
  }
  async function photo(file){
    if(!file||file.size>128*1024*1024)throw Error('Choose an image smaller than 128 MB.');
    const url=URL.createObjectURL(file);
    try{const img=new Image();img.src=url;await img.decode();D.size(img.naturalWidth,img.naturalHeight);
      const c=D.canvas(img.naturalWidth,img.naturalHeight);c.getContext('2d').drawImage(img,0,0);
      const l=D.layer('raster',c.width,c.height,file.name);l.pixels=D.store(c);return l;
    }finally{URL.revokeObjectURL(url);}
  }
  async function start(kind,clip){
    if(root||opening||!Components.imageEnabled)return false;
    if(state.exporting||Recorder.recording)throw Error('Finish recording or exporting before opening Image Studio.');
    opening=true;
    try{
      let next;
      if(kind==='new'){
        const dims=await dimensions('Create layered image',1280,720);if(!dims)return false;next=D.create(...dims);
      }else if(kind==='open'){
        const [f]=await U.pickFiles('.svi',false);if(!f)return false;
        if(f.size>128*1024*1024)throw Error('This project exceeds the 128 MB limit.');
        next=JSON.parse((await f.text()).replace(/^\uFEFF/,''));await D.prepare(next);
      }else if(clip && findMedia(clip.mediaId)?.studioProject){
        next=structuredClone(findMedia(clip.mediaId).studioProject);await D.prepare(next);
      }else{
        const file=clip?findMedia(clip.mediaId)?.file:(await U.pickFiles('image/png,image/jpeg,image/webp,image/gif,image/bmp,image/x-icon,image/avif',false))[0];
        if(!file)return false;
        const l=await photo(file);next=D.create(l.w,l.h,file.name.replace(/\.[^.]+$/,''));next.layers=[l];
      }
      D.validate(next);const img=D.render(next);
      Player.pause();doc=next;saved=next;selected=D.entries(doc).at(-1).id;sourceClip=clip?{project:state.project,clipId:clip.id,mediaId:clip.mediaId}:null;
      undo=[];redo=[];selection=null;settings.anchor=null;
      mount();refresh(img);root.focus();return true;
    }finally{opening=false;if(!root)D.prune({layers:[],fonts:[]});}
  }
  async function save(){
    const text=JSON.stringify(D.validate(doc));
    if(await desktopImageStudio.save({name:doc.name,text})){saved=doc;header();UI.toast('Layered image project saved.');}
  }
  async function leave(){
    if(!root)return true;
    if(exporting||gesture)return false;
    if(doc!==saved&&!await UI.confirm('Leave Image Studio?', 'Your layered image has unsaved edits. Save a project to keep the layers.', 'Discard image edits'))return false;
    close();return true;
  }
  function close(){
    cancelAnimationFrame(previewFrame);root.remove();root=null;
    document.body.classList.remove('image-editing');
    doc=saved=sourceClip=selection=gesture=surface=overlay=stage=inspector=layerList=null;undo=[];redo=[];
    D.prune({layers:[],fonts:[]});Preview.layout();Player.requestRender();
  }
  async function applyClip(){
    const target=sourceClip;
    function check(){
      const c=findClip(target.clipId);
      if(state.project!==target.project||!c||c.mediaId!==target.mediaId||findTrackOfClip(c.id)?.locked||state.exporting)throw Error('The timeline clip changed or is locked. You can still save this image as a layered project.');
      return c;
    }
    check();const png=surface.toDataURL('image/png'),blob=await (await fetch(png)).blob();check();
    const [m]=await Media.importFiles([new File([blob],doc.name+' (edited).png',{type:'image/png'})]);
    try{const c=check();m.studioPNG=png;m.studioProject=doc;mutate('Edit in Image Studio',()=>{c.mediaId=m.id;});}
    catch(e){Media.remove(m.id);throw e;}
    close();UI.toast('Edited copy applied to this clip. Undo restores the original.');
  }
  async function exportImage(){
    const bytes=await new Promise((resolve,reject)=>surface.toBlob(b=>b?resolve(b):reject(Error('Could not render image')),'image/png'));
    exporting=true;
    const cancel=el('button',{onclick:()=>desktopConverter.cancel().catch(error)},'Cancel export');
    status.replaceChildren('Exporting '+exportFormat.toUpperCase()+'… ',cancel);
    try{const result=await desktopConverter.start({kind:'image',format:exportFormat,quality:'high',artwork:new Uint8Array(await bytes.arrayBuffer())});
      UI.toast(result.cancelled?'Export cancelled.':'Saved '+result.name);
    }finally{exporting=false;header();}
  }
  async function newLayer(type){
    if(type==='raster' || type==='text' || type==='group'){
      const next=D.layer(type,doc.width,doc.height,type==='text'?'Text':type==='group'?'Group':'Paint layer');
      if(type==='text')next.matrix[4]=next.matrix[5]=12;
      insert(next);
    }else{const [f]=await U.pickFiles('image/png,image/jpeg,image/webp,image/gif,image/bmp,image/x-icon,image/avif',false);if(f)insert(await photo(f));}
  }
  function insert(next){
    const group=current().type==='group'?current():D.parent(doc,selected);
    if(group&&next.type!=='group'&&D.locked(doc,group))throw Error('Unlock the group before adding a layer.');
    edit(d=>{(group&&next.type!=='group'?locate(d,group.id).children:d.layers).push(next);return next.id;});
  }
  function reorder(offset){
    editable();edit((d,l)=>{const list=D.parent(d,l.id)?.children||d.layers,i=list.indexOf(l),j=i+offset;if(j<0||j>=list.length)throw Error('Layer is already at the end of this stack.');[list[i],list[j]]=[list[j],list[i]];});
  }
  function moveGroup(id){
    editable();edit((d,l)=>{const parent=D.parent(d,l.id),from=parent?.children||d.layers,to=id?locate(d,id):null;
      if(to?.locked)throw Error('Unlock the destination group first.');if(parent===to)return;
      from.splice(from.indexOf(l),1);(to?to.children:d.layers).push(l);
    });
  }
  async function remove(){
    const l=editable();if(l.type==='group'&&l.children.some(c=>c.locked))throw Error('Unlock the layers in this group first.');
    if(l.type==='group'&&l.children.length&&!await UI.confirm('Delete group?', 'This also removes the layers inside the group.','Delete group'))return;
    edit((d,item)=>{const list=D.parent(d,item.id)?.children||d.layers;list.splice(list.indexOf(item),1);if(!d.layers.length)d.layers.push(D.layer('raster',d.width,d.height,'Layer 1'));});
  }
  async function geometry(action){
    const w=doc.width,h=doc.height;let tw=w,th=h,matrix=new DOMMatrix();
    if(action==='Crop'){if(!selection)throw Error('Select the crop area with a selection tool first.');const b=P.bounds(selection);tw=b.w;th=b.h;matrix.translateSelf(-b.x,-b.y);}
    if(action==='Resize'){const dims=await dimensions('Resize image',w,h);if(!dims)return;[tw,th]=dims;matrix.scaleSelf(tw/w,th/h);}
    if(action==='Rotate 90°'){tw=h;th=w;matrix.translateSelf(h,0).rotateSelf(90);}
    if(action==='Flip horizontally')matrix.translateSelf(w,0).scaleSelf(-1,1);
    if(action==='Flip vertically')matrix.translateSelf(0,h).scaleSelf(1,-1);
    if(action==='Straighten'){const value=await UI.prompt('Straighten image','0',{label:'Angle in degrees (−180 to 180)'});if(value===null)return;
      const angle=Number(value);if(!Number.isFinite(angle)||Math.abs(angle)>180)throw Error('Enter an angle between −180 and 180 degrees.');matrix.translateSelf(w/2,h/2).rotateSelf(angle).translateSelf(-w/2,-h/2);}
    edit(d=>D.transform(d,matrix,tw,th),{clearSelection:true});
  }
  function header(){
    title.textContent=doc.name+(doc!==saved?' •':'');undoButton.disabled=!undo.length;redoButton.disabled=!redo.length;
    status.textContent=doc.width+' × '+doc.height+' px  ·  '+settings.tool+(settings.anchor?'  ·  Sample set':'');
  }
  function paintOverlay(){
    const ctx=overlay.getContext('2d');ctx.clearRect(0,0,overlay.width,overlay.height);
    if(selection){ctx.save();ctx.globalAlpha=.25;ctx.drawImage(selection,0,0);ctx.globalCompositeOperation='source-in';ctx.fillStyle='#64b5ff';ctx.fillRect(0,0,overlay.width,overlay.height);ctx.restore();}
    if(!gesture)return;
    const points=gesture.points,[x,y]=points[0],[ex,ey]=points.at(-1);
    ctx.save();ctx.lineWidth=Math.max(1,overlay.width/Math.max(1,overlay.clientWidth));ctx.strokeStyle='#eeeeff';ctx.setLineDash([4,3]);
    if(['Rectangle','Rectangle select'].includes(settings.tool))ctx.strokeRect(x,y,ex-x,ey-y);
    else if(['Ellipse','Ellipse select'].includes(settings.tool)){ctx.beginPath();ctx.ellipse((ex+x)/2,(ey+y)/2,Math.abs(ex-x)/2,Math.abs(ey-y)/2,0,0,Math.PI*2);ctx.stroke();}
    else{if(['Brush','Pencil','Eraser'].includes(settings.tool)){ctx.setLineDash([]);ctx.lineCap=ctx.lineJoin='round';ctx.strokeStyle=settings.tool==='Eraser'?'#aaaaaa':settings.color;ctx.lineWidth=settings.tool==='Pencil'?1:settings.size;}P.line(ctx,points);ctx.stroke();}
    ctx.restore();
  }
  function schedulePreview(){cancelAnimationFrame(previewFrame);previewFrame=requestAnimationFrame(()=>{if(root)paintOverlay();});}
  function drawing(){
    const point=e=>{const r=overlay.getBoundingClientRect();return [U.clamp((e.clientX-r.left)*doc.width/r.width,0,doc.width-.001),U.clamp((e.clientY-r.top)*doc.height/r.height,0,doc.height-.001)];};
    overlay.onpointerdown=e=>{
      if(busy||gesture||e.button!==0)return;
      const p=point(e);if(e.altKey&&tools.Retouch.includes(settings.tool)){settings.anchor=p;header();return;}
      gesture={id:e.pointerId,points:[p]};overlay.setPointerCapture(e.pointerId);schedulePreview();
    };
    overlay.onpointermove=e=>{if(gesture?.id!==e.pointerId)return;gesture.points.push(point(e));schedulePreview();};
    overlay.onpointercancel=overlay.onlostpointercapture=e=>{if(gesture?.id===e.pointerId){gesture=null;paintOverlay();}};
    overlay.onpointerup=e=>{
      if(gesture?.id!==e.pointerId)return;const pts=gesture.points;pts.push(point(e));gesture=null;
      try{
        const tool=settings.tool;
        if(tools.Select.includes(tool)&&tool!=='Move layer')selection=P.selection(surface,tool,pts,settings.feather,settings.tolerance);
        else{
          const l=editable();if(l.type==='group')throw Error('Select a layer inside the group.');
          if(tool==='Move layer'){const dx=pts.at(-1)[0]-pts[0][0],dy=pts.at(-1)[1]-pts[0][1];edit((_,layer)=>{layer.matrix[4]+=dx;layer.matrix[5]+=dy;});}
          else{if(l.type!=='raster')throw Error('Add a paint layer to draw over editable text.');const stroke=P.marks(surface,tool,pts,settings,selection);edit((_,layer)=>P.apply(layer,stroke,tool==='Eraser'));}
        }
      }catch(e){error(e);}finally{paintOverlay();}
    };
  }
  function chooseTool(tool){settings.tool=tool;for(const b of root.querySelectorAll('[data-image-tool]'))b.setAttribute('aria-pressed',String(b.dataset.imageTool===tool));header();}
  function layers(){
    layerList.replaceChildren();function row(l,child){
      const item=button((child?'↳ ':'')+(l.type==='group'?'▤ ':'')+l.name+(l.locked?' · Locked':'')+(l.visible?'':' · Hidden'),()=>{selected=l.id;layers();properties();},{class:'is-layer','aria-pressed':String(l.id===selected)});
      layerList.append(item);
    }
    for(const l of [...doc.layers].reverse()){row(l,false);if(l.children)for(const c of [...l.children].reverse())row(c,true);}
  }
  function properties(){
    const open=new Set([...inspector.querySelectorAll('details[open] summary')].map(s=>s.textContent));
    const l=current(),isGroup=l.type==='group';
    const visibility=button(l.visible?'Hide':'Show',()=>patch('visible',!l.visible));
    const lock=button(l.locked?'Unlock':'Lock',()=>{if(D.parent(doc,l.id)?.locked)throw Error('Unlock the group first.');edit((_,n)=>{n.locked=!n.locked;});});
    const name=button('Rename',async()=>{const name=await UI.prompt('Layer name',l.name);if(name?.trim())patch('name',name.trim());});
    const blendNames=D.blends.map(v=>[v,v==='source-over'?'Normal':v]);
    const properties=[el('div',{class:'is-row'},visibility,lock,name),number('Opacity (%)',Math.round(l.opacity*100),0,100,1,n=>patch('opacity',n/100)),field('Blend',options(blendNames,l.blend,v=>patch('blend',v),'Blend mode'))];
    if(!isGroup)properties.push(field('Group',options([['','No group'],...doc.layers.filter(g=>g.type==='group').map(g=>[g.id,g.name])],D.parent(doc,l.id)?.id||'',moveGroup,'Layer group')));
    properties.push(el('div',{class:'is-row'},button('Up',()=>reorder(1)),button('Down',()=>reorder(-1)),button('Delete',remove)));
    const panels=[section('Layer',properties,true)];
    if(l.type==='text'){
      const content=el('textarea',{'aria-label':'Text content',rows:3});content.value=l.text;content.onchange=act(()=>patch('text',content.value));
      panels.push(section('Typography',[content,field('Font',options(['sans-serif','serif','monospace',...doc.fonts.map(f=>[f.id,f.name])],l.font,v=>patch('font',v),'Font')),
        button('Import font…',importFont),number('Size',l.fontSize,1,2000,1,n=>patch('fontSize',n)),color('Fill',l.color,v=>patch('color',v)),number('Outline width',l.outline,0,50,1,n=>patch('outline',n)),color('Outline color',l.outlineColor,v=>patch('outlineColor',v)),number('Text shadow',l.textShadow,0,80,1,n=>patch('textShadow',n))],true));
    }
    const labels={curveShadows:'Curve shadows',curveHighlights:'Curve highlights',curve:'Curve midpoint',black:'Black level',white:'White level'};
    for(const [heading,keys]of [['Color',['brightness','contrast','saturation','exposure','black','white','curveShadows','curve','curveHighlights']],['Effects',['blur','sharpen','glow','distortion','noise','shadow']]]){
      panels.push(section(heading,keys.map(k=>number(labels[k]||k[0].toUpperCase()+k.slice(1),l.adjust[k],...D.ranges[k],k==='exposure'||k==='sharpen'?.1:1,n=>adjust(k,n))),open.has(heading)));
    }
    panels.push(section('Masks',[!isGroup?button('Use selection as mask',()=>{editable();edit((_,n)=>P.maskLayer(n,selection));}):null,l.mask?button('Remove mask',()=>patch('mask',null)):null,button(l.clip?'Release clipping mask':'Clip to layer below',()=>patch('clip',!l.clip))],open.has('Masks')));
    inspector.replaceChildren(...panels);
  }
  async function importFont(){
    editable();const [f]=await U.pickFiles('.woff,.woff2,.ttf,.otf',false);if(!f)return;if(f.size>8*1024*1024)throw Error('Choose a font smaller than 8 MB.');
    const data=await new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result);r.onerror=()=>reject(Error('Could not read the font'));r.readAsDataURL(f.slice(0,f.size,'application/octet-stream'));});
    const font=doc.fonts.find(v=>v.data===data)||{id:U.uid('StudioFont'),name:f.name,data};
    const candidate=structuredClone(doc);if(!candidate.fonts.some(v=>v.id===font.id))candidate.fonts.push(font);await D.prepare(candidate);
    edit((d,l)=>{d.fonts=candidate.fonts;l.font=font.id;});
  }
  function refresh(img){
    surface.width=overlay.width=doc.width;surface.height=overlay.height=doc.height;
    surface.getContext('2d').drawImage(img,0,0);stage.style.aspectRatio=doc.width+' / '+doc.height;
    stage.style.width='min(100cqw, calc(100cqh * '+(doc.width/doc.height)+'))';
    header();layers();properties();paintOverlay();
  }
  function keys(e){
    if(!root||document.querySelector('.modal-back')||!(e.ctrlKey||e.metaKey))return;
    if(e.target?.matches?.('input,textarea,select')&&['z','y'].includes(e.key.toLowerCase()))return;
    const action={s:save,z:()=>e.shiftKey?history(redo,undo):history(undo,redo),y:()=>history(redo,undo)}[e.key.toLowerCase()];
    if(action){e.preventDefault();act(action)();}
  }
  document.addEventListener('keydown',keys);
  function mount(){
    title=el('strong',{});status=el('div',{class:'is-status',role:'status'});
    undoButton=button('Undo',()=>history(undo,redo));redoButton=button('Redo',()=>history(redo,undo));
    const left=el('aside',{class:'is-tools','aria-label':'Image tools'});
    for(const [name,list]of Object.entries(tools))left.append(section(name,list.map(tool=>button(tool,()=>chooseTool(tool),{'data-image-tool':tool,'aria-pressed':String(settings.tool===tool)})),true));
    left.append(section('Tool options',[color('Foreground',settings.color,v=>settings.color=v),color('Gradient end',settings.second,v=>settings.second=v),
      number('Brush size',settings.size,1,256,1,n=>settings.size=n),number('Feather (px)',settings.feather,0,64,1,n=>settings.feather=n),number('Wand tolerance',settings.tolerance,0,255,1,n=>settings.tolerance=n),
      button('Clear selection',()=>{selection=null;paintOverlay();}),el('p',{class:'hint'},'Alt-click to sample for clone and healing brushes.')],true));
    surface=el('canvas',{'aria-label':'Image composite'});overlay=el('canvas',{'aria-label':'Drawing surface'});stage=el('div',{class:'is-paper'},surface,overlay);
    layerList=el('div',{class:'is-list'});inspector=el('div',{});
    const right=el('aside',{class:'is-inspector','aria-label':'Layers and properties'},el('h3',{},'Layers'),el('div',{class:'is-row'},button('+ Paint',()=>newLayer('raster')),button('+ Text',()=>newLayer('text')),button('+ Group',()=>newLayer('group')),button('Add photo…',()=>newLayer('photo'))),layerList,inspector);
    const toolbar=el('header',{},el('b',{},'Image Studio'),button('Rename image',async()=>{const n=await UI.prompt('Image name',doc.name);if(n?.trim())edit(d=>{d.name=n.trim();});}),title,el('span',{class:'spacer'}),undoButton,redoButton,
      button('Save layers…',save),options(['png','jpeg','webp','bmp','tiff','ico','gif','heic'],exportFormat,v=>exportFormat=v,'Export format'),button('Export image…',exportImage),
      sourceClip?button('Apply to clip',applyClip,{class:'primary'}):null,button(sourceClip?'Back to video':'Welcome',async()=>{const standalone=!sourceClip;if(await leave()&&standalone)Startup.show({image:true});}));
    root=el('section',{id:'imageStudio',tabindex:-1,'aria-label':'Image Studio'},toolbar,
      el('div',{class:'is-geometry'},['Crop','Resize','Rotate 90°','Flip horizontally','Flip vertically','Straighten'].map(a=>button(a,()=>geometry(a)))),
      el('div',{class:'is-work'},left,el('main',{class:'is-desk'},stage),right),status);
    document.body.append(root);document.body.classList.add('image-editing');drawing();
  }
  return {open:kind=>start(kind),editClip:clip=>{if(findTrackOfClip(clip.id)?.locked)throw Error('Unlock this track first.');return start('file',clip);},leave,get active(){return !!root;},get dirty(){return !!root&&doc!==saved;}};
})();

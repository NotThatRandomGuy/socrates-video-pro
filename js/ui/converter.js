/* Desktop-only local file conversion. Does not mutate the editing project. */
'use strict';
const Converter=(()=>{
 const native=window.desktopConverter;
 let button,opened=false,polling=false,last={busy:false,state:'idle',phase:'Ready'},source=null,kind='audio';
 const types={audio:'Audio',video:'Video',image:'Image'};
 function message(error){UI.toast(error?.message||'We could not complete that conversion. Please try again.',8000);}
 async function refresh(){
  if(!native||polling)return;
  polling=true;
  try{last=await native.status();if(button)button.textContent=last.busy?'Converting…':'Convert';}
  catch{}finally{polling=false;}
 }
 async function show(){
  if(!native)return UI.toast('File conversion is available in the desktop editions.');
  if(opened||document.querySelector('.modal-back'))return UI.toast('Please close the current dialog first.');
  opened=true;
  let timer,working=false;
  try{
   const info=await native.info();await refresh();
   const category=U.el('select',{'aria-label':'Media type'},Object.entries(types).map(([value,label])=>U.el('option',{value,selected:value===kind},label)));
   const output=U.el('select',{'aria-label':'Output format'});
   const quality=U.el('select',{'aria-label':'Conversion quality'},U.el('option',{value:'standard'},'Standard'),U.el('option',{value:'high'},'High quality'));
   const selected=U.el('p',{class:'converter-source'},source?source.name+' · '+U.fmtBytes(source.size):'Choose a file to get started.');
   const status=U.el('p',{role:'status','aria-live':'polite'});
   const progress=U.el('progress',{max:1,'aria-label':'Conversion progress'});
   const choose=U.el('button',{},'Choose file…'),start=U.el('button',{class:'primary'},'Convert and save…'),cancel=U.el('button',{},'Cancel conversion'),reveal=U.el('button',{},'Show converted file');
   function fill(){output.replaceChildren(...info.formats[kind].map(format=>U.el('option',{value:format},format.toUpperCase())));}
   fill();
   category.onchange=()=>{kind=category.value;source=null;selected.textContent='Choose a file to get started.';fill();paint();};
   choose.onclick=async()=>{working=true;choose.disabled=true;try{const result=await native.select(kind);if(result){source=result;selected.textContent=result.name+' · '+U.fmtBytes(result.size);}}catch(e){message(e);}finally{working=false;paint();}};
   start.onclick=async()=>{
    working=true;start.disabled=true;choose.disabled=true;
    try{await native.start({id:source?.id,kind,format:output.value,quality:quality.value});}
    catch(e){message(e);}finally{working=false;await refresh();paint();}
   };
   cancel.onclick=async()=>{cancel.disabled=true;try{await native.cancel();}catch(e){message(e);}finally{await refresh();paint();}};
   reveal.onclick=()=>native.reveal().catch(message);
   function paint(){
    const busy=last.busy||working;category.disabled=output.disabled=quality.disabled=choose.disabled=busy;
    start.disabled=busy||!source;cancel.hidden=!busy;reveal.hidden=last.state!=='complete';
    status.textContent=last.phase+(Number.isFinite(last.progress)?' · '+Math.floor(last.progress*100)+'%':'');
    if(Number.isFinite(last.progress))progress.value=last.progress;else progress.removeAttribute('value');
    progress.hidden=!busy;
   }
   paint();timer=setInterval(async()=>{await refresh();paint();},400);
   const body=U.el('div',{class:'converter-panel'},
    U.el('p',{},'Convert files on your computer. Your original files and editing project stay safe.'),
    U.el('div',{class:'converter-grid'},U.el('label',{},'Type',category),U.el('label',{},'Save as',output),U.el('label',{},'Quality',quality)),
    selected,choose,
    U.el('p',{class:'muted'},'Image conversion uses the first frame or page. JPEG, BMP, and HEIC use a white background for transparency; icons fit within 256 × 256. Video uses the first video and audio tracks; subtitles and extra tracks are not copied.'),
    status,progress,U.el('div',{class:'converter-actions'},start,cancel,reveal));
   await UI.modal('Audio, Video & Image Converter',body,[{label:'Keep editing',primary:true}],{width:620});
  }catch(e){message(e);}finally{clearInterval(timer);opened=false;}
 }
 function init(){
  if(!native)return;
  button=U.el('button',{id:'btnConvert',title:'Convert audio, video, and image files',onclick:show},'Convert');
  document.getElementById('btnExport').before(button);setInterval(refresh,1000);
 }
 return {init,show,refresh};
})();

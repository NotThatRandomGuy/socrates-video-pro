import {launch} from './harness.mjs';
const initialScript=`
window.conversionProbe={busy:false,state:'idle',phase:'Ready',progress:null};
window.desktopConverter={
 info:async()=>({formats:{audio:['mp3','wav','flac','aac','ogg','m4a','wma','opus'],video:['mp4','mkv','avi','mov','webm','wmv','mpeg'],image:['png','jpeg','webp','bmp','tiff','ico','gif','heic']}}),
 status:async()=>({...conversionProbe}),
 select:async kind=>({id:'chosen',name:'Sample.'+(kind==='image'?'png':'mp4'),size:1000,kind}),
 start:async options=>{conversionProbe.busy=true;conversionProbe.phase='Converting '+options.kind;conversionProbe.progress=.5;return new Promise(resolve=>window.finishConversion=()=>{conversionProbe.busy=false;conversionProbe.state='complete';conversionProbe.phase='Your converted file is ready';resolve({name:'Converted.'+options.format});});},
 cancel:async()=>{conversionProbe.busy=false;conversionProbe.state='cancelled';finishConversion?.();},
 reveal:async()=>window.revealed=true
};`;
const {check,evalJs,results,errors,done,sleep}=await launch({initialScript});
await evalJs('window.unchangedProject=JSON.stringify(Project.serialize().project);void Converter.show()');await sleep(50);
await check('desktop converter lists all media categories and requested formats',`(()=>{const type=document.querySelector('[aria-label="Media type"]');if(type.options.length!==3)return false;type.value='image';type.dispatchEvent(new Event('change'));return [...document.querySelector('[aria-label="Output format"]').options].map(x=>x.value).includes('heic');})()`);
await evalJs(`[...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Choose file…').click()`);await sleep(30);
await check('file choice enables conversion and displays a friendly filename',`document.querySelector('.converter-source').textContent.includes('Sample.png')&&![...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Convert and save…').disabled`);
await evalJs(`[...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Convert and save…').click()`);const deadline=Date.now()+5000;while(!await evalJs(`document.querySelector('.converter-panel [role="status"]')?.textContent.includes('50%')`)&&Date.now()<deadline)await sleep(100);
await check('conversion shows progress and blocks duplicate starts',`document.querySelector('.converter-panel [role="status"]').textContent.includes('50%')&&[...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Convert and save…').disabled`);
await evalJs(`document.querySelector('.modal-foot button').click();finishConversion()`);await sleep(30);
await check('Keep editing leaves the editing project intact',`!document.querySelector('.modal-back')&&JSON.stringify(Project.serialize().project)===unchangedProject`);
await evalJs('void Converter.show()');await sleep(50);
await check('completed conversion remains available after reopening',`![...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Show converted file').hidden`);
await evalJs(`[...document.querySelectorAll('.converter-panel button')].find(b=>b.textContent==='Show converted file').click()`);
await check('converted file can be revealed without opening it',`window.revealed===true`);

await evalJs(`document.querySelector('.modal-head .mini').click();window.metadata=Media.placeholder('metadata-test','Before','image');UI.switchTab('media');state.dirty=false;document.querySelector('[data-id="metadata-test"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));[...document.querySelectorAll('.ctx-menu .item')].find(el=>el.textContent.includes('Rename…')).click();`);
await sleep(20);
await evalJs(`document.querySelector('.modal input').value='Renamed';[...document.querySelectorAll('.modal-foot button')].find(b=>b.textContent==='OK').click()`);await sleep(20);
await check('renaming source metadata marks the project unsaved and survives save serialization',`state.dirty&&Project.serialize().media.find(m=>m.id==='metadata-test').name==='Renamed'`);
await evalJs(`state.dirty=false;document.querySelector('[data-id="metadata-test"]').dispatchEvent(new MouseEvent('contextmenu',{bubbles:true}));[...document.querySelectorAll('.ctx-menu .item')].find(el=>el.textContent.includes('Tags…')).click()`);await sleep(20);
await evalJs(`document.querySelector('.modal input').value='Music, KEEP';[...document.querySelectorAll('.modal-foot button')].find(b=>b.textContent==='OK').click()`);await sleep(20);
await check('tag edits mark the project unsaved and retain normalized tags',`state.dirty&&Project.serialize().media.find(m=>m.id==='metadata-test').tags.join(',')==='music,keep'`);
for(const [name,result]of results)console.log(result+': '+name);
console.log('Console errors:',errors.length?errors:'(none)');
await done();process.exit(results.some(([,r])=>r!=='PASS')||errors.length?1:0);

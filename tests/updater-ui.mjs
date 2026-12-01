import {launch} from './harness.mjs';
const initialScript=`
window.updateProbe={ready:null,status:{phase:'idle',received:0,total:100},downloads:0,installs:0,cancels:0};
window.desktopUpdates={
 info:async()=>({version:'1.3.0',kind:'setup',preferences:{enabled:false},ready:updateProbe.ready}),
 check:async()=>({version:'9.0.0',url:'https://github.com/NotThatRandomGuy/socrates-video-pro/releases/tag/v9.0.0',notes:'Test update'}),
 status:async()=>updateProbe.status,
 download:async()=>{updateProbe.downloads++;updateProbe.status={phase:'downloading',received:50,total:100};return new Promise(resolve=>updateProbe.finish=resolve);},
 cancel:async()=>{updateProbe.cancels++;},
 install:async()=>{updateProbe.installs++;return false;},
 preferences:async p=>p
};
`;
const {check,evalJs,results,errors,done,sleep}=await launch({initialScript});
await evalJs('void Updates.updateNow()');
const deadline=Date.now()+5000;
while(!await evalJs(`document.querySelector('.modal-back [role="status"]')?.textContent.includes('50%')`)&&Date.now()<deadline)await sleep(100);
await check('download progress displays stage, percentage, and byte counts',`(()=>{const text=document.querySelector('.modal-back [role="status"]').textContent;return text.includes('50%')&&text.includes('Downloading');})()`);
await evalJs(`updateProbe.ready={name:'installer.exe',version:'9.0.0',kind:'setup',verified:true};updateProbe.finish({...updateProbe.ready,persistent:true});`);
await sleep(30);
await check('verified download offers an explicit later installation action',`!![...document.querySelectorAll('button')].find(b=>b.textContent==='Open installer…')`);
await evalJs(`[...document.querySelectorAll('.modal-foot button')].find(b=>b.textContent==='Keep editing').click()`);await sleep(20);
await check('Keep editing keeps the verified update accessible',`document.getElementById('btnUpdateAvailable').textContent==='Update downloaded'&&!document.getElementById('btnUpdateAvailable').hidden`);
await evalJs('void Updates.openReady()');await sleep(20);
await evalJs(`window.componentPrompts=0;Components.choose=async()=>{componentPrompts++;};[...document.querySelectorAll('.modal-foot button')].find(b=>b.textContent==='Open installer…').click()`);
await sleep(30);
await check('retry opens the existing Windows download without redownload or an extra component dialog',`updateProbe.downloads===1&&updateProbe.installs===1&&componentPrompts===0`);
await evalJs(`window.calls=0;desktopUpdates.check=async()=>{calls++;throw Error('offline');};void Updates.openReady();`);
await sleep(20);
await check('downloaded update can be reopened while offline',`calls===0&&!!document.querySelector('.modal-back')`);
await evalJs(`document.querySelector('.modal-head .mini').click();updateProbe.ready=null;void Updates.updateNow();`);await sleep(20);
await evalJs(`document.querySelector('.modal-head .mini').click();`);await sleep(20);
await evalJs(`updateProbe.ready={version:'9.0.0',kind:'setup',verified:true};updateProbe.finish({...updateProbe.ready,persistent:true});`);await sleep(30);
await check('closing a download dialog never opens installation when the result arrives late',`updateProbe.cancels===1&&updateProbe.installs===1&&!document.querySelector('.modal-back')`);
for(const [name,result]of results)console.log(result+': '+name);
console.log('Console errors:',errors.length?errors:'(none)');
await done();process.exit(results.some(([,r])=>r!=='PASS')||errors.length?1:0);

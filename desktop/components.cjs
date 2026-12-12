'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');

function writeAtomic(file,bytes){
  fs.mkdirSync(path.dirname(file),{recursive:true});
  const temporary=file+'.'+randomUUID();
  try{fs.writeFileSync(temporary,bytes,{flag:'wx'});fs.renameSync(temporary,file);}
  finally{fs.rmSync(temporary,{force:true});}
}
function register({app,ipcMain,dialog,getWindow,smoke=false}){
  const root=path.join(app.getPath('userData'),'components');
  const packages=[
    {id:'short-form',label:'Short Form Studio',channel:'components:',settings:'settings.json',files:['studio.js']},
    {id:'image-studio',label:'Image Studio',channel:'image-studio:',settings:'image-studio.json',files:['document.js','painting.js','studio.js']}
  ];
  for(const spec of packages){
    const settings=path.join(root,spec.settings);
    const payload=app.isPackaged?path.join(process.resourcesPath,spec.id+'-payload'):path.join(__dirname,'..','components',spec.id);
    const installed=path.join(root,spec.id,'studio.js');
    let config={enabled:false,decided:smoke,installer:''};
    try{
      const saved=JSON.parse(fs.readFileSync(settings,'utf8'));
      config={enabled:saved.enabled===true,decided:smoke||saved.decided===true,installer:typeof saved.installer==='string'?saved.installer:''};
    }catch{}
    function sync(){
      const source=spec.files.map(file=>fs.readFileSync(path.join(payload,file),'utf8')).join('\n');
      if(!fs.existsSync(installed)||fs.readFileSync(installed,'utf8')!==source)writeAtomic(installed,source);
      return source;
    }
    function commit(next){
      if(next.enabled)sync();
      writeAtomic(settings,JSON.stringify(next));config=next;
      if(!next.enabled)fs.rmSync(installed,{force:true});
    }
    if(app.isPackaged&&process.platform==='win32'&&!smoke){
      const marker=path.join(process.resourcesPath,spec.id+'-choice.json');
      try{
        const token=fs.statSync(marker).mtimeMs.toString();
        const choice=JSON.parse(fs.readFileSync(marker,'utf8'));
        if(config.installer!==token&&typeof choice.enabled==='boolean')commit({enabled:choice.enabled,decided:true,installer:token});
      }catch{}
    }
    const info=()=>({enabled:config.enabled,decided:config.decided});
    const handlers={
      info,source:()=>config.enabled?sync():null,
      async set(enabled){
        if(typeof enabled!=='boolean')throw Error('Please choose whether to install '+spec.label);
        if(enabled&&!config.enabled){
          const answer=await dialog.showMessageBox(getWindow(),{type:'question',buttons:['Keep current setup','Install '+spec.label],defaultId:0,cancelId:0,message:'Would you like to install '+spec.label+'?',detail:'The tools are bundled for offline use. You can remove them through Help → Optional components.'});
          if(answer.response!==1)return info();
        }
        commit({...config,enabled,decided:true});return info();
      }
    };
    for(const [name,fn] of Object.entries(handlers))ipcMain.handle(spec.channel+name,(event,value)=>{
      const win=getWindow();
      if(!win||event.sender!==win.webContents||event.senderFrame!==win.webContents.mainFrame)throw Error('Untrusted component request');
      return fn(value);
    });
  }
}
module.exports={register};

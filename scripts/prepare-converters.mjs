import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
const require=createRequire(import.meta.url),root=path.resolve(import.meta.dirname,'..');
const dest=path.join(root,'dist','converter');fs.mkdirSync(dest,{recursive:true});
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
const records={};
for(const name of ['ffmpeg','ffprobe']){
 const tool=require('@seankit/'+name),key=tool.platformKey(),entry=tool.manifest.platforms[key];
 if(!tool.path||!entry)throw Error('No converter binary for this platform');
 const bytes=fs.readFileSync(tool.path);
 if(hash(bytes)!==entry.binarySha256)throw Error('Converter binary checksum mismatch: '+name);
 const out=name+(process.platform==='win32'?'.exe':'');
 fs.writeFileSync(path.join(dest,out),bytes,{mode:0o755});fs.chmodSync(path.join(dest,out),0o755);
 const packageDir=path.dirname(path.dirname(tool.path));
 for(const file of ['LICENSE','BUILDINFO.json','README.md'])if(fs.existsSync(path.join(packageDir,file)))fs.copyFileSync(path.join(packageDir,file),path.join(dest,name+'-'+file));
 records[name]={version:tool.version,platform:key,sha256:hash(bytes)};
}
const magick=path.dirname(require.resolve('@imagemagick/magick-wasm'));
for(const [src,name]of [[path.join(magick,'index.umd.cjs'),'magick.cjs'],[require.resolve('@imagemagick/magick-wasm/magick.wasm'),'magick.wasm'],[path.join(magick,'..','NOTICE'),'ImageMagick-NOTICE.txt'],[path.join(magick,'..','LICENSE'),'magick-wasm-LICENSE.txt']]){
 fs.copyFileSync(src,path.join(dest,name));
}
records.image={version:JSON.parse(fs.readFileSync(path.join(magick,'..','package.json'),'utf8')).version};
fs.writeFileSync(path.join(dest,'engines.json'),JSON.stringify(records,null,2)+'\n');
console.log('Prepared offline converters for '+process.platform+' '+process.arch);

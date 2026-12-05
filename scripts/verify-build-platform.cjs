'use strict';
module.exports=async context=>{
 const expected=require('builder-util').Arch[context.arch];
 if(context.electronPlatformName!==process.platform||expected!==process.arch)throw Error('Build desktop converters on the matching operating system and processor. Cross-packaging would bundle the wrong converter binaries.');
};

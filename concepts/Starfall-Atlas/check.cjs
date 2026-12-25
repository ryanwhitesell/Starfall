const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{const b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});try{
const p=await b.newPage({viewport:{width:1100,height:775}}),errors=[];
p.on('pageerror',e=>errors.push(e.message));
await p.goto(require('url').pathToFileURL(process.cwd()+'/Viewer.html').href);
await p.addStyleTag({content:'header{display:none}'});
for(let i=0;i<42;i++){
 let a=i>=39?0:i<3?0:1+Math.floor((i-3)/6),j=i>=39?i-36:i<3?i:(i-3)%6;
 if(!j||i===39)await p.locator('#tabs button').nth(a).click();
 await p.locator('#list button').nth(j).click();
 await p.waitForFunction(i=>model===i,i,{timeout:4000});
 let check=async d=>{let name=await p.evaluate(([i,d])=>{
 if(model!==i||detail!==d||g.getError()||!items.some(o=>o.count))throw Error(labels[i]);
 return file.download},[i,d]);if(!fs.existsSync(name))throw Error(name)};
 await check(true);
 if(i>=0){
 await p.locator('canvas').screenshot({path:'../inspect/'+i+'.png'});
 if(i>=33)await p.getByText('Top',{exact:true}).click();
 if(i>=33)await p.locator('canvas').screenshot({path:'../inspect/t'+i+'.png'});
 if(i>=33)await p.getByText('Side',{exact:true}).click();
 if(i>=33)await p.locator('canvas').screenshot({path:'../inspect/s'+i+'.png'});
 }
 await p.locator('#lod').click();await check(false);
 if(i>=39)await p.locator('canvas').screenshot({path:'../inspect/low'+i+'.png'});
 await p.locator('#lod').click();
}
await p.keyboard.press('ArrowRight');await p.waitForFunction(()=>model===0);
await p.keyboard.press('ArrowLeft');await p.waitForFunction(()=>model===41);
if(errors.length)throw Error(errors.join());console.log('42 assets, 84 GLB links, all passed')
}finally{await b.close()}})()

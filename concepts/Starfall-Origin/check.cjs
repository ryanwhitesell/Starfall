const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{let b=await chromium.launch({channel:'msedge',headless:true,args:['--enable-unsafe-swiftshader']});try{
let p=await b.newPage({viewport:{width:760,height:686}});p.on('pageerror',e=>console.log(e.message));p.setDefaultTimeout(4500);
await p.goto(require('url').pathToFileURL(process.cwd()+'/Viewer.html').href);
await p.addStyleTag({content:'header{display:none}article{height:430px;flex:none}'});
for(let i=0;i<42;i++){
 if(i%7===0)await p.locator('#tabs button').nth(i/7).click();
 await p.locator('#list button').nth(i%7).click();
 await p.waitForFunction(i=>model===i,i);
 for(let j=0;j<2;j++){
 let name=await p.evaluate(()=>{if(g.getError()||!items.some(o=>o.count))throw Error('render');return file.download});
 if(!fs.existsSync(name))throw Error(name);
 await p.locator('#lod').click();
 }
 await p.locator('canvas').screenshot({path:'plates/'+i+'.png'});
 await p.evaluate(()=>{sil=true;camera(1)});
 await p.locator('canvas').screenshot({path:'plates/s'+i+'.png'});
 await p.evaluate(()=>{sil=false})
}
console.log('42 models verified')
}finally{await b.close()}})()

const {chromium}=require('playwright-core'),fs=require('fs');
(async()=>{const b=await chromium.launch({channel:'chrome',args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
try{
const url=require('url').pathToFileURL(require('path').resolve('Starfall-Concept-Hangar.html')).href;
fs.mkdirSync('review',{recursive:true});
for(const key of ['navy','E','C','F','B','H','D','A','']){
const p=await b.newPage({viewport:{width:960,height:1960}});
p.on('pageerror',e=>console.log(e.message));p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,300))});
await p.goto(url+(key?'#'+key:''));
await p.waitForFunction(()=>window.hangar,null,{timeout:20000});console.log(key,await p.evaluate(()=>window.hangar));
if(key==='navy')await p.locator('#proof').screenshot({path:'review/navy.png'});
else if(key){await p.locator('#proof').screenshot({path:'review/'+key+'.png'});
await p.addStyleTag({content:"#proof{zoom:.45}"});await p.locator("#proof").screenshot({path:"review/small-"+key+".png"});}
else {await p.locator('.card').first().click();await p.click('[data-v=top]');await p.selectOption('#drive','H38');await p.click('#power');await p.click('#wire');await p.click('#fire');await p.click('#wire');await p.click('#next');await p.click('#close')}
await p.close();
}
}finally{await b.close()}})()

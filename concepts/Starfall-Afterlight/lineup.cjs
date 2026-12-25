const {labels,cultures}=require('./afterlight');
let h=`<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width, initial-scale=1"><title>Starfall Afterlight | Lineup</title>
<style>body{background:#080c12;color:#dee5ef;font:15px system-ui;margin:3vw}h1{letter-spacing:.06em;font-size:clamp(28px,4vw,56px);margin:0}header{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}section{display:grid;grid-template-columns:repeat(7,1fr);gap:5px}a{background:#101822;color:inherit;text-decoration:none;display:block;padding-bottom:12px;border:1px solid transparent}a:hover{border-color:#f4ba64}img{width:100%}small,b{display:block;padding:2px 8px}small{color:#8596af}button{padding:12px;background:#dbc18e;border:none;cursor:pointer}p{color:#a3b1c6;margin-top:4px}h2{margin:27px 0 6px} @media(max-width:990px){section{grid-template-columns:repeat(3,1fr)}}@media(max-width:540px){section{grid-template-columns:repeat(2,1fr)}}</style>
<header><h1>STARFALL / AFTERLIGHT</h1><button onclick="mode=!mode;document.querySelectorAll('img').forEach((im,i)=>im.src='plates/'+(mode?'s':'')+i+'.png');this.textContent=mode?'Show full color':'Compare silhouettes'">Compare silhouettes</button></header><p>Choose a model to inspect in 3D. Switch factions in the viewer to compare the same role across fleets. Ships are shown at individual scales.</p><script>let mode=false</script>`;
cultures.forEach(([name,lore],f)=>{
 h+='<h2>'+name+'</h2><p>'+lore+'</p><section>';
 for(let j=0;j<7;j++){
 let i=f*7+j;
 h+='<a href="Viewer.html#'+labels[i].replaceAll(' ','-')+'"><img src="plates/'+i+'.png"><small>'+['Interceptor','Bomber','Corvette','Frigate','Capital','Specialist','Station'][j]+'</small><b>'+labels[i]+'</b></a>'
 }
 h+='</section>'
});require('fs').writeFileSync('Lineup.html',h)

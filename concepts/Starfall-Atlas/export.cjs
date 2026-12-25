const fs=require('fs'),{geometry,palette,stationMesh}=require('./stations');
const {shipNames}=require('./fleet');
const {enemyStations}=require('./citadels');
for(let m of (process.argv.includes('--citadels')?[39,40,41]:(process.argv.includes('--fleet')?[]:[false,true,2]).concat(shipNames.map((_,i)=>i+3),[39,40,41])))for(let d of [true,false]){
if(process.argv.includes("--enemies")&&m<21)continue;
let name=(m>=39?enemyStations[m-39].replaceAll(' ','-'):m>=3?shipNames[m-3].replaceAll(' ','-'):m===2?'Port-Ransom':m?'Marrow-Throne':'Meridian-Station')+(d?'':'-low'),chunks=[],offset=0,primitives=[],accessors=[],bufferViews=[];
let materials=palette.map((v,i)=>{let c=v.match(/../g).map(x=>(parseInt(x,16)/255)**2.2);return {pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:i===13?0:i===48?.79:[3,36,43].includes(i)?.85:.36,roughnessFactor:i===13?.91:i===48?.28:[38,39,47].includes(i)?.19:.36},emissiveFactor:c.map(n=>n*([5,6,10,12,31,34,37,42,45,50].includes(i)?.92:.04)),doubleSided:true}});
geometry(m,d).forEach((b,material)=>{if(!b.length)return;
let data=new Float32Array(b),buf=Buffer.from(data.buffer),min=[Infinity,Infinity,Infinity],max=min.map(x=>-x);
if(!data.every(Number.isFinite)||b.length%18)throw Error(name)
for(let j=0;j<data.length;j+=6)for(let k=0;k<3;k++){min[k]=Math.min(min[k],data[j+k]);max[k]=Math.max(max[k],data[j+k])}
let bufferView=bufferViews.length,POSITION=accessors.length;
bufferViews.push({buffer:0,byteLength:buf.length,byteOffset:offset,byteStride:24,target:34962});offset+=buf.length;chunks.push(buf);
for(let byteOffset of [0,12])accessors.push({bufferView,byteOffset,componentType:5126,count:b.length/6,type:'VEC3',...(!byteOffset?{min,max}:{})})
primitives.push({attributes:{POSITION,NORMAL:POSITION+1},material})});
let json=JSON.stringify({asset:{version:'2.0'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0,name}],meshes:[{primitives}],materials,accessors,bufferViews,buffers:[{byteLength:offset}]});
json+=' '.repeat((4-json.length%4)%4);
let words=(...v)=>Buffer.from(new Uint32Array(v).buffer);
fs.writeFileSync(name+'.glb',Buffer.concat([words(0x46546c67,2,28+offset+json.length,json.length,0x4e4f534a),Buffer.from(json),words(offset,0x004e4942),...chunks]));
console.log(name,offset/72)}

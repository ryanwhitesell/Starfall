const fs=require('fs'),{geometry,palette,labels}=require('./afterlight');
for(let m=0;m<labels.length;m++)for(let d of [true,false]){
let name=labels[m].replaceAll(' ','-')+(d?'':'-low'),chunks=[],offset=0,primitives=[],accessors=[],bufferViews=[];
let materials=palette.map((v,i)=>{let c=v.match(/../g).map(x=>(parseInt(x,16)/255)**2.2);return {pbrMetallicRoughness:{baseColorFactor:[...c,1],metallicFactor:Math.floor(m/7)===2?.08:.51,roughnessFactor:.38},emissiveFactor:c.map(n=>n*(i%6>=4?.93:.035)),doubleSided:true}});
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

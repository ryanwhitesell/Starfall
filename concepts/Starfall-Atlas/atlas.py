from pathlib import Path
import json,zipfile,struct
def read(n):return [i.split('|') for i in Path(n+'.txt').read_text(encoding='utf-8-sig').splitlines()]
s=json.load(open('../../data/ships.json'))
w=json.load(open('../../data/weapons.json'))
rows=read('ships')+read('enemies')
assert len(rows)==36
html='''<!doctype html><meta charset=utf-8><meta name=viewport content="width=device-width,initial-scale=1"><title>Starfall | Fleet atlas</title><style>body{background:#080f19;color:#d7e3ed;font:17px/1.55 system-ui;max-width:1120px;margin:auto;padding:4vw}h1{font-size:clamp(34px,6vw,76px);margin:0}a,b,small{color:#73e5fa}a{margin-right:16px}h2{font-size:32px;margin:55px 0 8px}img{width:100%}section{display:grid;grid-template-columns:1fr 1fr;gap:12px}article{background:#121f30;padding:18px;border-top:2px solid #4c778d}h3{margin:0;font-size:23px}small{display:block;margin-top:8px} @media(max-width:720px){section{display:block}}</style>
<b>STARFALL REACH &nbsp; / &nbsp; CONCEPT ARCHIVE 01</b><h1>Fleet atlas</h1>
<p>36 proposals across six fleets. Each plate reads left to right, top to bottom. Select the art for full resolution. Positions indicate roles, not relative scale.</p><a href="Viewer.html">Inspect all 36 ships and six stations</a>'''
files='Lumen Hollow Rustfang Revenants Brood Votaries'.split()
for f in files:html+=f'<a href="#{f}">{f}</a>'
html+='''<p>Use the blue lines below each entry as live-project benchmarks from data/ships.json and data/weapons.json. The build suggestions and battle behaviors are exploratory. Each first-generation variant shares a capital baseline. For enemy prototypes, start with the named unit and preserve squad size, costs and cooldowns for the first playtest.</p>
<p>Alloy and Flux buy ships. Labs supply Data. Keep capitals behind the second Drydock upgrade and test their reserve arrival in Waves. Keep commander abilities attached to their existing sub-factions. The six build fields are hull, wings, prow, fins, engine count and optional system from src/editors.js.</p>'''
for i,f in enumerate(files):
 name=['Lumen Concord','Hollow Dominion','Rustfang Corsairs','Glass Revenants','Abyssal Brood','Iron Votaries'][i]
 desc=['Meridian Station · White ceramic, gold radiator strips and glass gardens. Keep cyan beams visible against the blue trim.','Marrow Throne · Black ribs and luminous organs. Reserve violet for active plasma weapons.','Port Ransom · Salvaged plates, crimson sails and asymmetric gun decks. Amber bursts distinguish guns from engines.','Autonomous crystal machines. For a first wave, screen a Reliquary with Splinters. Add Eclipse when players concentrate their fire.','Living deep-space predators. Pair Clasp and Pearlmother to test whether players can identify and isolate a healer.','A militant solar order. Escort Basilica with Aureole and Vigil. The shield transfers should reveal the priority target.'][i]
 html+=f'<h2 id="{f}">{name}</h2><p>{desc}</p>'
 station=['Meridian-Station','Marrow-Throne','Port-Ransom','Prism-Sepulchre','Pelagic-Bloom','Solar-Basilica'][i]
 html+=f'<a href="Viewer.html#{station}">Inspect {station.replace("-", " ")}</a>'
 if i<3:html+='<a href="'+['MeridianRef','MarrowRef','RansomRef'][i]+'.png">Station reference</a>'
 html+=f'<a href="{f}.png"><img src="{f}.png" alt="{name} fleet"></a><section>'
 for j,row in enumerate(rows[i*6:i*6+6]):
  if i<3:
   title,role,build,system,art,tactics=row
   key=['dawnbringer','throne','leviathan'][i]
   body=f'{art}</p><p>{tactics}</p><b>{build} / {system}</b>'
  else:
   title,key,body=row
   role=['Fighter','Bomber','Corvette','Frigate','Capital','Specialist'][j]
  u=s[key];c=u['cost']; guns=' · '.join(dict.fromkeys(w[a['weapon']]['name']+' @ '+str(w[a['weapon']]['range']) for a in u['weapons']))
  html+=f"""<article><h3>0{j+1} / {title}</h3><b>{role}</b>{('<a href="Viewer.html#'+title.replace(' ','-')+'">Inspect 3D model</a>')}<p>{body}</p><small>{u['name']} × {u['squad']} · {c['alloy']} Alloy / {c['flux']} Flux · {u['buildTime']} s<br>Hull {u['hull']} · Armor {u['armor']} · Shield {u['shield']} · Speed {u['speed']}<br>{guns}</small></article>"""
 html+='</section>'
html+='''<h2>Station workshop</h2><p>Open Viewer.html locally. Drag to orbit and scroll to zoom. The GLBs carry solid PBR materials and emissive accents. They are static models without UV textures. Run node export.cjs to regenerate them.</p><p>In stations.js, stationMesh(false, true, 0.3) returns Meridian at about 30 units radius. Use stationMesh(2, true, 0.3) for Port Ransom. Use IDs 39, 40 and 41 for Prism Sepulchre, Pelagic Bloom and Solar Basilica. Set the first argument to true for Marrow, the second to false for distant geometry. The adapter returns data and engines using Starfall’s seven floats per vertex, +Y up. Its material slots simplify the preview colors. Profile before adding these to live matches.</p>'''
Path('Atlas.html').write_text(html,encoding='utf8')
for p in Path('.').glob('*.glb'):
 b=p.read_bytes()
 magic,v,l,n=struct.unpack_from('<4I',b)
 assert magic==0x46546c67 and v==2 and len(b)==l
 g=json.loads(b[20:20+n]);assert g['buffers'][0]['byteLength']==l-n-28
with zipfile.ZipFile('../Starfall-Atlas.zip','w',zipfile.ZIP_DEFLATED) as z:
 for old in Path('v1').iterdir():z.write(old,old.as_posix())
 for p in Path('.').iterdir():
  if p.is_file() and p.name not in ('check.cjs','port.part'):z.write(p,p.name)
print(len(rows),zipfile.ZipFile('../Starfall-Atlas.zip').testzip())

from pathlib import Path
import json
p=Path('fleet.js')
s=p.read_text()
names=[l.split('|')[0] for l in Path('enemies.txt').read_text(encoding='utf-8-sig').splitlines()]
s=s.replace("'Last Dividend']","'Last Dividend',"+json.dumps(names)[1:]).replace('[0,7,18][F]','[0,7,18,35,39,46][F]').replace('[1,8,16][F]','[1,8,16,36,41,43][F]').replace('[5,12,6][F]','[5,12,6,37,42,45][F]')
s=s.replace(' return groups\n}',Path('../enemy.part').read_text(encoding='utf-8-sig')+'\n return groups\n}').replace('     fin([[-61','     if(s===1)fin([[-61').replace('     curve(40,[[-70','     if(s===1)curve(40,[[-70')
s=s.replace('function box(m,', '''// Map standard plate and trim parts to the enemy metal finishes.
 if(F>=3){
  const local=groups.slice();
  let map=[{0:35,1:36,23:32,3:36,29:36,5:37},{0:39,1:41,23:47,3:41,6:42},{0:46,1:43,23:18,3:43,29:43,5:45,6:44}][F-3];
  // Use explicit material IDs for the shared armor courses below.
 }
 function box(m,''')
s=s[:s.index(' // Map standard')]+s[s.index(' function box(m,'):]
s=s.replace('?(i%11===2?23:0)', '?(F>=3?(i%11===2?2:metal):(i%11===2?23:0))').replace('mode===0?1:2','mode===0?accent:2').replace('mode===0?23:28','mode===0?(F>=3?accent:23):28').replace('mode===0?3:26','mode===0?(F>=3?accent:3):26')
p.write_text(s)
p=Path('stations.js')
s=p.read_text().replace("'a9ff31']","'a9ff31','202835','d4884b','73fff1','248e96','c2b4e9','2547bc','773fa7','ff63c6','e7a442','be120e','ff6219','30282b','85e7ff']").replace('3,1,4];','3,1,4,0,1,4,5,0,1,3,4,1,5,4,0,5];')
p.write_text(s)
p=Path('Viewer.html')
s=p.read_text().replace("'Rustfang Corsairs']","'Rustfang Corsairs','Glass Revenants','Abyssal Brood','Iron Votaries']").replace('15,21]','15,21,27,33,39]').replace('"Consortium gun platform"]]','"Consortium gun platform"],...Array(3).fill(["Fighter","Bomber","Corvette","Frigate","Capital","Specialist"]).flat()]').replace("'#ffc27e']","'#ffc27e','#7bfff1','#efa5ff','#ffa15c']").replace("'Rustfang'][f]","'Rustfang','Revenants','Brood','Votaries'][f]").replace('if(mat==10)color','''if(mat==39 || mat==40 || mat==41)color+=vec3(.18,.38,.65)*pow(1.-abs(N.z),2.)+vec3(.17,.05,.16)*tex;
 if(mat==38)color+=vec3(.02,.35,.39)*(.3+tex);
 if(mat==44)color+=vec3(.39,.02,.005)*tex;
 if(mat==10)color''').replace('1px solid #273244}', '1px solid #273244}#tabs{display:flex;flex-wrap:wrap}').replace('31,34].includes','31,34,37,42,45].includes')
p.write_text(s)
p=Path('export.cjs')
p.write_text(p.read_text().replace('31,34].includes','31,34,37,42,45].includes').replace('i===3?.85','[3,36,43].includes(i)?.85').replace('i===13?.91:.36','i===13?.91:[38,39,47].includes(i)?.19:.36').replace('for(let d of [true,false]){','for(let d of [true,false]){\nif(process.argv.includes("--enemies")&&m<21)continue;'))
p=Path('atlas.py')
p.write_text(p.read_text().replace(" if i<3 else ''}<p>{body}","}<p>{body}").replace('Orbit the stations','Inspect all 36 ships and three stations'))
p=Path('check.cjs')
p.write_text(p.read_text().replace('i<21','i<39').replace('21 assets, 42','39 assets, 78').replace('if(i>=3)','if(i>=21)'))

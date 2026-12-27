"""Build the Human Navy and the Alien Conclave from the game's class baselines."""
from copy import deepcopy


# toughness by ship; measured with equal-number fights inside each class
TOUGH=dict(
    dart=1.09,delta_sabre=.8,glider=1.368,stingtail=.97,trisk=1.25,needlefish=1.018,
    anvil=1.283,gravedigger=.8,stingray=.8,bloat_ray=0.752,alien_maw=1.221,shroud=1.166,
    sawback=1.07,warhound=1.343,nightjar=0.888,talon=1.14,wasp_queen=0.927,hookbill=.85,
    longbow=0.996,hammerhead=1.13,tuning_fork=1.099,brickwork=0.88,vesper=1.09,
    split_crown=0.783,bellflower=0.736,sabre_ray=1.099,broken_ring=1.25,
    vengeance=0.811,ravager=1.26,widow=1.215,
    sovereign=1.615,citadel=1.32,trident_mass=1.189,orbital_hammer=1.601,warden_keel=1.54,umbra=1.238,
    tide_sovereign=0.794,sun_lance=0.792,orchid=.78,dread_maw=0.55,thorn_cathedral=1.199,brood_ark=0.645,
    eclipse_gate=0.761,basilisk=0.804,obelisk=0.898)

# How much longer everything lasts than the numbers in data/ and below say. It scales health, healing, and the
# attacks that belong to no gun (the Orbital Lance, mines, reactor blasts), so only the length of a fight changes.
HEALTH=1.5

def raise_health(data):
    data['health']=HEALTH
    for unit in [*data['ships'].values(),*data['structures'].values()]:
        for part in ('hull','armor','shield'): unit[part]=round(unit[part]*HEALTH)
        unit['shieldRegen']=round(unit['shieldRegen']*HEALTH,3)
        for part in ('repair','recharge'):
            if unit.get('aura',{}).get(part): unit['aura'][part]*=HEALTH

def expand_fleets(data):
    weapons = data['weapons']

    def gun(key, source, name, **stats):
        weapons[key] = dict(deepcopy(weapons[source]), name=name, **stats)

    gun('driver','r_siege','Spinal mass driver',damage=185,cooldown=8,burst=1,arc=.38,speed=310,spread=0,recoil=3)
    gun('heavy_driver','driver','Heavy spinal driver',damage=520,cooldown=10,range=160,recoil=5)
    gun('quad_cannon','r_siege','Quad siege cannons',damage=130,cooldown=5.6,burst=4,burstGap=.42,range=138,arc=.6,speed=230,spread=.006,splash=6,stagger=True,caliber=1.5)
    gun('nuclear','r_rocket','Nuclear torpedo',damage=650,cooldown=42,burst=1,splash=45,range=150,tracking=.65,spread=0)
    gun('quad_lance','d_mortar','Quad plasma lances',damage=96,cooldown=5.2,burst=4,burstGap=.36,range=134,arc=.6,speed=190,spread=.006,splash=7,stagger=True,effects={'burn':3})
    weapons['nuclear']['visual'].update(width=1.4,impact=25,light=90)
    gun('swarm','r_rocket','Swarm launcher',damage=10,burst=7,burstGap=.08,smoke=True)
    gun('guided','d_bolt','Guided plasma',type='missile',tracking=3,speed=95)
    weapons['guided']['visual']['trail']=[.1,.8,1]
    gun('shards','d_bolt','Crystal needles',damage=2.8,burst=3,burstGap=.09,cooldown=.8,shards=True)
    gun('orb','d_bomb','Burning plasma orb',damage=58,effects={'burn':3})
    gun('sweep','c_lance','Sweeping arc',duration=2.6,damage=95,sweep=True)
    gun('glass','sweep','Glassing lance',duration=4,damage=400,range=155,cooldown=11,effects={'burn':8})
    weapons['glass']['visual'].update(width=3,glow=5)
    # the plain hull of each class: what the ships below are built from, not ships themselves
    classes=[data['ships'].pop(k) for k in ('interceptor','bomber','gunship','frigate','capital','special')]
    data['factions']={}

    # Each row begins with the default fleet pick. Last four support ships
    # are branch exclusives, one per branch in order.
    human=[
        'dart:r_gun delta_sabre:swarm',
        'anvil:r_bomb gravedigger:r_siege stingray:swarm',
        'sawback:r_flak warhound:swarm nightjar:r_hook',
        'longbow:driver hammerhead:r_cannon tuning_fork:driver brickwork:r_siege vesper:r_cannon',
        'sovereign:heavy_driver citadel:r_siege trident_mass:r_siege orbital_hammer:heavy_driver warden_keel:r_cannon umbra:r_siege',
        'drop_carrier:r_flak flak_barge:r_flak siege_barge:nuclear minelayer:r_point field_tender:r_point']
    alien=[
        'glider:guided stingtail:shards trisk:d_bolt needlefish:shards',
        'bloat_ray:orb alien_maw:d_bomb shroud:guided',
        'talon:d_caster wasp_queen:shards hookbill:r_hook',
        'split_crown:sweep bellflower:orb sabre_ray:c_lance broken_ring:guided',
        'tide_sovereign:glass sun_lance:glass orchid:sweep dread_maw:glass thorn_cathedral:sweep',
        'spire_anchor:sweep mender_bloom:guided gravity_snare:orb phase_leaper:shards']
    branches=[
        ('line','Line Navy','+20% armour and +10% gun damage.','Planetary defence gun','orbital','Bombard the marked area after a delay.'),
        ('ops','Black Ops','Idle ships cloak. Siege barges carry nuclear torpedoes.','Blackout','vanish','Cloak nearby ships.'),
        ('militia','Colonial Militia','Ships cost 25% less and have 15% less hull.','Breakthrough','frenzy','Accelerate friendly weapons for 8 seconds.'),
        ('engineers','Fleet Engineers','Ships self-repair out of combat.','Deploy repair field','repairfield','Repair nearby allies for 15 seconds.'),
        ('zealot','The Zealot Order','Beams deal 25% more damage.','Fervour','frenzy','Accelerate friendly weapons for 8 seconds.'),
        ('artisans','The Artisans','+15% shields and passive hull repair.','Sanctuary','dome','Deploy a protective dome for 10 seconds.'),
        ('vassal','Vassal Swarm','Ships cost 30% less with 25% less shielding.','Swarm surge','frenzy','Accelerate friendly weapons for 8 seconds.'),
        ('silent','Silent Blades','Idle ships cloak and recloak faster.','Ambush','vanish','Cloak nearby ships.')]
    for race,rows in [('human',human),('alien',alien)]:
        navy=race=='human'
        groups=[]
        for tier,row in enumerate(rows):
            group=[]
            groups.append(group)
            for i,entry in enumerate(row.split()):
                key,primary=entry.split(':')
                group.append(key)
                ship=deepcopy(classes[tier])
                ship.update(name=key.removeprefix('alien_').replace('_',' ').title(),model=key,faction=race,systems=[])
                hp=ship['hull']+ship['armor']+ship['shield']
                ship.update(hull=round(hp*(.48 if navy else .475)),armor=round(hp*(.57 if navy else .09)),
                            shield=0 if navy else round(hp*.435),shieldRegen=0 if navy else ship['shieldRegen']*1.55)
                ship['speed']=round(ship['speed']*[1,1.08,.94,1.12,.9,1.05][i],2)
                for j,m in enumerate(ship['weapons']):
                    m['weapon']=primary if j==0 else ('r_point' if navy else 'd_point')
                if tier==0: ship['weapons']=ship['weapons'][:1]
                if tier==4: ship['weapons'][1]['weapon']='swarm' if navy else 'sweep'
                if key=='siege_barge': ship['per']=150
                if key=='vesper': ship.update(hull=round(ship['hull']*1.06),armor=round(ship['armor']*1.06))
                if key in ('nightjar','shroud','vesper','umbra'): ship['stealth']=True
                if primary=='orb': ship['cloud']=True
                if primary=='glass': ship['systems'].append('trail')
                if key in ('flak_barge','citadel','brickwork','sawback'): ship['systems'].append('intercept')
                if key in ('drop_carrier','warden_keel','orchid','wasp_queen','dread_maw'): ship['systems'].append('carrier')
                if key=='dread_maw': ship['wing']=3
                if key=='wasp_queen': ship['wing']=1
                if key in ('drop_carrier','hookbill'): ship['boarding']=True
                if key in ('field_tender','mender_bloom','bellflower'): ship['aura']=dict(radius=60,repair=14,recharge=0 if navy else 18)
                if key in ('gravity_snare','spire_anchor'): ship['aura']=dict(radius=68,slow=.48)
                data['ships'][key]=ship
                data['upgrades'][key]=[
                    dict(name='Reinforcement',text='+20% hull and armour',stats=dict(hull=1.2,armor=1.2)),
                    dict(name='Targeting',text='+12% weapon range',weapon=dict(range=1.12)),
                    dict(name='Overcharge',text='+25% damage',weapon=dict(damage=1.25))]
        # a heavy cruiser between the frigates and the capital ships
        def cruiser(key,base,weapon,**stats):
            ship=deepcopy(data['ships'][base])
            ship.update(name=key.title(),model=key,label='cruiser',turn=.42,accel=5,radius=17,
                        sight=155,cost=dict(alloy=1080,flux=420),buildTime=52,**stats)
            ship.pop('aura',None)
            ship['systems']=[]
            ship['weapons'][0]['weapon']=weapon
            data['ships'][key]=ship
            data['upgrades'][key]=deepcopy(data['upgrades'][base])
        if navy: cruiser('vengeance','hammerhead','quad_cannon',hull=1480,armor=1760,speed=9.8)
        else: cruiser('ravager','split_crown','quad_lance',hull=1490,armor=290,shield=1350,shieldRegen=17,speed=10.4)
        groups[3].append('vengeance' if navy else 'ravager')
        if not navy:
            # quicker and lighter than the Ravager
            cruiser('widow','sabre_ray','quad_lance',hull=1455,armor=270,shield=1415,shieldRegen=19,speed=11.2)
            groups[3].append('widow')
            hull,shield=(data['ships']['sun_lance'][k] for k in ('hull','shield'))
            for key,base,stats in [('brood_ark','orchid',dict(speed=5.9,wing=12)),
                                   ('eclipse_gate','sun_lance',dict(hull=hull-450,shield=shield+450)),
                                   ('basilisk','sun_lance',dict(hull=hull+450,shield=shield-450,speed=6.8)),
                                   ('obelisk','thorn_cathedral',dict(hull=round(hull*.92),shield=round(shield*.92),speed=5.8,aura=dict(radius=60,repair=0,recharge=7)))]:
                data['ships'][key]=dict(deepcopy(data['ships'][base]),name=key.replace('_',' ').title(),model=key,**stats)
                data['upgrades'][key]=deepcopy(data['upgrades'][base])
                groups[4].append(key)
        # how tough each ship is, tuned so that equal numbers of a class are an even fight between the two sides
        for key,k in TOUGH.items():
            ship=data['ships'].get(key)
            if ship and ship['faction']==race:
                for part in ('hull','armor','shield'): ship[part]=round(ship[part]*k)
        unique=groups[-1][-4:]
        units=[g[0] for g in groups[:5]]+[k for g in groups for k in g if k not in unique and k not in [r[0] for r in groups[:5]]]
        # fleet battles have no economy to even things out, so each branch is balanced for them alone
        tough=dict(line=.949,ops=1.165,militia=1.275,engineers=1.164,zealot=.959,artisans=.958,vassal=1.223,silent=1.048)
        subs={}
        for unit,(key,name,passive,title,effect,text) in zip(unique,branches[:4] if navy else branches[4:]):
            subs[key]=dict(name=name,unit=unit,passive=passive,durability=dict(line=1.05,ops=1.05,engineers=1.05,vassal=.9).get(key,1),fleetDurability=tough[key],
                ability=dict(name=title,text=text,flux=130,cooldown=85,radius=42,effect=effect))
        data['factions'][race]=dict(name='Human Navy' if navy else 'Alien Conclave',units=units,subs=subs,
            tech='Ballistics' if navy else 'Phase plasma',color=3 if navy else 4,
            hull=[.12,.14,.16] if navy else [.12,.035,.22],weaponColor=[1,.56,.15] if navy else [.1,.85,1],
            blurb='Damaged hulls hit harder. Drop Carriers board damaged targets.' if navy else 'Regenerating shields, cloaked fighters and phase jumps. Hookbills seize damaged ships.')
    raise_health(data)

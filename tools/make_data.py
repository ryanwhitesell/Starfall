# Writes data/*.json from the role templates and faction modifiers below.
# Balance changes belong here, then:  python tools/make_data.py && python build.py
import json
import math
import random
import pathlib

DATA = pathlib.Path(__file__).parent.parent / 'data'


def dump(name, obj):
    """One top-level entry per line keeps the files readable and diffable."""
    body = ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in obj.items())
    (DATA / f'{name}.json').write_text('{\n' + body + '\n}\n', encoding='utf8')


# ------------------------------------------------------------------ factions
FACTIONS = {
    'concord': {
        'name': 'Lumen Concord', 'tech': 'Lasers', 'hull': [0.115, 0.135, 0.18], 'color': 0,
        'favor': '', 'source': 'none', 'doctrine': '',
        'blurb': 'Laser weapons and strong shields. Its specialist ships are paid for in plain Alloy and Flux.',
        'units': ['sparrow', 'halberd', 'sentinel', 'resolve', 'dawnbringer', 'warden'],
        'weaponColor': [0.15, 0.85, 1.0],
    },
    'dominion': {
        'name': 'Hollow Dominion', 'tech': 'Plasma', 'hull': [0.048, 0.036, 0.06], 'color': 1,
        'favor': 'Tithe', 'source': 'kills', 'doctrine': 'doctrine_dominion',
        'blurb': 'Plasma weapons that burst on impact, and large swarms. Earns Tithe by destroying the enemy.',
        'units': ['needle', 'maw', 'thorn', 'ossuary', 'throne', 'cantor'],
        'weaponColor': [0.85, 0.2, 1.0],
    },
    'corsairs': {
        'name': 'Rustfang Corsairs', 'tech': 'Ballistics', 'hull': [0.105, 0.098, 0.088], 'color': 2,
        'favor': 'Plunder', 'source': 'derelict', 'doctrine': 'doctrine_corsairs',
        'blurb': 'Autocannon and bombs, fast and cheap. Earns Plunder by holding Derelicts.',
        'units': ['jackal', 'cutlass', 'brawler', 'marauder', 'leviathan', 'magpie'],
        'weaponColor': [1.0, 0.62, 0.18],
    },
}
FACTION_MODS = {
    'concord': {'hull': 0.95, 'armor': 1.0, 'shield': 1.25, 'speed': 1.0, 'cost': 1.0, 'squad': 1.0},
    'dominion': {'hull': 0.92, 'armor': 0.95, 'shield': 0.75, 'speed': 1.0, 'cost': 1.0, 'squad': 1.0},
    'corsairs': {'hull': 1.0, 'armor': 0.85, 'shield': 0.8, 'speed': 1.12, 'cost': 0.88, 'squad': 1.0},
}

# found by simulating mirrored fleet battles until no faction is favoured
DURABILITY = {'concord': 0.862, 'dominion': 1.265, 'corsairs': 0.937}

# ------------------------------------------------------------------ weapons
# vs: damage multiplier against [small craft, corvettes, large ships, buildings]
V_FIGHTER, V_BOMB, V_GUNSHIP = [1.0, 0.8, 0.45, 0.4], [0.3, 0.85, 1.35, 1.7], [1.5, 1.0, 0.6, 0.5]
V_FRIGATE, V_CAPITAL, V_POINT = [0.45, 1.3, 1.1, 0.9], [0.25, 0.9, 1.35, 1.3], [1.4, 0.8, 0.3, 0.3]
V_HEAVY = [0.35, 1.1, 1.3, 1.0]


def weapon(name, kind, damage_type, damage, cooldown, rng, vs, color, speed=0, burst=1, gap=0.08, splash=0,
           spread=0.02, arc=0.4, width=0.3, length=3, glow=3.0, impact=1.4, light=8, **extra):
    w = {'name': name, 'type': kind, 'damageType': damage_type, 'damage': damage, 'cooldown': cooldown, 'range': rng, 'vs': vs,
         'arc': arc, 'visual': {'color': color, 'glow': glow, 'width': width, 'length': length, 'impact': impact, 'light': light}}
    if kind == 'beam':
        w['duration'] = extra.pop('duration', 1.2)
    else:
        w.update(speed=speed, spread=spread, burst=burst, burstGap=gap)
    if splash:
        w['splash'] = splash
    if 'tracking' in extra:
        w['tracking'] = extra.pop('tracking')
        w['visual']['trail'] = extra.pop('trail')
    if 'effects' in extra:
        w['effects'] = extra.pop('effects')
    assert not extra, extra
    return w


CYAN, TEAL, AZURE = [0.2, 0.85, 1.0], [0.3, 1.0, 0.85], [0.45, 0.65, 1.0]
VIOLET, MAGENTA, ACID = [0.7, 0.25, 1.0], [1.0, 0.18, 0.75], [0.45, 1.0, 0.25]
AMBER, GOLD, FIRE = [1.0, 0.62, 0.18], [1.0, 0.82, 0.4], [1.0, 0.38, 0.08]

WEAPONS = {
    # Concord: lasers
    'c_laser': weapon('Pulse Laser', 'pulse', 'thermal', 3.3, 0.5, 62, V_FIGHTER, CYAN, speed=260, burst=2, width=0.24, length=7, glow=3.6),
    'c_torp': weapon('Photon Torpedo', 'missile', 'thermal', 72, 6.0, 108, V_BOMB, AZURE, speed=46, splash=6, arc=1.0, width=0.6, impact=4.5, light=22, tracking=1.6, trail=[0.2, 0.45, 1.0]),
    'c_turret': weapon('Twin Laser Turret', 'pulse', 'thermal', 5.2, 0.46, 72, V_GUNSHIP, TEAL, speed=240, burst=2, arc=3.2, width=0.3, length=7),
    'c_lance': weapon('Dawn Lance', 'beam', 'thermal', 70, 4.0, 115, V_FRIGATE, TEAL, arc=3.2, width=0.9, impact=3, light=30, effects={'armorShred': 0.25}),
    'c_siege': weapon('Sunspear', 'beam', 'thermal', 280, 6.5, 155, V_CAPITAL, [0.55, 0.95, 1.0], duration=2.0, arc=3.2, width=2.2, impact=6, light=55, effects={'armorShred': 0.3}),
    'c_point': weapon('Point Laser', 'pulse', 'thermal', 3.0, 0.4, 66, V_POINT, CYAN, speed=260, arc=3.2, width=0.22, length=5),
    'c_warden': weapon('Aegis Lance', 'beam', 'thermal', 90, 3.6, 110, V_FRIGATE, [0.7, 1.0, 0.9], arc=3.2, width=1.1, impact=3, light=30),
    # Dominion: plasma
    'd_bolt': weapon('Plasma Spitter', 'plasma', 'plasma', 6.6, 0.55, 55, V_FIGHTER, VIOLET, speed=125, width=0.55, length=1.2, glow=3.2),
    'd_bomb': weapon('Plasma Charge', 'bomb', 'plasma', 82, 6.2, 92, V_BOMB, MAGENTA, speed=58, splash=10, arc=0.8, width=1.5, impact=6, light=30),
    'd_caster': weapon('Plasma Caster', 'plasma', 'plasma', 25, 0.9, 68, V_GUNSHIP, MAGENTA, speed=130, splash=4.5, arc=3.2, width=0.85, length=1.5, impact=2.5),
    'd_lance': weapon('Ion Lance', 'beam', 'ion', 70, 4.3, 112, V_FRIGATE, VIOLET, duration=1.5, arc=3.2, width=1.0, impact=3, light=30, effects={'slow': 0.4}),
    'd_mortar': weapon('Star Mortar', 'plasma', 'plasma', 165, 3.4, 150, V_CAPITAL, [1.0, 0.35, 0.9], speed=92, splash=15, arc=3.2, width=3.2, length=4, impact=10, light=50),
    'd_point': weapon('Spore Guns', 'plasma', 'plasma', 3.2, 0.44, 62, V_POINT, ACID, speed=150, arc=3.2, width=0.35, length=1),
    'd_cantor': weapon('Dirge Orb', 'plasma', 'plasma', 70, 2.4, 105, V_FRIGATE, ACID, speed=85, splash=10, arc=3.2, width=2.2, length=3, impact=7, light=35),
    # Corsairs: bullets and bombs
    'r_gun': weapon('Autocannon', 'bullet', 'kinetic', 1.55, 0.44, 55, V_FIGHTER, AMBER, speed=205, burst=4, gap=0.05, spread=0.045, width=0.14, length=3.4, glow=3.4, impact=0.9, light=5),
    'r_bomb': weapon('Iron Bombs', 'bomb', 'explosive', 40, 5.6, 82, V_BOMB, FIRE, speed=55, burst=3, gap=0.18, splash=8, spread=0.09, arc=0.8, width=0.9, impact=5, light=24),
    'r_flak': weapon('Flak Cannon', 'bullet', 'explosive', 17, 0.72, 66, V_GUNSHIP, GOLD, speed=150, splash=5, spread=0.05, arc=3.2, width=0.4, length=2.4, impact=2.6),
    'r_cannon': weapon('Broadside Cannons', 'bullet', 'kinetic', 14, 2.5, 106, V_FRIGATE, AMBER, speed=190, burst=4, gap=0.12, spread=0.025, arc=3.2, width=0.55, length=8, glow=4, impact=2.2, light=14),
    'r_siege': weapon('Siege Battery', 'bullet', 'explosive', 70, 4.0, 142, V_CAPITAL, GOLD, speed=155, burst=3, gap=0.3, splash=9, spread=0.03, arc=3.2, width=1.1, length=11, glow=4.5, impact=6, light=30),
    'r_rocket': weapon('Rocket Pods', 'missile', 'explosive', 17, 6.0, 90, V_GUNSHIP, FIRE, speed=60, burst=4, gap=0.12, splash=4, spread=0.6, arc=1.2, width=0.34, impact=2.4, light=12, tracking=1.8, trail=FIRE),
    'r_point': weapon('Scatter Guns', 'bullet', 'kinetic', 1.25, 0.48, 62, V_POINT, AMBER, speed=205, burst=3, gap=0.05, spread=0.07, arc=3.2, width=0.13, length=3),
    'r_hook': weapon('Harpoon Cannon', 'bullet', 'kinetic', 55, 2.2, 95, V_FRIGATE, GOLD, speed=200, arc=3.2, width=0.6, length=9, impact=3, light=16, effects={'slow': 0.55}),
}

WEAPONS.update({
    'c_lancer': weapon('Starpiercer', 'pulse', 'thermal', 150, 4.6, 165, V_CAPITAL, [0.75, 0.95, 1.0], speed=520, arc=3.2, width=0.9, length=26, glow=5, impact=5, light=34, effects={'pierce': True}),
    'd_blight': weapon('Blight Sacs', 'bomb', 'plasma', 24, 5.0, 90, V_BOMB, ACID, speed=56, splash=9, spread=0.05, arc=1.0, width=1.1, impact=4.5, light=20),
    'd_eraser': weapon('Null Beam', 'beam', 'ion', 34, 3.0, 76, V_GUNSHIP, [0.45, 0.3, 1.0], duration=1.0, arc=3.2, width=0.7, impact=2.5, light=18, effects={'jam': 0.35}),
    'r_ripper': weapon('Sawn-off Guns', 'bullet', 'kinetic', 2.6, 0.55, 42, V_GUNSHIP, [1.0, 0.3, 0.1], speed=190, burst=4, gap=0.05, spread=0.09, arc=1.4, width=0.2, length=3),
    'r_wraith': weapon('Ghost Torpedo', 'missile', 'explosive', 44, 5.5, 95, V_FRIGATE, [0.3, 1.0, 0.7], speed=52, splash=4, arc=1.2, width=0.5, impact=4, light=18, tracking=1.7, trail=[0.2, 0.8, 0.55]),
})

# defence towers come in the faction's own technology
for fac, tech in (('concord', 'c'), ('dominion', 'd'), ('corsairs', 'r')):
    color = FACTIONS[fac]['weaponColor']
    pd_kind, pd_type, heavy_kind = {'c': ('pulse', 'thermal', 'pulse'), 'd': ('plasma', 'plasma', 'plasma'), 'r': ('bullet', 'kinetic', 'bullet')}[tech]
    WEAPONS[f'pd_{fac}'] = weapon('Point Defence Guns', pd_kind, pd_type, 3.2 if tech != 'r' else 1.6, 0.16 if tech != 'r' else 0.22, 76,
                                  V_POINT, color, speed={'c': 260, 'd': 160, 'r': 210}[tech], burst=1 if tech != 'r' else 3, gap=0.05,
                                  spread=0.03, width=0.4 if tech == 'd' else 0.24, length=1 if tech == 'd' else 4)
    WEAPONS[f'heavy_{fac}'] = weapon({'c': 'Siege Laser', 'd': 'Plasma Cannon', 'r': 'Rail Gun'}[tech], heavy_kind,
                                     {'c': 'thermal', 'd': 'plasma', 'r': 'kinetic'}[tech], 88 if tech != 'd' else 78, 2.0, 138, V_HEAVY, color,
                                     speed={'c': 380, 'd': 130, 'r': 360}[tech], splash=6 if tech == 'd' else 0, spread=0.004, arc=0.16,
                                     width=2.0 if tech == 'd' else 0.7, length=3 if tech == 'd' else 18, glow=4.5, impact=4.5, light=26)
    WEAPONS[f'battery_{fac}'] = weapon({'c': 'Seeker Array', 'd': 'Spore Launcher', 'r': 'Missile Rack'}[tech], 'missile', 'explosive', 30, 3.3, 132,
                                       [0.8, 1.0, 1.0, 0.8], color, speed=50, burst=3, gap=0.22, splash=7, spread=0.8, arc=0.6, width=0.55,
                                       impact=3.8, light=18, tracking=1.9, trail=color)

# ------------------------------------------------------------------ units
ROLES = {
    'interceptor': dict(size='small', fighter=True, squad=8, hull=52, armor=16, shield=32, regen=2.0, speed=34, turn=2.9, accel=40, radius=2.1, sight=100, alloy=200, flux=0, time=14, at='shipyard'),
    'bomber': dict(size='small', fighter=True, squad=4, hull=100, armor=55, shield=45, regen=2.5, speed=24, turn=1.7, accel=24, radius=2.9, sight=115, alloy=260, flux=30, time=18, at='shipyard'),
    'gunship': dict(size='medium', fighter=False, squad=3, hull=260, armor=150, shield=120, regen=4, speed=20, turn=1.2, accel=16, radius=4.4, sight=110, alloy=330, flux=60, time=22, at='shipyard'),
    'frigate': dict(size='large', fighter=False, squad=1, hull=950, armor=520, shield=460, regen=8, speed=12, turn=0.55, accel=7, radius=9.8, sight=140, alloy=620, flux=220, time=34, at='drydock'),
    'capital': dict(size='large', fighter=False, squad=1, hull=3300, armor=1900, shield=1700, regen=18, speed=7, turn=0.28, accel=3, radius=28, sight=170, alloy=1700, flux=750, time=75, at='drydock'),
    'special': dict(size='large', fighter=False, squad=1, hull=1500, armor=750, shield=900, regen=14, speed=13, turn=0.6, accel=8, radius=12, sight=150, alloy=500, flux=200, time=40, at='drydock', favor=100),
}
ROLE_ORDER = ['interceptor', 'bomber', 'gunship', 'frigate', 'capital', 'special']

NAMES = {
    'sparrow': 'Sparrow', 'halberd': 'Halberd', 'sentinel': 'Sentinel', 'resolve': 'Resolve', 'dawnbringer': 'Dawnbringer', 'warden': 'Warden',
    'needle': 'Needle', 'maw': 'Maw', 'thorn': 'Thorn', 'ossuary': 'Ossuary', 'throne': 'Throne', 'cantor': 'Cantor',
    'jackal': 'Jackal', 'cutlass': 'Cutlass', 'brawler': 'Brawler', 'marauder': 'Marauder', 'leviathan': 'Leviathan', 'magpie': 'Magpie',
}


def mounts(role, radius):
    """Gun positions [forward, up, side] in model space."""
    r = radius
    return {
        'interceptor': [[r * 0.6, -0.1, r * 0.42], [r * 0.6, -0.1, -r * 0.42]],
        'bomber': [[r * 0.3, -0.6, 0.0]],
        'gunship': [[r * 0.2, r * 0.45, r * 0.3], [-r * 0.3, r * 0.45, -r * 0.3]],
        'frigate': [[r * 0.9, 0.7, 0.0], [r * 0.15, r * 0.24, r * 0.22], [-r * 0.45, r * 0.24, -r * 0.22]],
        'capital': [[r * 0.95, 1.2, 0.0], [r * 0.3, r * 0.22, r * 0.2], [-r * 0.1, r * 0.22, -r * 0.2], [-r * 0.55, r * 0.2, r * 0.25]],
        'special': [[r * 0.8, 1.0, 0.0], [-r * 0.2, r * 0.3, r * 0.25], [-r * 0.2, r * 0.3, -r * 0.25]],
    }[role]


LOADOUT = {
    'sparrow': ['c_laser', 'c_laser'], 'halberd': ['c_torp'], 'sentinel': ['c_turret', 'c_turret'],
    'resolve': ['c_lance', 'c_point', 'c_point'], 'dawnbringer': ['c_siege', 'c_turret', 'c_turret', 'c_point'], 'warden': ['c_warden', 'c_point', 'c_point'],
    'needle': ['d_bolt', 'd_bolt'], 'maw': ['d_bomb'], 'thorn': ['d_caster', 'd_point'],
    'ossuary': ['d_lance', 'd_point', 'd_point'], 'throne': ['d_mortar', 'd_caster', 'd_caster', 'd_point'], 'cantor': ['d_cantor', 'd_point', 'd_point'],
    'jackal': ['r_gun', 'r_gun'], 'cutlass': ['r_bomb'], 'brawler': ['r_flak', 'r_rocket'],
    'marauder': ['r_cannon', 'r_point', 'r_point'], 'leviathan': ['r_siege', 'r_cannon', 'r_cannon', 'r_point'], 'magpie': ['r_hook', 'r_point', 'r_point'],
}

# Corsair hulls are built bigger than everyone else's
SIZE = {'corsairs': 1.4}

SHIPS = {}
for fac, info in FACTIONS.items():
    m = dict(FACTION_MODS[fac])
    for k in ('hull', 'armor', 'shield'):
        m[k] *= DURABILITY[fac]
    for role, uid in zip(ROLE_ORDER, info['units']):
        t = ROLES[role]
        squad = t['squad']
        hp = 1.0
        if fac == 'dominion' and role == 'interceptor':
            squad, hp = 9, 0.88
        cost = {'alloy': round(t['alloy'] * m['cost'] / 10) * 10, 'flux': round(t['flux'] * m['cost'] / 10) * 10}
        if 'favor' in t:
            if fac == 'concord':
                # no Accord any more: the same ship is paid for in Alloy and Flux
                cost['alloy'] += t['favor'] * 5
                cost['flux'] += t['favor'] * 3
            else:
                cost['favor'] = t['favor']
        ship = {
            'name': NAMES[uid], 'role': role, 'faction': fac, 'model': uid, 'size': t['size'], 'fighter': t['fighter'], 'squad': squad,
            'hull': round(t['hull'] * m['hull'] * hp), 'armor': round(t['armor'] * m['armor'] * hp), 'shield': round(t['shield'] * m['shield'] * hp),
            'shieldRegen': t['regen'], 'speed': round(t['speed'] * m['speed'], 1), 'turn': t['turn'], 'accel': t['accel'],
            'radius': round(t['radius'] * SIZE.get(fac, 1), 1), 'sight': t['sight'], 'cost': cost, 'buildTime': t['time'], 'builtAt': t['at'],
            'weapons': [{'weapon': w, 'at': [round(v, 2) for v in mounts(role, round(t['radius'] * SIZE.get(fac, 1), 1))[i]]} for i, w in enumerate(LOADOUT[uid])],
        }
        SHIPS[uid] = ship

SHIPS['warden']['aura'] = {'radius': 55, 'recharge': 16}
SHIPS['cantor']['aura'] = {'radius': 60, 'slow': 0.25}
SHIPS['magpie']['capture'] = 80
SHIPS['magpie']['speed'] = 19

# the six flagships and specialists that sub-factions add; each faction's original special is the third
def specialist(uid, name, faction, base, guns, favor, per=None, **stats):
    ship = json.loads(json.dumps(SHIPS[base]))
    ship.update(name=name, model=uid, faction=faction, role='special', **stats)
    if faction == 'concord':
        ship['cost'] = {'alloy': ship['cost']['alloy'] + favor * 5, 'flux': ship['cost']['flux'] + favor * 3}
    else:
        ship['cost'] = {'alloy': ship['cost']['alloy'], 'flux': ship['cost']['flux'], 'favor': favor}
    if per:
        ship['per'] = per
    r = ship['radius']
    spots = [[r * 0.7, 0.4, 0.0], [-r * 0.2, r * 0.3, r * 0.3], [-r * 0.2, r * 0.3, -r * 0.3]]
    ship['weapons'] = [{'weapon': w, 'at': [round(v, 2) for v in spots[i]]} for i, w in enumerate(guns)]
    SHIPS[uid] = ship


def scaled(base, k):
    return {key: round(SHIPS[base][key] * k) for key in ('hull', 'armor', 'shield')}


for uid in ('warden', 'cantor', 'magpie'):
    SHIPS[uid]['per'] = 150
specialist('mender', 'Mender', 'concord', 'resolve', ['c_point', 'c_point'], 70, per=100, **scaled('resolve', 0.95),
           aura={'radius': 60, 'repair': 22}, radius=10.5, speed=13)
specialist('lancer', 'Lancer', 'concord', 'resolve', ['c_lancer'], 55, per=50, **scaled('resolve', 0.6),
           radius=9.0, speed=12, sight=185)
specialist('rotwing', 'Rotwing', 'dominion', 'thorn', ['d_blight'], 30, **scaled('thorn', 0.9),
           radius=4.6, cloud=True, squad=3, builtAt='shipyard')
specialist('eraser', 'Eraser', 'dominion', 'thorn', ['d_eraser', 'd_eraser'], 40, **scaled('thorn', 0.95),
           radius=4.2, stealth=True, squad=2, builtAt='shipyard', speed=23)
specialist('ripper', 'Ripper', 'corsairs', 'brawler', ['r_ripper', 'r_ripper'], 30, **scaled('brawler', 1.15),
           radius=6.4, ram=55, squad=3, builtAt='shipyard', speed=29, turn=1.7)
specialist('wraith', 'Wraith', 'corsairs', 'jackal', ['r_wraith'], 22, **scaled('jackal', 1.5),
           radius=3.6, stealth=True, squad=6, builtAt='shipyard', speed=34)

# ------------------------------------------------------------------ sub-factions
def subfaction(name, unit, passive, ability, text, flux, cooldown, radius, effect):
    return {'name': name, 'unit': unit, 'passive': passive,
            'ability': {'name': ability, 'text': text, 'flux': flux, 'cooldown': cooldown, 'radius': radius, 'effect': effect}}


SUBS = {
    'concord': {
        'aegis': subfaction('Aegis Order', 'warden', 'Ship shields are 15% stronger.',
                            'Bulwark', 'A dome that stops incoming fire for 10 seconds.', 100, 65, 40, 'dome'),
        'verdant': subfaction('Verdant Fleet', 'mender', 'Ships slowly repair themselves at all times.',
                              'Bloom', 'Repairs every friendly ship and building in the area.', 120, 70, 45, 'bloom'),
        'starwatch': subfaction('Starwatch', 'lancer', 'Weapons reach 6% further and sensors 25% further.',
                                'Farsight', 'Marks an area: enemies there are revealed and take 30% more damage.', 90, 60, 55, 'mark'),
    },
    'dominion': {
        'choir': subfaction('The Choir', 'cantor', 'Ships grouped together deal 10% more damage.',
                            'Dissonance', 'Enemy ships in the area deal half damage and their abilities are delayed.', 120, 75, 50, 'weaken'),
        'blight': subfaction('Blight Forge', 'rotwing', 'Weapons corrode unshielded targets.',
                             'Plague Cloud', 'A lingering cloud that eats away at enemies.', 130, 75, 34, 'plague'),
        'nullcourt': subfaction('Null Court', 'eraser', 'Weapons deal 25% more damage to shields.',
                                'Silence', 'An EMP that stops enemy guns for 5 seconds.', 130, 80, 40, 'silence'),
    },
    'corsairs': {
        'redjaw': subfaction('Redjaw Clan', 'ripper', 'Weapons deal 25% more damage to buildings.',
                             'Blood Frenzy', 'Friendly ships fire 60% faster for 8 seconds.', 100, 70, 60, 'frenzy'),
        'ghost': subfaction('Ghost Tide', 'wraith', 'Ships cloak while they wait.',
                            'Vanish', 'Cloaks friendly ships in the area for 14 seconds.', 90, 60, 50, 'vanish'),
        'barons': subfaction('Scrap Barons', 'magpie', 'Ships salvage nearby wrecks for Alloy.',
                             'Jury-Rig', 'Wrecks in the area fight for you for 30 seconds.', 150, 100, 55, 'juryrig'),
    },
}
# found by simulating thousands of full computer-vs-computer matches between sub-factions
SUB_DURABILITY = {'aegis': 1.017, 'verdant': 1.113, 'starwatch': 1.027, 'choir': 1.052, 'blight': 1.057, 'nullcourt': 1.039, 'redjaw': 1.07, 'ghost': 1.176, 'barons': 0.81}
# Fleet battles are a single clash with no economy, so they are balanced separately
FLEET_DURABILITY = {'aegis': 0.969, 'verdant': 1.044, 'starwatch': 0.969, 'choir': 1.004, 'blight': 1.003, 'nullcourt': 0.978, 'redjaw': 1.036, 'ghost': 1.036, 'barons': 1.031}
# Alloy a Scrap Barons fleet strips from one wreck every half second
SUBS['corsairs']['barons']['salvage'] = 0.45
for fac, subs in SUBS.items():
    FACTIONS[fac]['subs'] = subs
    for sid, sub in subs.items():
        sub['durability'] = SUB_DURABILITY[sid]
        sub['fleetDurability'] = FLEET_DURABILITY[sid]
    FACTIONS[fac]['units'] = FACTIONS[fac]['units'][:5]

# ------------------------------------------------------------------ structures
def building(name, kind, info, hull, armor, shield, radius, alloy, flux, time, power, model, **extra):
    d = {'name': name, 'kind': kind, 'model': model, 'info': info, 'hull': hull, 'armor': armor, 'shield': shield, 'shieldRegen': 5,
         'radius': radius, 'sight': 70, 'turn': 0, 'buildRange': 75, 'cost': {'alloy': alloy, 'flux': flux}, 'buildTime': time,
         'power': power, 'size': 'structure', 'weapons': []}
    d.update(extra)
    return d


STRUCTURES = {
    'nexus': building('Command Nexus', 'nexus', 'Headquarters. Lose your last one and you are out.', 4200, 2600, 1800, 32, 0, 0, 1, 16, 'nexus',
                      shieldRegen=14, sight=100, buildRange=160, income={'alloy': 3, 'flux': 0.6}),
    'extractor': building('Alloy Extractor', 'resource', 'Mines Alloy. Build on an asteroid field.', 420, 220, 150, 7, 150, 0, 12, -2, 'extractor', extracts='alloy', rate=6),
    'siphon': building('Flux Siphon', 'resource', 'Draws Flux. Build on a nebula cloud.', 420, 220, 150, 7, 200, 0, 14, -2, 'siphon', extracts='flux', rate=2.2),
    'salvage': building('Salvage Array', 'resource', 'Turns nearby wrecks into Alloy.', 420, 220, 150, 7, 150, 0, 12, -2, 'salvage', reach=90, salvage=10),
    'reactor': building('Reactor', 'resource', 'Supplies Power. Towers and factories slow down when you run short.', 650, 330, 220, 9, 200, 0, 14, 16, 'reactor'),
    'market': building('Trade Hub', 'resource', 'A steady income of Alloy and a little Flux wherever you build it. Costs Power. Limit of five.', 520, 280, 200, 8, 350, 0, 16, -3, 'market',
                       trade=2.4, tradeFlux=0.35, limit=5),
    'shipyard': building('Shipyard', 'production', 'Builds fighters, bombers and gunships.', 1200, 600, 400, 15, 300, 0, 20, -4, 'shipyard'),
    'drydock': building('Capital Drydock', 'production', 'Builds frigates, capital ships and your faction flagship. Needs a Shipyard.', 2400, 1300, 900, 24, 600, 200, 36, -7, 'drydock', requires='shipyard'),
    'lab': building('Laboratory', 'research', 'Produces Data and researches upgrades.', 700, 350, 280, 10, 250, 0, 18, -3, 'lab', dataRate=1.5),
    'forge': building('Weapon Forge', 'research', 'Its upgrades raise the damage of all your weapons.', 900, 500, 300, 11, 250, 60, 20, -3, 'forge'),
    'bay': building('Engineering Bay', 'research', 'Its upgrades toughen all your ships.', 900, 500, 300, 11, 250, 0, 20, -3, 'bay'),
    'pdturret': building('Point Defence', 'defence', 'Small, fast guns against fighters and bombers.', 420, 240, 150, 4.2, 140, 0, 9, -2, 'pdturret',
                         turn=4, sight=88, weapons=[{'weapon': 'pd', 'at': [3.4, 4.6, 0.8]}, {'weapon': 'pd', 'at': [3.4, 4.6, -0.8]}]),
    'battery': building('Missile Battery', 'defence', 'Homing missiles with area damage.', 650, 380, 220, 6.5, 250, 60, 18, -4, 'battery',
                        turn=2.5, sight=132, weapons=[{'weapon': 'battery', 'at': [2.0, 8.0, 2.0]}, {'weapon': 'battery', 'at': [2.0, 8.0, -2.0]}]),
    'bastion': building('Heavy Bastion', 'defence', 'A large long-range gun against warships.', 1500, 1000, 500, 10, 360, 120, 26, -5, 'bastion',
                        turn=1.5, sight=140, weapons=[{'weapon': 'heavy', 'at': [12.0, 9.0, 1.2]}, {'weapon': 'heavy', 'at': [12.0, 9.0, -1.2]}]),
    'pylon': building('Shield Pylon', 'defence', 'Recharges the shields of nearby allies.', 550, 300, 500, 5.5, 200, 80, 16, -4, 'pylon', aura={'radius': 55, 'recharge': 20}),
    'disruptor': building('Disruptor Spire', 'defence', 'Slows nearby enemies.', 600, 300, 250, 5.5, 250, 120, 18, -4, 'disruptor', aura={'radius': 72, 'slow': 0.38}),
}


# ------------------------------------------------------------------ upgrades
def up(name, text, **mods):
    return {'name': name, 'text': text, **mods}


def stats(**kw):
    return {'stats': kw}


TOUGH = stats(hull=1.3, armor=1.3)
U = {}
# unit upgrades: two numeric tiers and one that changes how the unit plays
U['sparrow'] = [up('Vector thrusters', '+18% speed and agility', **stats(speed=1.18, turn=1.15, accel=1.2)), up('Focused emitters', '+20% laser damage', weapon={'damage': 1.2}), up('Evasive roll', 'Dodges half of all missiles', flags=['evade'])]
U['needle'] = [up('Brood vats', 'Squadrons cost 10% less', costScale=0.9), up('Larger swarm', '+1 ship per squadron', add={'squad': 1}), up('Death burst', 'Explodes when destroyed', flags=['explode'])]
U['jackal'] = [up('Afterburners', '+18% speed and agility', **stats(speed=1.18, turn=1.15, accel=1.25)), up('Shredder rounds', 'Longer bursts', weaponAdd={'burst': 1}), up('Slippery', 'Dodges half of all missiles', flags=['evade'])]
U['halberd'] = [up('Bigger warheads', '+20% torpedo damage', weapon={'damage': 1.2}), up('Armoured cockpit', '+30% hull and armour', **TOUGH), up('Shield piercing', 'Half the damage ignores armour', flags=['pierce'])]
U['maw'] = [up('Denser plasma', '+20% charge damage', weapon={'damage': 1.2}), up('Chitin plating', '+30% hull and armour', **TOUGH), up('Plasma pools', 'Charges leave a burning field', flags=['trail'])]
U['cutlass'] = [up('Heavier bombs', '+20% bomb damage', weapon={'damage': 1.2}), up('Welded plating', '+30% hull and armour', **TOUGH), up('Cluster bombs', '+70% blast radius', weapon={'splash': 1.7})]
U['sentinel'] = [up('Reinforced frame', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Overcharged turrets', '+22% damage', weapon={'damage': 1.22}), up('Missile screen', 'Shoots down incoming missiles', flags=['intercept'])]
U['thorn'] = [up('Thick spines', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Hotter plasma', '+22% damage', weapon={'damage': 1.22}), up('Regrowth', 'Repairs itself out of combat', flags=['repair'])]
U['brawler'] = [up('Scrap armour', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Bigger magazines', '+22% damage', weapon={'damage': 1.22}), up('Boosters', '+25% speed', **stats(speed=1.25, accel=1.3))]
U['resolve'] = [up('Reinforced hull', '+30% hull and armour', **TOUGH), up('Focusing array', '+20% lance range', weapon={'range': 1.2}, only='beam'), up('Split beam', 'The lance also strikes a second target', flags=['split'])]
U['ossuary'] = [up('Bone lattice', '+30% hull and armour', **TOUGH), up('Greater ion lance', '+20% lance damage', weapon={'damage': 1.2}, only='beam'), up('Searing trail', 'The lance leaves a damaging field', flags=['trail'])]
U['marauder'] = [up('Iron belt', '+30% hull and armour', **TOUGH), up('Long barrels', '+15% range', weapon={'range': 1.15}, stats={'sight': 1.15}), up('Extra broadside', '+2 shells per volley', weaponAdd={'burst': 2})]
U['dawnbringer'] = [up('Citadel plating', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Solar capacitors', '+20% damage', weapon={'damage': 1.2}), up('Twin Sunspear', 'Burns a second target', flags=['split'])]
U['throne'] = [up('Living hull', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Volatile core', '+20% damage', weapon={'damage': 1.2}), up('Hive carrier', 'Spawns Needle squadrons while below your unit cap', flags=['carrier'])]
U['leviathan'] = [up('Triple plating', '+25% hull and armour', **stats(hull=1.25, armor=1.25)), up('Heavy shells', '+20% damage', weapon={'damage': 1.2}), up('Hidden decks', 'Launches Jackal squadrons while below your unit cap', flags=['carrier'])]
U['warden'] = [up('Wider aegis', '+30% field radius', aura={'radius': 1.3}), up('Bright aegis', '+60% shield recharge', aura={'recharge': 1.6}), up('Citadel', '+35% hull, armour and shield', **stats(hull=1.35, armor=1.35, shield=1.35))]
U['cantor'] = [up('Wider chorus', '+30% field radius', aura={'radius': 1.3}), up('Deeper dirge', 'Slows much more', aura={'slow': 1.6}), up('Crescendo', '+35% damage', weapon={'damage': 1.35})]
U['magpie'] = [up('Long hooks', '+30% capture reach', **stats(capture=1.3)), up('Stripped engines', '+25% speed', **stats(speed=1.25, accel=1.3)), up('Grand heist', 'Captures far more often', flags=['heist'])]

U['mender'] = [up('More drones', '+35% repair rate', aura={'repair': 1.35}), up('Wide bloom', '+30% repair radius', aura={'radius': 1.3}), up('Living hull', '+35% hull, armour and shield', **stats(hull=1.35, armor=1.35, shield=1.35))]
U['lancer'] = [up('Long barrel', '+12% range', weapon={'range': 1.12}, stats={'sight': 1.12}), up('Charged core', '+20% damage', weapon={'damage': 1.2}), up('Through-shot', 'Shots pass through a line of ships', flags=['through'])]
U['rotwing'] = [up('Bigger cloud', '+35% blast radius', weapon={'splash': 1.35}), up('Thick shell', '+30% hull and armour', **TOUGH), up('Virulence', '+35% damage', weapon={'damage': 1.35})]
U['eraser'] = [up('Quiet drive', '+18% speed', **stats(speed=1.18, turn=1.15, accel=1.2)), up('Long silence', '+25% damage', weapon={'damage': 1.25}), up('Point null', 'Shoots down incoming missiles', flags=['intercept'])]
U['ripper'] = [up('Ram prow', '+50% ram damage', **stats(ram=1.5)), up('Scrap armour', '+30% hull and armour', **TOUGH), up('Too angry to die', 'Survives one fatal hit', flags=['lastStand'])]
U['wraith'] = [up('Silent running', '+18% speed', **stats(speed=1.18, turn=1.15, accel=1.2)), up('Twin torpedoes', 'Fires two at a time', weaponAdd={'burst': 1}), up('Fade out', 'Cloaks again much sooner', flags=['quickCloak'])]

# buildings
U['nexus'] = [up('Armour', '+40% durability', **stats(hull=1.4, armor=1.4, shield=1.4)), up('Wider command', '+35% build radius', **stats(buildRange=1.35)), up('Orbital Lance', 'Superweapon: strikes any point', flags=['strike'])]
U['shipyard'] = [up('Faster builds', '+35% build speed', **stats(buildSpeed=1.35)), up('Parallel queue', 'Builds two orders at once', flags=['parallel']), up('Fortified yard', '+60% durability', **stats(hull=1.6, armor=1.6, shield=1.6))]
U['drydock'] = [up('Faster builds', '+35% build speed', **stats(buildSpeed=1.35)), up('Capital slip', 'Unlocks your capital ship', flags=['unlockCapital']), up('Parallel queue', 'Builds two orders at once', flags=['parallel'])]
U['extractor'] = [up('Faster mining', '+25% mining rate', **stats(rate=1.25)), up('Extra drone', '+20% mining rate', stats={'rate': 1.2}, flags=['drone']), up('Refinery', 'The field lasts 40% longer', flags=['refine'])]
U['siphon'] = [up('Faster draw', '+25% draw rate', **stats(rate=1.25)), up('Fine filters', 'The cloud lasts 40% longer', flags=['refine']), up('Cloud seeding', 'The cloud slowly regrows', flags=['regrow'])]
U['market'] = [up('Wider network', '+35% income', **stats(trade=1.35, tradeFlux=1.35)), up('Hardened vault', '+60% durability', **stats(hull=1.6, armor=1.6)), up('Exchange floor', '+50% income', **stats(trade=1.5, tradeFlux=1.5))]
U['salvage'] = [up('Wider reach', '+50% collection range', **stats(reach=1.5)), up('Fast processing', 'Processes twice as fast', **stats(salvage=2)), up('Data recovery', 'Wrecks also yield Data', flags=['data'])]
U['reactor'] = [up('More power', '+40% Power', **stats(power=1.4)), up('Armoured core', '+60% durability', **stats(hull=1.6, armor=1.6)), up('Overcharge', 'Towers fire faster when you are attacked', flags=['overcharge'])]
U['lab'] = [up('Faster research', '+30% research speed', **stats(researchSpeed=1.3)), up('Second project', 'Researches two things at once', flags=['slot2']), up('Deep archive', 'Doubles Data output', **stats(dataRate=2))]
U['forge'] = [up('Damage I', '+7% weapon damage, all units'), up('Damage II', '+14% in total'), up('Damage III', '+22% in total')]
U['bay'] = [up('Hull tech', '+10% ship hull and armour'), up('Shield tech', '+12% ship shields'), up('Nanite repair', 'Ships slowly repair themselves')]
U['pdturret'] = [up('Fire rate', '+33% rate of fire', weapon={'cooldown': 0.75}), up('Missile interception', 'Shoots down missiles', flags=['intercept']), up('Quad barrels', '+60% damage', weapon={'damage': 1.6})]
U['battery'] = [up('Larger salvo', '+2 missiles per salvo', weaponAdd={'burst': 2}), up('Seeker upgrade', 'Much better homing', weapon={'tracking': 1.7}), up('Cluster warheads', '+80% blast radius', weapon={'splash': 1.8, 'damage': 1.1})]
U['bastion'] = [up('Range', '+20% range', weapon={'range': 1.2}, stats={'sight': 1.2}), up('Armour piercing', 'Half the damage ignores armour', flags=['pierce']), up('Overpenetration', 'Shots pass through targets', flags=['through'])]
U['pylon'] = [up('Radius', '+35% field radius', aura={'radius': 1.35}), up('Recharge', '+70% recharge rate', aura={'recharge': 1.7}), up('Barrier link', 'Nearby pylons form a wall against fire', flags=['wall'])]
U['disruptor'] = [up('Stronger slow', 'Slows much more', aura={'slow': 1.6}), up('Shield drain', 'Also drains enemy shields', flags=['drain']), up('EMP pulse', 'Periodically silences enemy guns', flags=['emp'])]
# faction doctrines, bought with what the faction's objective earns
U['doctrine_dominion'] = [up('First Tithe', '+6% weapon damage'), up('Second Tithe', '+12% damage, +5% hull'), up('Final Tithe', '+18% damage, +10% hull')]
U['doctrine_corsairs'] = [up('Black Flag', '+6% ship speed'), up('Blood Money', '+12% speed, +5% damage'), up('Pirate Kings', '+18% speed, +10% damage')]

# ------------------------------------------------------------------ maps
def make_map(mid, name, starts, size, env, seed, base_r, twist=0.0, rich=1.0, relays=0, wild=0):
    """Rotationally symmetric, so every start has the same opportunities."""
    nodes, objectives, spawns = [], [], []

    def polar(r, a):
        return round(math.cos(a) * r), round(math.sin(a) * r)

    step = 2 * math.pi / starts
    for i in range(starts):
        a = math.pi + i * step + twist
        bx, bz = polar(base_r, a)
        spawns.append({'x': bx, 'z': bz})
        fx, fz = -math.cos(a), -math.sin(a)   # towards the middle
        lx, lz = -fz, fx

        def at(forward, side):
            return round(bx + fx * forward + lx * side), round(bz + fz * forward + lz * side)

        for kind, forward, side, amount in (('alloy', 0, 82, 14000), ('alloy', 0, -82, 14000), ('flux', 68, 52, 7000)):
            x, z = at(forward, side)
            nodes.append({'kind': kind, 'x': x, 'z': z, 'amount': round(amount * rich / 100) * 100})
        # contested ground between neighbours
        mid_a = a + step / 2
        for kind, r, off, amount in (('alloy', base_r * 0.78, 0.0, 20000), ('flux', base_r * 0.42, 0.0, 9000)):
            x, z = polar(r, mid_a + off)
            nodes.append({'kind': kind, 'x': x, 'z': z, 'amount': round(amount * rich / 100) * 100})
        x, z = polar(base_r * 0.5, a + step * 0.5 + (0.55 if starts == 2 else 0.0))
        objectives.append({'kind': 'relay', 'x': x, 'z': z})
        x, z = polar(base_r * 0.92, mid_a - (0.5 if starts == 2 else 0.18) * step / 2)
        objectives.append({'kind': 'derelict', 'x': x, 'z': z})
    objectives.append({'kind': 'relay', 'x': 0, 'z': 0})
    # more relays on a ring round the middle
    taken = [(p['x'], p['z']) for p in spawns] + [(n['x'], n['z']) for n in nodes] + [(o['x'], o['z']) for o in objectives]
    for i in range(relays):
        # nudged inwards or outwards until it has room of its own
        for scale in (0.3, 0.24, 0.36, 0.18, 0.42, 0.66):
            x, z = polar(base_r * scale, i * 2 * math.pi / relays + twist + 0.17)
            if all(math.hypot(x - tx, z - tz) > 62 for tx, tz in taken):
                objectives.append({'kind': 'relay', 'x': x, 'z': z})
                taken.append((x, z))
                break
    # extra fields scattered over the open ground, never on top of anything else
    rng = random.Random(seed)
    for i in range(wild):
        for _ in range(200):
            r, a = base_r * rng.uniform(0.15, 0.95), rng.uniform(0, 2 * math.pi)
            x, z = polar(r, a)
            if all(math.hypot(x - tx, z - tz) > 90 for tx, tz in taken):
                nodes.append({'kind': 'alloy' if i % 3 else 'flux', 'x': x, 'z': z, 'amount': round((12000 if i % 3 else 8000) * rich / 100) * 100})
                taken.append((x, z))
                break
    return {'id': mid, 'name': name, 'size': size, 'env': env, 'seed': seed, 'starts': spawns, 'nodes': nodes, 'objectives': objectives}


MAPS = {
    'duel': make_map('duel', 'Twin Reaches (2)', 2, 420, 'azure', 2207, 300),
    'rings': make_map('rings', "Saturn's Wake (2)", 2, 460, 'ringed', 912, 330, 0.5),
    'crossfire': make_map('crossfire', 'Ember Crossfire (4)', 4, 560, 'ember', 4111, 420, math.pi / 4),
    'maelstrom': make_map('maelstrom', 'The Maelstrom (8)', 8, 760, 'void', 77, 620),
    # two players
    'pit': make_map('pit', 'The Pit (2)', 2, 300, 'ember', 3301, 200, 0.0, 0.8),
    'expanse': make_map('expanse', 'Broken Expanse (2)', 2, 620, 'void', 5120, 450, 0.3, 1.3, 2, 8),
    'dust': make_map('dust', 'Dust Bowl (2)', 2, 480, 'ringed', 1788, 330, 0.9, 0.55, 0, 4),
    'bounty': make_map('bounty', 'Bountiful Reach (2)', 2, 440, 'azure', 6060, 310, 0.2, 2.0, 2),
    'diagonal': make_map('diagonal', 'Cinder Diagonal (2)', 2, 520, 'ember', 2468, 380, math.pi / 4, 1.0, 4, 2),
    # three to six
    'trident': make_map('trident', 'Trident (3)', 3, 560, 'azure', 3003, 430, 0.0, 1.0, 3),
    'quarters': make_map('quarters', 'Four Quarters (4)', 4, 600, 'azure', 4040, 460, 0.0, 1.1, 0, 6),
    'pentagon': make_map('pentagon', 'Pentagon (5)', 5, 700, 'ringed', 5055, 540, 0.4, 1.0, 5, 4),
    'hexgate': make_map('hexgate', 'Hex Gate (6)', 6, 760, 'ember', 6066, 590, 0.0, 1.0, 6, 6),
    # a crowd
    'arena': make_map('arena', 'The Arena (8)', 8, 680, 'azure', 8808, 520, math.pi / 8, 0.9, 8),
    'ringfort': make_map('ringfort', 'Ring Fort (8)', 8, 840, 'ringed', 8090, 660, 0.0, 1.2, 8, 12),
}

dump('factions', FACTIONS)
dump('weapons', WEAPONS)
dump('ships', SHIPS)
dump('structures', STRUCTURES)
dump('upgrades', U)
dump('maps', MAPS)
print(f'{len(SHIPS)} ships, {len(STRUCTURES)} buildings, {len(WEAPONS)} weapons, {sum(len(v) for v in U.values())} upgrades, {len(MAPS)} maps')

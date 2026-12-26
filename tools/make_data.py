# Writes data/*.json from the templates below. The two fleets are built on them in src/fleets.py.
# Balance changes belong here, then:  python tools/make_data.py && python build.py
import json
import math
import pathlib

DATA = pathlib.Path(__file__).parent.parent / 'data'


def dump(name, obj):
    """One top-level entry per line keeps the files readable and diffable."""
    body = ',\n'.join(f'  {json.dumps(k)}: {json.dumps(v)}' for k, v in obj.items())
    (DATA / f'{name}.json').write_text('{\n' + body + '\n}\n', encoding='utf8')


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
    if extra.pop('minigun', False):
        w['minigun'] = True
    if 'effects' in extra:
        w['effects'] = extra.pop('effects')
    assert not extra, extra
    return w


CYAN, TEAL, AZURE = [0.2, 0.85, 1.0], [0.3, 1.0, 0.85], [0.45, 0.65, 1.0]
VIOLET, MAGENTA, ACID = [0.7, 0.25, 1.0], [1.0, 0.18, 0.75], [0.45, 1.0, 0.25]
AMBER, GOLD, FIRE = [1.0, 0.62, 0.18], [1.0, 0.82, 0.4], [1.0, 0.38, 0.08]

WEAPONS = {
    # beams
    'c_lance': weapon('Dawn Lance', 'beam', 'thermal', 70, 4.0, 115, V_FRIGATE, TEAL, arc=3.2, width=0.9, impact=3, light=30, effects={'armorShred': 0.25}),
    # plasma
    'd_bolt': weapon('Plasma Spitter', 'plasma', 'plasma', 6.6, 0.55, 55, V_FIGHTER, VIOLET, speed=125, width=0.55, length=1.2, glow=3.2),
    'd_bomb': weapon('Plasma Charge', 'bomb', 'plasma', 82, 6.2, 92, V_BOMB, MAGENTA, speed=58, splash=10, arc=0.8, width=1.5, impact=6, light=30),
    'd_caster': weapon('Plasma Caster', 'plasma', 'plasma', 25, 0.9, 68, V_GUNSHIP, MAGENTA, speed=130, splash=4.5, arc=3.2, width=0.85, length=1.5, impact=2.5),
    'd_mortar': weapon('Star Mortar', 'plasma', 'plasma', 165, 3.4, 150, V_CAPITAL, [1.0, 0.35, 0.9], speed=92, splash=15, arc=3.2, width=3.2, length=4, impact=10, light=50),
    'd_point': weapon('Spore Guns', 'plasma', 'plasma', 3.2, 0.44, 62, V_POINT, ACID, speed=150, arc=3.2, width=0.35, length=1),
    # bullets and bombs
    'r_gun': weapon('Autocannon', 'bullet', 'kinetic', 1.55, 0.44, 55, V_FIGHTER, AMBER, speed=205, burst=4, gap=0.05, spread=0.045, width=0.14, length=3.4, glow=3.4, impact=0.9, light=5),
    'r_bomb': weapon('Iron Bombs', 'bomb', 'explosive', 40, 5.6, 82, V_BOMB, FIRE, speed=55, burst=3, gap=0.18, splash=8, spread=0.09, arc=0.8, width=0.9, impact=5, light=24),
    'r_flak': weapon('Flak Cannon', 'bullet', 'explosive', 17, 0.72, 66, V_GUNSHIP, GOLD, speed=150, splash=5, spread=0.05, arc=3.2, width=0.4, length=2.4, impact=2.6),
    'r_cannon': weapon('Broadside Cannons', 'bullet', 'kinetic', 14, 2.5, 106, V_FRIGATE, AMBER, speed=190, burst=4, gap=0.12, spread=0.025, arc=3.2, width=0.55, length=8, glow=4, impact=2.2, light=14),
    'r_siege': weapon('Siege Battery', 'bullet', 'explosive', 70, 4.0, 142, V_CAPITAL, GOLD, speed=155, burst=3, gap=0.3, splash=9, spread=0.03, arc=3.2, width=1.1, length=11, glow=4.5, impact=6, light=30),
    'r_rocket': weapon('Rocket Pods', 'missile', 'explosive', 17, 6.0, 90, V_GUNSHIP, FIRE, speed=60, burst=4, gap=0.12, splash=4, spread=0.6, arc=1.2, width=0.34, impact=2.4, light=12, tracking=1.8, trail=FIRE),
    'r_point': weapon('Scatter Guns', 'bullet', 'kinetic', 1.25, 0.48, 62, V_POINT, AMBER, speed=205, burst=3, gap=0.05, spread=0.07, arc=3.2, width=0.13, length=3),
    'r_hook': weapon('Harpoon Cannon', 'bullet', 'kinetic', 55, 2.2, 95, V_FRIGATE, GOLD, speed=200, arc=3.2, width=0.6, length=9, impact=3, light=16, effects={'slow': 0.55}),
}

# defence towers: the Navy fires shells, the Conclave plasma. Both guard against small craft with miniguns.
NAVY_GUN, CONCLAVE_GUN = [1.0, 0.62, 0.18], [0.85, 0.2, 1.0]
def minigun(name, damage, color):
    return weapon(name, 'bullet', 'kinetic', damage, 0.2, 94, V_POINT, color, speed=230, burst=4, gap=0.03, spread=0.035, arc=0.4, width=0.17, length=5,
                  glow=4, impact=1.1, light=6, minigun=True)


WEAPONS.update({
    'pd_human': minigun('Rotary Minigun', 2.2, NAVY_GUN),
    'pd_alien': minigun('Bone Minigun', 1.9, [1.0, 0.3, 0.75]),
    'heavy_human': weapon('Rail Gun', 'bullet', 'kinetic', 154, 1.75, 165, V_HEAVY, NAVY_GUN, speed=360, spread=0.004, arc=0.16, width=0.7, length=18, glow=4.5, impact=4.5, light=26),
    'heavy_alien': weapon('Plasma Cannon', 'plasma', 'plasma', 137, 1.75, 165, V_HEAVY, CONCLAVE_GUN, speed=130, splash=6, spread=0.004, arc=0.16, width=2.0, length=3, glow=4.5, impact=4.5, light=26),
    'battery_human': weapon('Missile Rack', 'missile', 'explosive', 52, 2.9, 156, [0.8, 1.0, 1.0, 0.8], NAVY_GUN, speed=50, burst=3, gap=0.22, splash=7, spread=0.8, arc=0.6, width=0.55, impact=3.8, light=18, tracking=1.9, trail=NAVY_GUN),
    'battery_alien': weapon('Spore Launcher', 'missile', 'explosive', 52, 2.9, 156, [0.8, 1.0, 1.0, 0.8], CONCLAVE_GUN, speed=50, burst=3, gap=0.22, splash=7, spread=0.8, arc=0.6, width=0.55, impact=3.8, light=18, tracking=1.9, trail=CONCLAVE_GUN),
})

# ------------------------------------------------------------------ units
ROLES = {
    'interceptor': dict(size='small', fighter=True, squad=8, hull=52, armor=16, shield=32, regen=2.0, speed=34, turn=2.9, accel=40, radius=2.1, sight=100, alloy=200, flux=0, time=14, at='shipyard'),
    'bomber': dict(size='small', fighter=True, squad=4, hull=100, armor=55, shield=45, regen=2.5, speed=24, turn=1.7, accel=24, radius=2.9, sight=115, alloy=260, flux=30, time=18, at='shipyard'),
    'gunship': dict(size='medium', fighter=False, squad=3, hull=260, armor=150, shield=120, regen=4, speed=20, turn=1.2, accel=16, radius=4.4, sight=110, alloy=330, flux=60, time=22, at='shipyard'),
    'frigate': dict(size='large', fighter=False, squad=1, hull=950, armor=520, shield=460, regen=8, speed=12, turn=0.55, accel=7, radius=9.8, sight=140, alloy=620, flux=220, time=34, at='drydock'),
    'capital': dict(size='large', fighter=False, squad=1, hull=3300, armor=1900, shield=1700, regen=18, speed=7, turn=0.28, accel=3, radius=28, sight=170, alloy=1700, flux=750, time=75, at='drydock'),
    'special': dict(size='large', fighter=False, squad=1, hull=1500, armor=750, shield=900, regen=14, speed=13, turn=0.6, accel=8, radius=12, sight=150, alloy=500, flux=200, time=40, at='drydock'),
}
# what the plain hull of each class is worth, which both fleets are built from
BASELINE = {'hull': 0.8189, 'armor': 0.862, 'shield': 1.0775}
GUNS = {'interceptor': 1, 'bomber': 1, 'gunship': 2, 'frigate': 3, 'capital': 4, 'special': 3}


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


SHIPS = {}
for role, t in ROLES.items():
    cost = {'alloy': t['alloy'], 'flux': t['flux']}
    if role == 'special':
        cost = {'alloy': cost['alloy'] + 500, 'flux': cost['flux'] + 300}
    SHIPS[role] = {
        'role': role, 'size': t['size'], 'fighter': t['fighter'], 'squad': t['squad'],
        'hull': round(t['hull'] * BASELINE['hull']), 'armor': round(t['armor'] * BASELINE['armor']), 'shield': round(t['shield'] * BASELINE['shield']),
        'shieldRegen': t['regen'], 'speed': t['speed'], 'turn': t['turn'], 'accel': t['accel'], 'radius': t['radius'], 'sight': t['sight'],
        'cost': cost, 'buildTime': t['time'], 'builtAt': t['at'],
        'weapons': [{'weapon': '', 'at': [round(v, 2) for v in at]} for at in mounts(role, t['radius'])[:GUNS[role]]],
    }

# ------------------------------------------------------------------ structures
def building(name, kind, info, hull, armor, shield, radius, alloy, flux, time, power, model, **extra):
    d = {'name': name, 'kind': kind, 'model': model, 'info': info, 'hull': hull, 'armor': armor, 'shield': shield, 'shieldRegen': 5,
         'radius': radius, 'sight': 70, 'turn': 0, 'buildRange': 82, 'cost': {'alloy': alloy, 'flux': flux}, 'buildTime': time,
         'power': power, 'size': 'structure', 'weapons': []}
    d.update(extra)
    return d


STRUCTURES = {
    'nexus': building('Command Nexus', 'nexus', 'Headquarters. Lose your last one and you are out.', 4200, 2600, 1800, 40, 0, 0, 1, 16, 'nexus',
                      shieldRegen=14, sight=100, buildRange=170, income={'alloy': 3, 'flux': 0.6}),
    'extractor': building('Alloy Extractor', 'resource', 'Mines Alloy. Build on an asteroid field.', 420, 220, 150, 9, 150, 0, 12, -2, 'extractor', extracts='alloy', rate=6),
    'siphon': building('Flux Siphon', 'resource', 'Draws Flux. Build on a nebula cloud.', 420, 220, 150, 9, 200, 0, 14, -2, 'siphon', extracts='flux', rate=2.2),
    'salvage': building('Salvage Array', 'resource', 'Turns nearby wrecks into Alloy.', 420, 220, 150, 9, 150, 0, 12, -2, 'salvage', reach=90, salvage=10),
    'reactor': building('Reactor', 'resource', 'Supplies Power. Towers and factories slow down when you run short.', 650, 330, 220, 11, 200, 0, 14, 16, 'reactor'),
    'market': building('Trade Hub', 'resource', 'A steady income of Alloy and a little Flux wherever you build it. Costs Power. Limit of five.', 520, 280, 200, 10, 350, 0, 16, -3, 'market',
                       trade=2.4, tradeFlux=0.35, limit=5),
    'shipyard': building('Shipyard', 'production', 'Builds fighters, bombers and gunships.', 1200, 600, 400, 20, 300, 0, 20, -4, 'shipyard'),
    'drydock': building('Capital Drydock', 'production', 'Builds frigates, cruisers, capital ships and your specialist. Needs a Shipyard.', 2400, 1300, 900, 36, 600, 200, 36, -7, 'drydock', requires='shipyard'),
    'lab': building('Laboratory', 'research', 'Produces Data and researches upgrades.', 700, 350, 280, 12, 250, 0, 18, -3, 'lab', dataRate=1.5),
    'forge': building('Weapon Forge', 'research', 'Its upgrades raise the damage of all your weapons.', 900, 500, 300, 13, 250, 60, 20, -3, 'forge'),
    'bay': building('Engineering Bay', 'research', 'Its upgrades toughen all your ships.', 900, 500, 300, 13, 250, 0, 20, -3, 'bay'),
    'pdturret': building('Point Defence', 'defence', 'Twin miniguns against fighters and bombers.', 420, 240, 150, 5, 140, 0, 9, -2, 'pdturret',
                         turn=5, sight=94, weapons=[{'weapon': 'pd', 'at': [4.7, 4.5, 1.63]}, {'weapon': 'pd', 'at': [4.7, 4.5, -1.63]}]),
    'battery': building('Missile Battery', 'defence', 'Homing missiles with area damage.', 650, 380, 220, 8, 250, 60, 18, -4, 'battery',
                        turn=3, sight=156, weapons=[{'weapon': 'battery', 'at': [2.2, 7.0, 2.6]}, {'weapon': 'battery', 'at': [2.2, 7.0, -2.6]}]),
    'bastion': building('Heavy Bastion', 'defence', 'A large long-range gun against warships.', 1500, 1000, 500, 12, 360, 120, 26, -5, 'bastion',
                        turn=1.8, sight=165, weapons=[{'weapon': 'heavy', 'at': [16.6, 9.0, 1.5]}, {'weapon': 'heavy', 'at': [16.6, 9.0, -1.5]}]),
    'pylon': building('Shield Pylon', 'defence', 'Recharges the shields of nearby allies.', 550, 300, 500, 7, 200, 80, 16, -4, 'pylon', aura={'radius': 55, 'recharge': 20}),
    'gate': building('Acceleration Ring', 'gate', 'Throws every ship of yours that flies into it to a far exit. Select it and right-click to choose the exit; it cannot open near an enemy base.', 900, 500, 400, 24, 400, 150, 22, -5, 'gate',
                     requires='shipyard', limit=4, throw=420, throwWait=8),
    'disruptor': building('Disruptor Spire', 'defence', 'Slows nearby enemies.', 600, 300, 250, 7, 250, 120, 18, -4, 'disruptor', aura={'radius': 72, 'slow': 0.38}),
}


# ------------------------------------------------------------------ upgrades
def up(name, text, **mods):
    return {'name': name, 'text': text, **mods}


def stats(**kw):
    return {'stats': kw}


U = {}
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
U['pdturret'] = [up('Faster spin', '+33% rate of fire', weapon={'cooldown': 0.75}), up('Missile interception', 'Shoots down missiles', flags=['intercept']), up('Armour-piercing rounds', '+60% damage', weapon={'damage': 1.6})]
U['battery'] = [up('Larger salvo', '+2 missiles per salvo', weaponAdd={'burst': 2}), up('Seeker upgrade', 'Much better homing', weapon={'tracking': 1.7}), up('Cluster warheads', '+80% blast radius', weapon={'splash': 1.8, 'damage': 1.1})]
U['bastion'] = [up('Range', '+20% range', weapon={'range': 1.2}, stats={'sight': 1.2}), up('Armour piercing', 'Half the damage ignores armour', flags=['pierce']), up('Overpenetration', 'Shots pass through targets', flags=['through'])]
U['pylon'] = [up('Radius', '+35% field radius', aura={'radius': 1.35}), up('Recharge', '+70% recharge rate', aura={'recharge': 1.7}), up('Barrier link', 'Nearby pylons form a wall against fire', flags=['wall'])]
U['gate'] = [up('Longer throw', '+50% reach', **stats(throw=1.5)), up('Quick charge', 'Ships can be thrown again in half the time', **stats(throwWait=0.5)), up('Slingshot', 'Ships arrive firing 60% faster for 4 seconds', flags=['sling'])]
U['disruptor'] = [up('Stronger slow', 'Slows much more', aura={'slow': 1.6}), up('Shield drain', 'Also drains enemy shields', flags=['drain']), up('EMP pulse', 'Periodically silences enemy guns', flags=['emp'])]
# ------------------------------------------------------------------ maps
def make_map(mid, name, starts, size, env, seed, base_r, twist=0.0, rich=1.0, extra_fields=()):
    """Rotationally symmetric, so every start has the same opportunities."""
    nodes, spawns = [], []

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
    # Keep the established bonus deposits at their original map coordinates.
    for i, (x, z) in enumerate(extra_fields):
        kind, amount = ('alloy', 12000) if i % 3 else ('flux', 8000)
        nodes.append({'kind': kind, 'x': x, 'z': z, 'amount': round(amount * rich / 100) * 100})
    return {'id': mid, 'name': name, 'size': size, 'env': env, 'seed': seed, 'starts': spawns, 'nodes': nodes}


MAPS = {
    'duel': make_map('duel', 'Twin Reaches (2)', 2, 420, 'azure', 2207, 300),
    'rings': make_map('rings', "Saturn's Wake (2)", 2, 460, 'ringed', 912, 330, 0.5),
    'crossfire': make_map('crossfire', 'Ember Crossfire (4)', 4, 560, 'ember', 4111, 420, math.pi / 4),
    'maelstrom': make_map('maelstrom', 'The Maelstrom (8)', 8, 760, 'void', 77, 620),
    # two players
    'pit': make_map('pit', 'The Pit (2)', 2, 300, 'ember', 3301, 200, 0.0, 0.8),
    'expanse': make_map('expanse', 'Broken Expanse (2)', 2, 620, 'void', 5120, 450, 0.3, 1.3,
        extra_fields=[(-158, -213), (-64, -257), (22, 333), (283, 313), (-227, 47), (-271, 137), (34, 92), (16, -91)]),
    'dust': make_map('dust', 'Dust Bowl (2)', 2, 480, 'ringed', 1788, 330, 0.9, 0.55,
        extra_fields=[(20, 94), (-88, -188), (-62, -100), (-293, 97)]),
    'bounty': make_map('bounty', 'Bountiful Reach (2)', 2, 440, 'azure', 6060, 310, 0.2, 2.0),
    'diagonal': make_map('diagonal', 'Cinder Diagonal (2)', 2, 520, 'ember', 2468, 380, math.pi / 4, 1.0,
        extra_fields=[(-77, 288), (-2, 189)]),
    # three to six
    'trident': make_map('trident', 'Trident (3)', 3, 560, 'azure', 3003, 430, 0.0, 1.0),
    'quarters': make_map('quarters', 'Four Quarters (4)', 4, 600, 'azure', 4040, 460, 0.0, 1.1,
        extra_fields=[(-63, -69), (-48, 228), (291, 79), (-190, -319), (44, -216), (-26, 99)]),
    'pentagon': make_map('pentagon', 'Pentagon (5)', 5, 700, 'ringed', 5055, 540, 0.4, 1.0,
        extra_fields=[(2, -310), (-140, 97), (-334, 290), (306, 270)]),
    'hexgate': make_map('hexgate', 'Hex Gate (6)', 6, 760, 'ember', 6066, 590, 0.0, 1.0,
        extra_fields=[(337, 79), (-294, -270), (421, 20), (-448, -43), (-147, 419), (-208, 321)]),
    # a crowd
    'arena': make_map('arena', 'The Arena (8)', 8, 680, 'azure', 8808, 520, math.pi / 8, 0.9),
    'ringfort': make_map('ringfort', 'Ring Fort (8)', 8, 840, 'ringed', 8090, 660, 0.0, 1.2,
        extra_fields=[(394, -316), (409, 99), (-385, -53), (57, -381), (234, -384), (68, -562), (-18, -316), (-273, -319), (-123, 408), (-329, -457), (107, -15), (-285, 348)]),
}

dump('weapons', WEAPONS)
dump('ships', SHIPS)
dump('structures', STRUCTURES)
dump('upgrades', U)
dump('maps', MAPS)
print(f'{len(SHIPS)} ship classes, {len(STRUCTURES)} buildings, {len(WEAPONS)} weapons, {sum(len(v) for v in U.values())} upgrades, {len(MAPS)} maps')

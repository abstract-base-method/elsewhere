"""Optional mixed workload. Run beside players.py on the same disposable local server."""
import argparse
import asyncio
import json
import secrets

import bcrypt
from psycopg.types.json import Jsonb

from players import APP, NOW, Player, distribution, trial_database

CAMP = 98
WIDTH = 16
# Two fighters flank each guard vertically. Every pair is outside all other
# encounters' sight and hearing, even though everyone shares one region.
SITES = (17, 21, 25, 29, 161, 165, 169, 173)


def blueprint(count, rounds):
    tiles = ['Floor'] * 192
    tiles[CAMP] = 'Camp'
    enemies = []
    for i, at in enumerate(SITES[:count]):
        tiles[at] = 'Guard'
        # Difficulty one guarantees six damage per strike. Only the last
        # partner's strike should finish the fight and award its unique XP.
        enemies.append(dict(region=0, at=at, name=f'Sentinel {i+1}', attack=f'Counter {i+1}',
                            health=6*rounds + i%6 + 1, damage=1, effect='Strike',
                            experience=i+1, supplies=2))
    return dict(theme=0, seed=42, regions=[dict(name='Arena', tiles=tiles)],
                classes=['Explorer'], rules=[], intro='Start', enemy='Guard',
                settings=dict(sight=2, hearing=1, difficulty=1, turn_seconds=300,
                              adventure=dict(adversaries=enemies)))


class Traveler(Player):
    enemy = None
    partner = None

    def check(self, frame):
        view = super().check(frame)
        if frame['focus'] != self.uid or any(p['id'] != self.partner for p in view['others']):
            raise RuntimeError('Unexpected character in arena projection')
        combat = view['combat']
        if combat and (not self.enemy or combat['at'] != self.enemy['at'] or combat['enemy'] != self.enemy['name']):
            raise RuntimeError('Encounter crossed into an unrelated projection')
        for site in SITES:
            if (not self.enemy or site != self.enemy['at']) and view['cells'][site] is not None:
                raise RuntimeError('Another arena became visible')
        if not self.enemy and view['actor']['journal'] != [f'private-{self.uid}']:
            raise RuntimeError('The scout received a distant combat log')
        return view

    async def fight(self, kind, hp, first=False):
        action = {'kind': kind}
        if kind == 'Interact':
            action['at'] = self.enemy['at']
        begin = NOW()
        view = await self.command(action)
        combat = view['combat']
        if hp == 0:
            if combat is not None or view['actor']['xp'] != self.enemy['experience']:
                raise RuntimeError('Incorrect victory or reward')
        elif not combat or combat['hp'] != hp or combat['turn'] != first:
            raise RuntimeError(f'Incorrect health or turn after {kind} at {self.enemy["at"]}')
        return NOW() - begin

    async def verify(self):
        async with self.http.get(APP + self.path) as response:
            response.raise_for_status()
            view = self.check(await response.json())
        if view['combat'] is not None:
            raise RuntimeError('Encounter did not resolve')
        if self.enemy:
            if view['cells'][self.enemy['at']] != 'Floor' or view['actor']['xp'] != self.enemy['experience']:
                raise RuntimeError('Wrong cleared tile or encounter reward')
            victories = [s for s in view['actor']['journal'] if s.startswith('Victory over ')]
            if len(victories) != 1 or self.enemy['name'] not in victories[0]:
                raise RuntimeError('Wrong victory logged')
        elif view['actor']['at'] != CAMP or view['actor']['xp'] or self.notifications:
            raise RuntimeError('Unrelated encounters affected the scout')


async def prepare(db, clients, draft):
    password = secrets.token_hex(24)
    hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=4)).decode()
    tag = secrets.token_hex(6)
    enemies = draft['settings']['adventure']['adversaries']
    for i in range(2*len(enemies)+1):
        email = f'arena-{tag}-{i}@example.invalid'
        uid = db.execute(
            'INSERT INTO users (email,name,password,role,created_at,updated_at) '
            'VALUES (%s,%s,%s,%s,now(),now()) RETURNING id',
            (email, f'Explorer {i}', hashed, 'player' if i else 'creator')).fetchone()[0]
        # Reserve different loopback interfaces from the concurrent movement run.
        clients.append(Traveler(2000+i, email, password, uid))
    db.commit()
    await asyncio.gather(*(p.login() for p in clients))
    scout = clients[0]
    game = await scout.post('/games', dict(title='Parallel encounters', visibility='Private',
                                           capacity=len(clients), blueprint=draft))
    await scout.post(f'/games/{game}/command', dict(nonce=secrets.token_hex(16), epoch=1,
                                                   action={'character': 'Scout', 'class': 0}))
    # As in players.py, set only the initial seats, positions and journal markers
    # before timing. All encounters, turns, movement and rewards go through HTTP.
    world = db.execute('SELECT world FROM games WHERE id=%s', (game,)).fetchone()[0]
    template = world['actors'][str(scout.uid)]
    for i, p in enumerate(clients):
        at = CAMP
        if i:
            db.execute("INSERT INTO seats(game,player,status) VALUES(%s,%s,'player')", (game, p.uid))
            p.enemy = enemies[(i-1)//2]
            p.partner = clients[i+1 if i%2 else i-1].uid
            at = p.enemy['at'] + (-WIDTH if i%2 else WIDTH)
        world['actors'][str(p.uid)] = dict(template, name=f'Explorer {i}', at=at, memory={},
                                           journal=[f'private-{p.uid}'])
    db.execute('UPDATE games SET world=%s WHERE id=%s', (Jsonb(world), game))
    db.commit()
    await asyncio.gather(*(p.subscribe(game) for p in clients))
    for p in clients:
        p.reconcile = True
    return game


async def run(db, count, rounds, delay, interval):
    await asyncio.sleep(delay)
    clients = []
    try:
        game = await prepare(db, clients, blueprint(count, rounds))
        scout, leads, partners = clients[0], clients[1::2], clients[2::2]
        start = NOW()
        for group in (leads, partners):
            await asyncio.gather(*(p.fight('Interact', p.enemy['health'], group is leads) for p in group))
        turns, moves = [], []
        for tick in range(rounds):
            for group in (leads, partners):
                # Stay above the server's 150 ms movement and action cooldown.
                await asyncio.sleep(interval)
                finish = group is partners and tick == rounds-1
                kind = 'Strike' if group is leads or finish else 'Defend'
                move = CAMP + 1 if group is leads else CAMP
                wave = await asyncio.gather(
                    scout.step(move, 0),
                    *(p.fight(kind, 0 if finish else p.enemy['health']-6*(tick+1)) for p in group))
                moves.append(wave[0])
                turns.extend(wave[1:])
        elapsed = NOW()-start
        async with asyncio.timeout(60):
            while any(not p.notifications for p in clients[1:]):
                for p in clients:
                    if p.reader.done():
                        p.reader.result()
                await asyncio.sleep(.05)
        for p in clients:
            p.reconcile = False
        await asyncio.gather(*(p.refresh_task for p in clients if p.refresh_task))
        await asyncio.gather(*(p.verify() for p in clients))
        if any(p.reader.done() or p.socket.closed for p in clients):
            raise RuntimeError('A private subscription failed')
        receipts = db.execute('SELECT count(*) FROM receipts WHERE game=%s', (game,)).fetchone()[0]
        if receipts != len(clients) + len(turns) + len(moves):
            raise RuntimeError('Wrong receipt count for the encounter world')
        print(json.dumps(dict(scenario='parallel_encounters', players=len(clients), encounters=count,
                              rounds=rounds, turns=len(turns), victories=count, scout_moves=len(moves),
                              elapsed_seconds=round(elapsed, 2), turn=distribution(turns),
                              scout_step=distribution(moves), verified_receipts=receipts,
                              verified_views=len(clients), invalidations=sum(p.notifications for p in clients),
                              refreshes=sum(len(p.refreshes) for p in clients))), flush=True)
    finally:
        await asyncio.gather(*(p.close() for p in clients), return_exceptions=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--encounters', type=int, choices=range(2, 9), default=4)
    parser.add_argument('--rounds', type=int, choices=range(1, 13), default=4)
    parser.add_argument('--delay', type=float, default=0, help='Seconds before opening sessions')
    parser.add_argument('--interval', type=float, default=.25, help='Seconds between turn waves')
    args = parser.parse_args()
    if not .25 <= args.interval <= 10:
        parser.error('Choose an interval between 0.25 and 10 seconds')
    if not 0 <= args.delay <= 300:
        parser.error('Choose a delay between 0 and 300 seconds')
    with trial_database(parser) as connection:
        asyncio.run(run(connection, args.encounters, args.rounds, args.delay, args.interval))

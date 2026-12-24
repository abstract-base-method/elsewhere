"""Exercise real HTTP sessions and Laravel private subscriptions on an isolated local server."""
import argparse
import asyncio
import json
import math
import os
import re
import secrets
import subprocess
import time
from contextlib import contextmanager
from urllib.parse import urlparse

import aiohttp
import bcrypt
import psycopg
from psycopg.types.json import Jsonb

APP = 'http://127.0.0.1:18100'
SOCKET = 'ws://127.0.0.1:18101'
NOW = time.perf_counter


@contextmanager
def trial_database(parser):
    """Check both the supplied URL and the connection resolved by libpq before writing."""
    url = os.environ.get('DATABASE_URL', '')
    parsed = urlparse(url)
    if parsed.hostname not in ('localhost', '127.0.0.1') or not parsed.path.startswith('/elsewhere_load_'):
        parser.error('Use a dedicated local elsewhere_load_ database')
    with psycopg.connect(url) as connection:
        if (connection.info.host not in ('localhost', '127.0.0.1')
                or connection.info.hostaddr not in ('127.0.0.1', '::1')
                or not connection.info.dbname.startswith('elsewhere_load_')):
            parser.error('Use a dedicated local elsewhere_load_ database')
        yield connection


def distribution(samples):
    values = sorted(samples)
    return {f'p{p}_ms': round(values[math.ceil(len(values)*p/100)-1]*1000, 1) for p in [50, 95, 99]}


class Player:
    def __init__(self, index, email, password, uid):
        self.uid = uid
        self.credentials = dict(email=email, password=password)
        # Separate simulated client interfaces on the Linux loopback network.
        local = f'127.0.{index // 250}.{index % 250 + 1}'
        self.http = aiohttp.ClientSession(
            connector=aiohttp.TCPConnector(local_addr=(local, 0)),
            cookie_jar=aiohttp.CookieJar(unsafe=True),
            headers={'Accept': 'application/json', 'Origin': APP},
            timeout=aiohttp.ClientTimeout(total=120),
        )
        self.socket = None
        self.notifications = 0
        self.last_signal = 0
        self.reader = None
        self.refreshes = []
        self.refresh_task = None
        self.reconcile = False
        self.body_bytes = 0

    async def csrf(self):
        async with self.http.get(APP, headers={'Accept': 'text/html'}) as r:
            r.raise_for_status()
            text = await r.text()
            self.http.headers['X-CSRF-TOKEN'] = re.search('name="csrf-token" content="([^"]+)"', text)[1]

    async def post(self, path, data):
        async with self.http.post(APP + path, json=data) as response:
            response.raise_for_status()
            payload = await response.read()
            self.body_bytes += len(payload)
            return json.loads(payload)

    async def login(self):
        await self.csrf()
        await self.post('/login', self.credentials)
        await self.csrf()

    async def subscribe(self, game):
        self.path = f'/games/{game}'
        self.channel = f'private-world.{game}.{self.uid}.0'
        ws = self.socket = await self.http.ws_connect(
            SOCKET + '/app/' + os.environ['REVERB_APP_KEY'] + '?protocol=7&client=js&version=8.6.0', origin=APP,
        )
        hello = await ws.receive_json()
        socket = json.loads(hello['data'])['socket_id']
        grant = await self.post('/broadcasting/auth', dict(channel_name=self.channel, socket_id=socket))
        await ws.send_json(dict(event='pusher:subscribe', data=dict(channel=self.channel, auth=grant['auth'])))
        subscribed = await ws.receive_json()
        if subscribed['event'] != 'pusher_internal:subscription_succeeded':
            raise RuntimeError('Subscription denied')
        self.reader = asyncio.create_task(self.read())

    async def read(self):
        while True:
            event = await self.socket.receive_json()
            if event['event'] == 'pusher:ping':
                await self.socket.send_json(dict(event='pusher:pong', data={}))
                continue
            if event.get('channel') != self.channel or event['event'] != 'world.changed':
                raise RuntimeError('Unexpected channel or event')
            if event['data'] not in ('{}', {}):
                raise RuntimeError('Nonempty private invalidation')
            self.notifications += 1
            self.last_signal = NOW()
            if self.reconcile and not self.refresh_task:
                self.refresh_task = asyncio.create_task(self.refresh())

    async def refresh(self):
        while True:
            since = self.last_signal
            await asyncio.sleep(.075)
            prior = self.notifications
            async with self.http.get(APP+self.path) as response:
                response.raise_for_status()
                payload = await response.read()
                self.body_bytes += len(payload)
                self.check(json.loads(payload))
                self.refreshes.append(NOW()-since)
            if self.notifications == prior:
                self.refresh_task = None
                return

    async def reconnect(self, game):
        self.reader.cancel()
        await asyncio.gather(self.reader, return_exceptions=True)
        await self.socket.close()
        await self.subscribe(game)

    async def command(self, action):
        response = await self.post(self.path + '/command', dict(nonce=secrets.token_hex(16), epoch=1, action=action))
        return self.check(response)

    def check(self, frame):
        view = frame['view']
        if any('journal' in a for a in view['others']):
            raise RuntimeError('Player projection mismatch')
        if [s for s in view['actor']['journal'] if s.startswith('private-')] != ['private-'+str(self.uid)]:
            raise RuntimeError('Unexpected private journal')
        return view

    async def step(self, target, expected):
        start = NOW()
        view = await self.command(dict(kind='Move', to=target))
        if view['actor']['at'] != target or view['actor']['region'] != expected:
            raise RuntimeError('Position mismatch')
        return NOW()-start

    async def confirm(self, since, marker):
        async with asyncio.timeout(60):
            while self.last_signal < since:
                if self.reader.done():
                    self.reader.result()
                await asyncio.sleep(.02)
            signal = self.last_signal
            async with self.http.get(APP+self.path) as response:
                response.raise_for_status()
                view = self.check(await response.json())
                if not any(marker in line for line in view['actor']['journal']):
                    raise RuntimeError('Missing world notice')
            return signal-since, NOW()-since

    async def close(self):
        if self.refresh_task:
            self.refresh_task.cancel()
            await asyncio.gather(self.refresh_task, return_exceptions=True)
        if self.reader:
            self.reader.cancel()
            await asyncio.gather(self.reader, return_exceptions=True)
        if self.socket:
            await self.socket.close()
        await self.http.close()


async def check_presets(host):
    # Load the actual editor constructors without opening a network listener.
    worlds = json.loads(subprocess.check_output(['node', 'dev/load/presets.mjs']))
    if len(worlds) != 6:
        raise RuntimeError('Expected five themes and a blank world')
    for index, draft in enumerate(worlds):
        try:
            checked = await host.post('/blueprints', dict(blueprint=draft))
            reloaded = await host.post('/blueprints', dict(blueprint=checked))
        except aiohttp.ClientResponseError as error:
            raise RuntimeError(f'Editor world {index} rejected with HTTP {error.status}') from error
        if (checked != reloaded or checked['theme'] != draft['theme']
                or checked['classes'] != draft['classes']
                or [r['tiles'] for r in checked['regions']] != [r['tiles'] for r in draft['regions']]
                or len(checked['settings']['living']['residents']) != len(draft['settings']['living']['residents'])):
            raise RuntimeError(f'Editor world {index} changed during round trip')
    print('Editor worlds validated', len(worlds), flush=True)


async def run(db, count, regions, rounds, active, reconnect, presets, seconds=None):
    tag = secrets.token_hex(6)
    password = secrets.token_hex(24)
    hashed = bcrypt.hashpw(password.encode(), bcrypt.gensalt(rounds=4)).decode()
    players = []
    for i in range(count):
        email = f'{tag}-{i}@example.invalid'
        uid = db.execute("INSERT INTO users (email,name,password,role,created_at,updated_at) VALUES (%s,%s,%s,%s,now(),now()) RETURNING id",
                         (email, f'Traveler {i}', hashed, 'creator' if i == 0 else 'player')).fetchone()[0]
        players.append(Player(i, email, password, uid))
    db.commit()
    try:
        async def open_clients(group):
            await asyncio.gather(*(p.login() for p in group))

        for i in range(0,count,40):
            await open_clients(players[i:i+40])
        print('Authenticated', count, flush=True)
        tiles = ['Floor']*192
        tiles[98] = 'Camp'
        blueprint = dict(theme=0, seed=42, regions=[dict(name=f'Region {i}', tiles=tiles) for i in range(regions)],
                         classes=['Explorer'], settings=dict(sight=5, living=dict(residents=[
                             dict(name=f'Keeper {i}', faction='Guild', region=i, home=100, work=101,
                                  routine='Day', important=True, sight=4) for i in range(regions)])), rules=[], intro='Start', enemy='Warden', objective='Explore', guide='East')
        host = players[0]
        if presets:
            await check_presets(host)
        game = await host.post('/games', dict(title='Local concurrency trial', visibility='Private', capacity=0, blueprint=blueprint))
        host.path = f'/games/{game}'
        await host.post(host.path+'/command', dict(nonce=secrets.token_hex(16),epoch=1,action={'character':'Host','class':0}))
        # Populate an already occupied world outside the timed window. No test endpoint exists.
        world = db.execute('SELECT world FROM games WHERE id=%s',(game,)).fetchone()[0]
        template = world['actors'][str(host.uid)]
        world['actors'] = {}
        for i,p in enumerate(players):
            if i:
                db.execute("INSERT INTO seats(game,player,status) VALUES(%s,%s,'player')",(game,p.uid))
            world['actors'][str(p.uid)] = dict(template, name=f'Traveler {i}', region=i%regions, memory={},journal=[f'private-{p.uid}'])
        db.execute('UPDATE games SET world=%s WHERE id=%s',(Jsonb(world),game))
        db.commit()
        for i in range(0,count,50):
            await asyncio.gather(*(p.subscribe(game) for p in players[i:i+50]))
        print('Private subscriptions',count,flush=True)
        for p in players:
            p.reconcile = active
            p.body_bytes = 0
        durations = []
        start = NOW()
        tick = 0
        while True:
            begin = NOW()
            results = await asyncio.gather(*(p.step(99 if tick%2==0 else 98, i%regions) for i,p in enumerate(players)),return_exceptions=True)
            errors=[r for r in results if isinstance(r,Exception)]
            if errors:
                raise RuntimeError(f'{len(errors)} failed in round {tick+1}: {errors[0]}')
            durations.extend(results)
            tick += 1
            print('Round', tick, distribution(results), flush=True)
            await asyncio.sleep(max(.2,1-(NOW()-begin)))
            if (seconds is None and tick >= rounds) or (seconds is not None and NOW() - start >= seconds):
                break
        elapsed = NOW()-start
        # Allow movement invalidations to drain before timing the notice.
        async with asyncio.timeout(60):
            await asyncio.sleep(4)
            while NOW() - max(p.last_signal for p in players) < 3:
                await asyncio.sleep(.25)
        for p in players:
            p.reconcile = False
        await asyncio.gather(*(p.refresh_task for p in players if p.refresh_task))
        refreshes = [r for p in players for r in p.refreshes]
        invalidations = sum(p.notifications for p in players)
        reconnect_seconds = None
        if reconnect:
            reconnect_start = NOW()
            await asyncio.gather(*(p.reconnect(game) for p in players))
            reconnect_seconds = round(NOW()-reconnect_start, 2)
        marker = 'Notice-'+secrets.token_hex(6)
        since = NOW()
        await host.post(host.path+'/controls', dict(reason='Synthetic concurrency test',change=dict(kind='Tell',text=marker)))
        signals = await asyncio.gather(*(p.confirm(since,marker) for p in players))
        connected = sum(not p.reader.done() and not p.socket.closed for p in players)
        if connected != count:
            raise RuntimeError(f'{connected} clients still connected')
        receipts=db.execute('SELECT count(*) FROM receipts WHERE game=%s',(game,)).fetchone()[0]
        if receipts != len(durations)+1:
            raise RuntimeError('Receipt mismatch')
        print(json.dumps(dict(players=connected, regions=regions, rounds=tick, moves=len(durations),
                              elapsed_seconds=round(elapsed,2), moves_per_second=round(len(durations)/elapsed,2),
                              step=distribution(durations), broadcast=distribution([s for s,_ in signals]),
                              confirmed_view=distribution([v for _,v in signals]), verified_receipts=receipts,
                              verified_notices=len(signals), refreshes=len(refreshes),
                              refresh=distribution(refreshes) if refreshes else None,
                              movement_notifications=invalidations, reconnect_seconds=reconnect_seconds,
                              mean_step_and_refresh_bytes=sum(p.body_bytes for p in players)//len(durations))), flush=True)
    finally:
        await asyncio.gather(*(p.close() for p in players),return_exceptions=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--players', type=int, default=500)
    parser.add_argument('--regions', type=int, choices=range(1,9), default=1)
    length = parser.add_mutually_exclusive_group()
    length.add_argument('--rounds', type=int, default=10)
    length.add_argument('--seconds', type=int, help='Run full waves for at least this many seconds')
    parser.add_argument('--refresh', action='store_true', help='Coalesce live HTTP reads like the browser')
    parser.add_argument('--reconnect', action='store_true', help='Resubscribe the entire group before the notice')
    parser.add_argument('--check-presets', action='store_true', help='Round-trip editor presets before play')
    args = parser.parse_args()
    if not 1 <= args.players <= 2000 or args.rounds < 1 or (args.seconds is not None and args.seconds < 1):
        parser.error('Choose a valid local trial size')
    with trial_database(parser) as connection:
        asyncio.run(run(connection, args.players, args.regions, args.rounds, args.refresh,
                        args.reconnect, args.check_presets, args.seconds))

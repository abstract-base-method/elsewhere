import { Link, router } from '@inertiajs/react';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import {
    Compass,
    Settings,
    Heart,
    Package,
    CircleHelp,
    X,
    CloudRain,
    CloudFog,
    Sun,
    Moon,
    Footprints,
    Square,
    Swords,
    ScanSearch,
    MessageCircle,
    Sparkles,
    Tent,
    HeartPulse,
} from 'lucide-react';
import { csrf, request, RequestError, type Viewer } from '../connection';
import { CharacterEntry } from './Roster';
import { useArt } from './Art';
import { parseCommand } from './commands';
import { MapStage } from './MapStage';
import { PortraitPicker, usePortrait, Portrait } from './Portrait';
import { PlayTools, tools, type Tool } from './PlayTools';
import { Journal } from './Journal';
import type { View, Frame, Action } from './session';
import { canInteract, actions, route } from './navigation';
import { path, neighbors, width, blocks } from './world';
import '../../css/expedition.css';

function subscribe(channel: string, refresh: () => void, onStatus: (s: string) => void) {
    const env = import.meta.env;
    if (!env.VITE_REVERB_APP_KEY) {
        onStatus('Local only');
        return;
    }
    const secure = env.VITE_REVERB_SCHEME === 'https' || location.protocol === 'https:';
    const port = Number(env.VITE_REVERB_PORT) || (secure ? 443 : 80);
    const echo = new Echo({
        broadcaster: 'reverb',
        Pusher,
        key: env.VITE_REVERB_APP_KEY,
        wsHost: env.VITE_REVERB_HOST || location.hostname,
        wsPort: port,
        wssPort: port,
        forceTLS: secure,
        enabledTransports: ['ws', 'wss'],
        auth: { headers: { 'X-CSRF-TOKEN': csrf() } },
    });
    echo.private(channel)
        .listen('.world.changed', refresh)
        .subscribed(() => {
            onStatus('Live');
            refresh();
        })
        .error(() => onStatus('Reconnecting'));
    echo.connector.pusher.connection.bind('disconnected', () => onStatus('Offline'));
    return () => echo.disconnect();
}
const supplies = (count: number) => count + (count === 1 ? ' supply' : ' supplies');
const moves = { ArrowLeft: -1, ArrowUp: -width, ArrowDown: width, ArrowRight: 1, a: -1, w: -width, d: 1, s: width };
function TurnClock({
    fight,
    paused,
    reconcile,
}: {
    fight: NonNullable<View['combat']>;
    paused: boolean;
    reconcile: () => void;
}) {
    const [left, display] = useState(Math.ceil(fight.remaining / 1000));
    const expired = useEffectEvent(reconcile);
    useEffect(() => {
        if (paused) return;
        const end = performance.now() + fight.remaining;
        const interval = setInterval(() => {
            const seconds = Math.max(0, Math.ceil((end - performance.now()) / 1000));
            display(seconds);
            if (!seconds) {
                clearInterval(interval);
                expired();
            }
        }, 200);
        return () => clearInterval(interval);
    }, [fight, paused]);
    return paused ? 'Paused' : left + 's';
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
export function Play({ game, user }: { game: number; user: Viewer }) {
    const base = '/games/' + game;
    const { pack } = useArt(game);
    const [frame, setFrame] = useState<Frame>(),
        [error, fail] = useState(''),
        [status, connect] = useState('Connecting'),
        [selection, select] = useState(-1),
        [hover, preview] = useState(-1),
        [tab, open] = useState<Tool | null>(null),
        [moving, setMoving] = useState(false),
        [dest, address] = useState('Local');
    const seq = useRef(0),
        walking = useRef(0),
        pending = useRef<{ passive: boolean; response: Promise<Frame> } | null>(null);
    const view = frame?.view;
    const actor = view?.actor;
    const portrait = usePortrait(game, user.viewer, frame?.theme);
    function stop() {
        walking.current++;
        setMoving(false);
    }
    const resetTarget = useEffectEvent(() => {
        stop();
        select(-1);
        preview(-1);
        open(null);
        address('Local');
    });
    useEffect(() => {
        resetTarget();
    }, [frame?.epoch, frame?.focus, actor?.region]);
    const closeOnCombat = useEffectEvent(() => {
        if (view?.combat) {
            stop();
            open(null);
        }
    });
    useEffect(() => {
        closeOnCombat();
    }, [Boolean(view?.combat)]);

    async function refresh() {
        const n = ++seq.current;
        try {
            const f = await request<Frame>(base);
            if (n === seq.current) setFrame(f);
        } catch (e) {
            if (n !== seq.current) return;
            fail(String(e));
            if (e instanceof RequestError && [401, 403, 404].includes(e.status)) {
                walking.current++;
                setFrame(undefined);
            } else {
                setTimeout(() => {
                    if (n === seq.current) void refresh();
                }, 1500);
            }
        }
    }
    useEffect(() => {
        void refresh();
        return () => {
            seq.current++;
            walking.current++;
        };
    }, [game]);
    useEffect(() => {
        if (!frame?.channel) return;
        let timer: ReturnType<typeof setTimeout> | undefined;
        let reading = false;
        let dirty = false;
        let closed = false;
        function changed() {
            dirty = true;
            if (reading || timer || closed) return;
            timer = setTimeout(async () => {
                timer = undefined;
                dirty = false;
                reading = true;
                await refresh();
                reading = false;
                if (dirty) changed();
            }, 75);
        }
        const disconnect = subscribe(frame.channel, changed, connect);
        return () => {
            closed = true;
            clearTimeout(timer);
            disconnect?.();
        };
    }, [frame?.channel]);
    useEffect(() => {
        if (!frame?.view) return;
        const epoch = frame.epoch,
            focus = frame.focus;
        function leave() {
            void fetch(base + '/command', {
                method: 'POST',
                keepalive: true,
                headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf() },
                body: JSON.stringify({ action: { kind: 'Leave' }, nonce: crypto.randomUUID(), epoch, actor: focus }),
            }).catch(() => {});
        }
        window.addEventListener('pagehide', leave);
        const unsubscribe = router.on('navigate', ({ detail }) => {
            const params = new URL(detail.page.url, location.origin);
            if (params.pathname !== '/atlas' || Number(params.searchParams.get('game')) !== game) leave();
        });
        return () => {
            unsubscribe();
            window.removeEventListener('pagehide', leave);
        };
    }, [frame?.epoch, Boolean(frame?.view), base, frame?.focus]);
    async function act(action: Action) {
        if (!frame) return;
        const passive = 'kind' in action && action.kind === 'Heartbeat';
        if (pending.current) {
            if (passive) return;
            if (!pending.current.passive) {
                fail('Another action is in progress. Try again when it finishes.');
                return;
            }
            // An idle heartbeat may finish first. Never transfer a queued
            // command to another character or across a restored world.
            const latest = await pending.current.response.catch(() => null);
            if (!latest || pending.current || latest.epoch !== frame.epoch || latest.focus !== frame.focus) {
                fail('Your view changed. Review your action and try again.');
                return;
            }
        }
        if ('company' in action) stop();
        if (!passive) fail('');
        try {
            const response = request<Frame>(base + '/command', {
                action,
                actor: frame.focus,
                epoch: frame.epoch,
                nonce: crypto.randomUUID(),
            });
            pending.current = { passive, response };
            const next = await response;
            seq.current++;
            setFrame(next);
            return next.view;
        } catch (e) {
            fail(String(e));
            void refresh();
        } finally {
            pending.current = null;
        }
    }
    useEffect(() => {
        if (!actor) return;
        const id = setInterval(() => {
            void act({ kind: 'Heartbeat' });
        }, 10000);
        return () => clearInterval(id);
    }, [Boolean(actor), frame?.epoch, frame?.focus]);
    async function walk(to: number, manual = false) {
        if (!view || !actor || view.combat || view.paused || !actor.hp) return;
        if (manual) {
            select(-1);
            preview(-1);
        }
        setMoving(false);
        const travel = ++walking.current;
        const steps = path(view.cells, actor.at, to);
        if (manual && steps.length !== 1) {
            fail('The way is blocked. Select the tile to examine it.');
            return;
        }
        if (!steps.length && actor.at !== to) {
            fail('No known path. Explore the boundary first.');
            return;
        }
        const danger = view.cells.flatMap((t, i) => (t === 'Guard' && view.sight[i] ? [i] : []));
        if (steps.length > 1) setMoving(true);
        try {
            for (const next of steps) {
                if (walking.current !== travel) return;
                const update = await act({ kind: 'Move', to: next });
                if (
                    !update ||
                    update.combat ||
                    update.cells.some((t, i) => t === 'Guard' && update.sight[i] && !danger.includes(i))
                )
                    return;
                await wait(
                    (update.cells[next] === 'Grove' ? 385 : 208) +
                        (update.actor.stance.hidden ? 150 : 0) +
                        100 * update.heights[next],
                );
            }
        } finally {
            if (walking.current === travel) setMoving(false);
        }
    }
    useEffect(() => {
        const press = (e: KeyboardEvent) => {
            if (e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]'))
                return;
            if (e.key === 'Escape') {
                if (tab) open(null);
                else {
                    stop();
                    select(-1);
                    fail('');
                }
                return;
            }
            if (
                tab ||
                (e.target instanceof HTMLElement &&
                    e.target.closest('input,select,textarea,[contenteditable=true],.account'))
            )
                return;
            if (actor && Object.hasOwn(moves, e.key)) {
                e.preventDefault();
                if (!e.repeat) void walk(actor.at + moves[e.key as keyof typeof moves], true);
            }
        };
        window.addEventListener('keydown', press);
        return () => window.removeEventListener('keydown', press);
    });

    function issue(input: string) {
        const command = view && frame && parseCommand(input, view, frame.focus);
        if (!command) {
            fail('No matching action or visible target. Check the command list.');
            return false;
        }
        stop();
        return act(command);
    }
    async function speak(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = e.currentTarget;
        const input = form.elements.namedItem('say');
        if (!(input instanceof HTMLInputElement)) return;
        const draft = input.value;
        const text = draft.trim();
        if (!text) return;
        if (!text.startsWith('/') && new FormData(form).get('audience') !== dest) {
            fail('Choose an available audience before sending.');
            return;
        }
        const acknowledged = text.startsWith('/')
            ? await issue(text)
            : await act({
                  kind: 'Speak',
                  text,
                  channel: dest.startsWith('!')
                      ? { Letter: Number(dest.slice(1)) }
                      : dest.startsWith('@')
                        ? { Direct: Number(dest.slice(1)) }
                        : dest,
              });
        if (acknowledged && input.value === draft) input.value = '';
    }
    if (!frame)
        return (
            <div className="opening" role="status">
                <Compass />
                {error || 'Opening map…'}
            </div>
        );
    const manage = frame.manager && (
        <Link className="manageWorld" href={'/atlas?controls=' + game} aria-label="Manage world">
            <Settings />
            <span>Manage</span>
        </Link>
    );
    if (!actor || !view)
        return (
            <div className="arrival">
                <div className={'art arrivalArt art' + frame.theme} />
                <section>
                    <div className="row">
                        <span className="eyebrow">
                            <Compass />
                            New expedition
                        </span>
                        {manage}
                    </div>
                    <h1>{frame.title}</h1>
                    <p>
                        Choose your traveler. You’ll start at camp with a map to uncover and a journal to record the
                        journey.
                    </p>
                    {frame.customize && <PortraitPicker {...portrait} />}
                    <CharacterEntry frame={frame} account={user.name} act={act} />
                    {error && <p role="alert">{error}</p>}
                </section>
            </div>
        );
    const fight = view.combat;
    const sight = view.sight;
    const cells = view.cells;
    const at = actor.at;
    const focused = selection >= 0 && cells[selection] ? selection : -1;
    const target = hover >= 0 ? hover : focused;
    const examining =
        focused !== at && (canInteract(cells[focused]) || view.life.residents.some((r) => r.at === focused));
    const nearby = [at, ...neighbors(at)].filter(
        (i) =>
            (!examining || focused === i) &&
            sight[i] &&
            canInteract(cells[i]) &&
            !(cells[i] === 'Beacon' && view.chapter),
    );
    const local = view.life.residents.filter((r) => r.close && (!examining || focused === r.at));
    const resident = (i: number) => view.life.residents.find((r) => r.at === i);
    function steps(i: number) {
        return route(cells, at, i, canInteract(cells[i]) || Boolean(resident(i)));
    }
    const marked = fight ? [] : steps(target);
    const selected = canInteract(cells[focused]) ? cells[focused] : (resident(focused)?.name ?? cells[focused]);
    const approach =
        selected &&
        (canInteract(cells[focused]) || resident(focused)) &&
        focused !== at &&
        !neighbors(at).includes(focused);
    const destination = approach ? steps(focused).at(-1) : undefined;
    const Weather = view.life.night
        ? Moon
        : view.weather === 'Rain'
          ? CloudRain
          : view.weather === 'Fog'
            ? CloudFog
            : Sun;
    const known = target >= 0 && cells[target];
    const conditions = [
        actor.infected && 'Infected',
        actor.resting && 'Resting',
        actor.follow && 'Following',
        !actor.hp && 'Down',
        view.paused && 'Paused',
    ].filter(Boolean);
    const busy = view.paused || actor.hp === 0;
    const choices = view.chapter?.choices ?? [];
    const resolved = view.completed || view.chapter?.resolved;
    const atCamp = cells[at] === 'Camp';
    const onExit = cells[at] === 'Exit';
    const doors = atCamp || onExit;
    function choose(i: number) {
        stop();
        select(i);
        fail('');
        if (!cells[i]) {
            fail('Unexplored. Walk to the edge of the light to reveal more.');
            return;
        }
        if (!fight && !busy && !blocks(cells[i]) && !canInteract(cells[i]) && !resident(i)) void walk(i);
    }
    function interact(action: Action) {
        stop();
        void act(action).then((next) => {
            if (next && 'kind' in action && (action.kind === 'Interact' || action.kind === 'Resolve')) {
                select(-1);
                preview(-1);
            }
        });
    }
    const hasClue = actor.journey.clues.includes(actor.region);
    const primary = nearby.includes(focused)
        ? focused
        : nearby.find((i) => cells[i] !== 'Guard' && cells[i] !== 'Gate' && (!hasClue || cells[i] !== 'Guide'));
    const moment = choices.length
        ? 'Choose an outcome'
        : moving
          ? 'On the move'
          : focused >= 0
            ? selected
            : atCamp
              ? 'At camp'
              : onExit
                ? 'At the exit'
                : local.length || nearby.length
                  ? 'Within reach'
                  : 'Exploring';
    return (
        <div className="expedition">
            <div className="theater">
                <header className="location">
                    <div>
                        <div className="eyebrow">
                            <span data-online={status === 'Live'}>{status}</span>
                            <span>{frame.title}</span>
                        </div>
                        <h2>{view.routes[actor.region]}</h2>
                    </div>
                    <div className="conditions">
                        <Weather />
                        <div>
                            <b>
                                {view.weather} · {new Date(view.time % 86400000).toISOString().slice(11, 16)}
                            </b>
                            <span>
                                {view.life.season} {view.life.day} · Year {view.life.year}
                            </span>
                        </div>
                    </div>
                    {manage}
                    <button className="icon" aria-label="How to play" title="How to play" onClick={() => open('Help')}>
                        <CircleHelp />
                    </button>
                </header>
                <div className="scene">
                    <MapStage
                        key={[actor.region, frame.epoch, frame.focus].join('-')}
                        residents={view.life.residents}
                        art={pack.active}
                        theme={view.theme}
                        cells={cells}
                        sight={sight}
                        heights={view.heights}
                        weather={view.weather}
                        night={view.life.night}
                        at={at}
                        others={view.others.map((o) => o.at)}
                        marked={marked}
                        portrait={portrait.id}
                        hover={preview}
                        select={choose}
                        step={fight || busy ? undefined : (to) => void walk(to, true)}
                        selection={focused}
                    />
                    <div className="mapHint">
                        <Compass />
                        {known ? (
                            <>
                                {resident(target)?.name && known !== 'Floor'
                                    ? resident(target)?.name + ' · ' + known
                                    : (resident(target)?.name ?? known)}{' '}
                                · {(target % width) + 1}, {Math.floor(target / width) + 1}
                                {!sight[target]
                                    ? ' · Memory'
                                    : marked.length
                                      ? ' · ' + marked.length + (marked.length === 1 ? ' step' : ' steps')
                                      : ''}
                            </>
                        ) : (
                            <>Tap to walk · Drag to pan</>
                        )}
                    </div>
                    {tab && (
                        <PlayTools
                            key={tab + frame.focus}
                            game={game}
                            view={view}
                            user={user}
                            frame={frame}
                            tab={tab}
                            selection={focused}
                            act={act}
                            portrait={portrait}
                            issue={issue}
                            close={() => open(null)}
                        />
                    )}
                </div>
                {error && (
                    <div className="actionError" role="alert">
                        {error}
                        <button aria-label="Dismiss error" onClick={() => fail('')}>
                            <X />
                        </button>
                    </div>
                )}
                <section
                    className={'actionsNow' + (fight ? ' fighting' : '')}
                    aria-label={fight ? 'Combat' : 'Actions'}
                >
                    {fight ? (
                        <>
                            <div className="actionInfo">
                                <Swords />
                                <div>
                                    <strong>
                                        {fight.turn ? 'Your turn' : 'Waiting'} ·{' '}
                                        <TurnClock
                                            fight={fight}
                                            paused={view.paused}
                                            reconcile={() => void act({ kind: 'Heartbeat' })}
                                        />
                                    </strong>
                                    <small>
                                        {fight.enemy} · {fight.hp} HP {fight.attack && ' · ' + fight.attack}
                                    </small>
                                </div>
                            </div>
                            <div className="options">
                                {(['Strike', 'Defend', 'Flee'] as const).map((kind) => (
                                    <button
                                        key={kind}
                                        className={kind === 'Strike' ? 'primary' : 'outline'}
                                        disabled={busy || !fight.turn}
                                        onClick={() => interact({ kind })}
                                    >
                                        {kind}
                                    </button>
                                ))}
                                {fight.abilities.map((move) => (
                                    <button
                                        key={move.index}
                                        className="outline"
                                        disabled={busy || !fight.turn || actor.supplies < move.cost}
                                        onClick={() => interact({ kind: 'Ability', index: move.index })}
                                    >
                                        {move.name} · {move.skill} · {move.effect} {move.power} · {supplies(move.cost)}
                                    </button>
                                ))}
                            </div>
                        </>
                    ) : (
                        <>
                            <div className="actionInfo">
                                <Footprints />
                                <div>
                                    <strong>{busy ? (view.paused ? 'Paused' : 'Down') : moment}</strong>
                                    <small>
                                        {busy
                                            ? view.paused
                                                ? 'Waiting for the host'
                                                : 'Waiting for help'
                                            : moving
                                              ? 'Escape to stop'
                                              : approach
                                                ? destination !== undefined
                                                    ? 'Move within reach'
                                                    : 'No known path'
                                                : focused >= 0 && !sight[focused]
                                                  ? 'Last seen here'
                                                  : choices.length
                                                    ? 'At the beacon'
                                                    : 'Available actions'}
                                    </small>
                                </div>
                            </div>
                            <div className="options">
                                {moving ? (
                                    <button className="primary" onClick={stop}>
                                        <Square />
                                        Stop
                                    </button>
                                ) : (
                                    !busy && (
                                        <>
                                            {destination !== undefined && (
                                                <button className="primary" onClick={() => void walk(destination)}>
                                                    <Footprints />
                                                    Approach {selected}
                                                </button>
                                            )}
                                            {choices.map((c, i) => (
                                                <button
                                                    key={i}
                                                    className="primary"
                                                    onClick={() => interact({ kind: 'Resolve', choice: i })}
                                                >
                                                    {c.label} · {c.method} · {supplies(c.cost)}
                                                </button>
                                            ))}
                                            {nearby.map((i) => {
                                                const tile = cells[i];
                                                return (
                                                    canInteract(tile) && (
                                                        <button
                                                            key={i}
                                                            className={
                                                                destination === undefined && i === primary
                                                                    ? 'primary'
                                                                    : 'outline'
                                                            }
                                                            onClick={() => interact({ kind: 'Interact', at: i })}
                                                        >
                                                            {tile === 'Guide' ? (
                                                                <MessageCircle />
                                                            ) : tile === 'Guard' ? (
                                                                <Swords />
                                                            ) : (
                                                                <Sparkles />
                                                            )}
                                                            {actions[tile]}
                                                        </button>
                                                    )
                                                );
                                            })}
                                            {local.slice(0, 2).map((r) => (
                                                <button
                                                    key={r.id}
                                                    className={r.at === focused ? 'primary' : 'outline'}
                                                    onClick={() =>
                                                        interact({
                                                            kind: 'Living',
                                                            order: { kind: 'Talk', resident: r.id },
                                                        })
                                                    }
                                                >
                                                    <MessageCircle />
                                                    Talk to {r.name}
                                                </button>
                                            ))}
                                            {local.length > 2 && (
                                                <button className="outline" onClick={() => open('World')}>
                                                    Other residents
                                                </button>
                                            )}
                                            {onExit && !examining && view.life.travel.enabled && (
                                                <button className="primary" onClick={() => open('Travel')}>
                                                    Choose destination
                                                </button>
                                            )}
                                            {atCamp && !examining && (
                                                <button className="outline" onClick={() => interact({ kind: 'Rest' })}>
                                                    <Tent />
                                                    Rest{' '}
                                                    {view.life.rest_cost > 0 && ' · ' + supplies(view.life.rest_cost)}
                                                </button>
                                            )}
                                            {sight[focused] && (
                                                <button
                                                    className="outline"
                                                    onClick={() => interact({ kind: 'Inspect', at: focused })}
                                                >
                                                    <ScanSearch />
                                                    Inspect {cells[focused]}
                                                </button>
                                            )}
                                            {focused < 0 &&
                                                !atCamp &&
                                                !local.length &&
                                                !nearby.length &&
                                                !choices.length && (
                                                    <button className="outline" onClick={() => choose(at)}>
                                                        <ScanSearch />
                                                        Look here
                                                    </button>
                                                )}
                                        </>
                                    )
                                )}
                            </div>
                            {focused >= 0 && !moving && (
                                <button className="icon" aria-label="Clear selection" onClick={() => select(-1)}>
                                    <X />
                                </button>
                            )}
                        </>
                    )}
                </section>
                <nav className="tools" aria-label="Game tools">
                    {(Object.keys(tools) as Tool[])
                        .filter((t) => t !== 'Help' && t !== 'Report' && (t !== 'AI' || user.permissions.ai))
                        .map((t) => {
                            const Icon = tools[t];
                            return (
                                <button key={t} aria-pressed={tab === t} onClick={() => open(tab === t ? null : t)}>
                                    <Icon />
                                    {t}
                                </button>
                            );
                        })}
                </nav>
            </div>
            <aside className="hud">
                <section className="vitals">
                    <button className="heroSheet" aria-label="Open character sheet" onClick={() => open('Sheet')}>
                        <Portrait id={portrait.id} />
                        <b title={'Level ' + view.level}>{view.level}</b>
                    </button>
                    <div>
                        <h2>{actor.name}</h2>
                        <p>
                            {actor.class} · {actor.xp} XP
                        </p>
                        <div className="health">
                            <Heart />
                            <span>
                                <i style={{ width: Math.min(100, actor.hp * 5) + '%' }} />
                            </span>
                            <strong>{actor.hp}/20</strong>
                        </div>
                    </div>
                    <div className="carried">
                        <Package />
                        {supplies(actor.supplies)}
                        <button
                            type="button"
                            onClick={() => interact({ kind: 'Treat' })}
                            disabled={busy || !actor.supplies || Boolean(fight)}
                        >
                            <HeartPulse />
                            Use supply
                        </button>
                    </div>
                    {conditions.length > 0 && <b className="effects">{conditions.join(' · ')}</b>}
                </section>
                <button
                    className="recent"
                    onClick={() => document.getElementById('journal')?.scrollIntoView({ block: 'center' })}
                >
                    <MessageCircle />
                    <span key={actor.journal[0]}>{actor.journal[0] || 'Open journal'}</span>
                </button>
                <section className="mission">
                    <div className="eyebrow">
                        <Compass />
                        {resolved ? 'Completed' : 'Objective'}
                    </div>
                    <h3>{view.chapter?.title || view.quest || 'Explore freely'}</h3>
                    <p>
                        {fight ? (
                            'Choose a move on your turn.'
                        ) : choices.length ? (
                            'Choose how to resolve the chapter.'
                        ) : view.life.work.length ? (
                            <button onClick={() => open('World')}>
                                Work in progress · {view.life.work[0].minutes}m
                            </button>
                        ) : resolved && doors ? (
                            'Open Travel to see available routes.'
                        ) : destination !== undefined ? (
                            'Move next to ' + selected + ' to interact.'
                        ) : !hasClue && nearby.some((i) => cells[i] === 'Guide') ? (
                            'Ask the guide for a clue, then follow the trail.'
                        ) : cells.some((c, i) => c === 'Beacon' && sight[i]) && !resolved ? (
                            'Select the beacon to approach it.'
                        ) : hasClue && cells.some((c, i) => c === 'Gate' && sight[i]) ? (
                            'Select the gate to approach it. A failed lock attempt can start combat.'
                        ) : (
                            'Walk to the edge of the light to reveal more.'
                        )}
                    </p>
                </section>
                <Journal
                    key={frame.focus}
                    view={view}
                    focus={frame.focus}
                    dest={dest}
                    speak={speak}
                    address={address}
                    open={open}
                />
            </aside>
        </div>
    );
}

import type { Available, Departure } from './adventure';
import { parseCommand } from './commands';
import { CharacterEntry, Advancement, Roster } from './Roster';
import type { CharacterAction, Build, RosterFrame } from './characters';
import { Society, type Life, type Order } from './Society';
import { DiceTray, type Cast } from './Dice';
import { Travel } from './Travel';
import { ReportForm } from './Reports';
import { skills, type Skill } from './Chapters';
import { Prompt } from './Story';
import { useArt } from './Art';
import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import Echo from 'laravel-echo';
import Pusher from 'pusher-js';
import {
    ArrowDown,
    ArrowUp,
    ArrowLeft,
    ArrowRight,
    Compass,
    Settings,
    Heart,
    Package,
    Send,
    Users,
} from 'lucide-react';
import { csrf, request, RequestError, type Viewer } from '../connection';
import { Posture, TargetActions, type PlayerControls, type Stance, type Tactic } from './Tactics';
import { Grid } from './Grid';
import { path, neighbors, width, blocks, type Tile } from './world';

type Character = {
    primary?: boolean;
    cover: boolean;
    id: number;
    name: string;
    hp: number;
    at: number;
    party: number | null;
};
type Actor = Omit<Character, 'id'> & {
    build: Build;
    journey: {
        inventory: string[];
        skills: number[];
        standing: Record<string, number>;
        contacts: Record<string, number>;
    };
    class: string;
    region: number;
    supplies: number;
    infected: boolean;
    xp: number;
    resting: number | null;
    stance: Stance;
    follow: number | null;
    journal: string[];
};
type View = {
    life: Life;
    chapter: null | {
        title: string;
        faction: string;
        resolved: boolean;
        choices: { label: string; method: Skill; cost: number }[];
    };
    actor: Actor;
    level: number;
    others: Character[];
    cells: (Tile | null)[];
    heights: number[];
    tactics: PlayerControls;
    sight: boolean[];
    routes: string[];
    visited: number[];
    departures: Departure[] | null;
    combat: null | {
        at: number;
        hp: number;
        turn: boolean;
        remaining: number;
        enemy: string;
        attack: string | null;
        abilities: Available[];
    };
    time: number;
    weather: string;
    quest: string;
    completed: boolean;
    paused: boolean;
    theme: number;
    pvp: boolean;
    global: boolean;
    clock: number;
};
type Frame = RosterFrame & {
    title: string;
    channel: string;
    epoch: number;
    manager: boolean;
    classes: string[];
    customize: boolean;
    view: View | null;
};
type Action =
    | { kind: 'Tactic'; order: Tactic }
    | { kind: 'Ability'; index: number }
    | CharacterAction
    | { kind: 'Challenge'; resident: number }
    | { kind: 'Living'; order: Order }
    | Cast
    | { kind: 'Resolve'; choice: number }
    | { kind: 'Train'; skill: Skill }
    | { kind: 'Move'; to: number }
    | { kind: 'Travel'; region: number }
    | { kind: 'Inspect' | 'Interact'; at: number }
    | { kind: 'Strike' | 'Defend' | 'Flee' | 'Rest' | 'Treat' | 'Heartbeat' | 'Leave' }
    | { kind: 'Party' | 'Follow'; leader: number | null }
    | { kind: 'Duel' | 'Assist'; target: number }
    | { kind: 'Roll'; count: number; faces: number; share: boolean }
    | { kind: 'Speak'; channel: string | { Direct: number } | { Letter: number }; text: string };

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
        [tab, open] = useState('Journal'),
        [dest, address] = useState('Local');
    const seq = useRef(0),
        walking = useRef(0),
        pending = useRef<{ passive: boolean; response: Promise<Frame> } | null>(null);
    const view = frame?.view;
    const actor = view?.actor;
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
        return () => window.removeEventListener('pagehide', leave);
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
        if ('company' in action) walking.current++;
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
        if (!view || !actor || view.combat) return;
        const travel = ++walking.current;
        const steps = path(view.cells, actor.at, to);
        if (manual && steps.length !== 1) return;
        if (!steps.length && actor.at !== to) {
            fail('No known path. Explore the boundary first.');
            return;
        }
        const danger = view.cells.flatMap((t, i) => (t === 'Guard' && view.sight[i] ? [i] : []));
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
    }
    useEffect(() => {
        const press = (e: KeyboardEvent) => {
            if (e.target instanceof HTMLElement && e.target.closest('input,select,textarea,dialog')) return;
            if (e.key === 'Escape') {
                walking.current++;
                select(-1);
            }
            if (actor && Object.hasOwn(moves, e.key)) {
                e.preventDefault();
                if (!e.repeat) void walk(actor.at + moves[e.key as keyof typeof moves], true);
            }
        };
        window.addEventListener('keydown', press);
        return () => window.removeEventListener('keydown', press);
    });
    const tabs = ['Journal', 'World', 'Party', 'Travel', 'Dice', 'Sheet', 'Roster', 'AI'];
    function issue(input: string) {
        const command = view && frame && parseCommand(input, view, frame.focus);
        if (!command) {
            fail('No matching action or visible target. Check the command list.');
            return false;
        }
        walking.current++;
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
    if (!frame) return <p>{error || 'Opening map…'}</p>;
    if (!actor || !view)
        return (
            <div className="columns">
                <div className="stack">
                    <span className="eyebrow">New expedition</span>
                    <h1>{frame.title}</h1>
                    <div className="panel stack">
                        <CharacterEntry frame={frame} account={user.name} act={act} />
                        {error && <p role="alert">{error}</p>}
                        {frame.manager && <a href={'/atlas?controls=' + game}>Manage world</a>}
                    </div>
                </div>
                <div className={'intro art art' + frame.theme} />
            </div>
        );
    const nearby = [actor.at, ...neighbors(actor.at)].filter(
        (i) => view.sight[i] && ['Guard', 'Gate', 'Ruin', 'Guide', 'Cache', 'Beacon'].includes(view.cells[i] ?? ''),
    );
    const fight = view.combat;
    const channels = [
        ...(view.life.allow_local ? ['Local', 'Whisper', 'Shout'] : []),
        ...(view.life.allow_party ? ['Party'] : []),
        ...(view.global ? ['Global'] : []),
    ];
    const visibleIds = new Set(view.others.map((o) => o.id));
    const contacts = [...view.others, ...view.life.addresses.filter((person) => !visibleIds.has(person.id))];
    return (
        <div className="stack">
            <div className="row wrap">
                <div>
                    <div className="eyebrow">
                        {frame.title} · {status}
                    </div>
                    <h2>{view.routes[actor.region]}</h2>
                </div>
                <div className="bar">
                    <span>
                        {view.weather} · {view.life.season} {view.life.day} · Year {view.life.year} ·{' '}
                        {new Date(view.time % 86400000).toISOString().slice(11, 16)}
                    </span>
                    {frame.manager && (
                        <a href={'/atlas?controls=' + game}>
                            <Settings />
                            Manage
                        </a>
                    )}
                </div>
            </div>
            <div className="columns play">
                <section className="stack">
                    <div className="bar">
                        <strong>{actor.name}</strong>
                        <span>
                            {actor.class} · Lv {view.level} · {actor.xp} XP
                        </span>
                        <span>
                            <Heart />
                            {actor.hp}/20
                        </span>
                        <span>
                            <Package />
                            {actor.supplies}
                        </span>
                        {actor.infected && <b>Infected</b>}
                        {actor.resting && <b>Resting</b>}
                        {view.paused && <b>Paused</b>}
                    </div>
                    <Grid
                        residents={view.life.residents}
                        art={pack.active}
                        theme={view.theme}
                        cells={view.cells}
                        sight={view.sight}
                        heights={view.heights}
                        weather={view.weather}
                        night={view.life.night}
                        at={actor.at}
                        others={view.others.map((o) => o.at)}
                        marked={path(view.cells, actor.at, hover)}
                        hover={preview}
                        select={(i) => {
                            select(i);
                            walking.current++;
                            if (!blocks(view.cells[i])) void walk(i);
                        }}
                    />
                    <div className="bar pad">
                        {[ArrowLeft, ArrowUp, ArrowDown, ArrowRight].map((Icon, i) => (
                            <button
                                aria-label={Object.keys(moves)[i]}
                                key={i}
                                onClick={() => void walk(actor.at + [-1, -width, width, 1][i], true)}
                            >
                                <Icon />
                            </button>
                        ))}
                        <button
                            onClick={() => {
                                walking.current++;
                            }}
                        >
                            Stop
                        </button>
                    </div>
                    {error && <p role="alert">{error}</p>}
                    {fight ? (
                        <div className="panel stack">
                            <h3>
                                {fight.enemy} · {fight.hp} HP · {fight.turn ? 'Your turn' : 'Waiting'} ·{' '}
                                <TurnClock
                                    fight={fight}
                                    paused={view.paused}
                                    reconcile={() => void act({ kind: 'Heartbeat' })}
                                />
                            </h3>
                            <div className="bar">
                                {fight.attack && <span>Counterattack · {fight.attack}</span>}
                                {(['Strike', 'Defend', 'Flee'] as const).map((kind) => (
                                    <button key={kind} disabled={!fight.turn} onClick={() => void act({ kind })}>
                                        {kind}
                                    </button>
                                ))}
                            </div>
                            {fight.abilities.map((move) => (
                                <button
                                    key={move.index}
                                    disabled={!fight.turn || actor.supplies < move.cost}
                                    className="outline"
                                    onClick={() => void act({ kind: 'Ability', index: move.index })}
                                >
                                    {move.name} · {move.skill} · {move.effect} {move.power} · {move.cost} supplies
                                </button>
                            ))}
                        </div>
                    ) : (
                        <div className="bar">
                            {view.life.residents.some((r) => r.close) && (
                                <button className="selected" onClick={() => open('World')}>
                                    Meet resident
                                </button>
                            )}
                            {nearby
                                .filter((at) => !view.chapter || view.cells[at] !== 'Beacon')
                                .map((at) => (
                                    <button
                                        key={at}
                                        className="selected"
                                        onClick={() => void act({ kind: 'Interact', at })}
                                    >
                                        Interact · {view.cells[at]}
                                    </button>
                                ))}
                            {view.sight[selection] && (
                                <button onClick={() => void act({ kind: 'Inspect', at: selection })}>
                                    Inspect {view.cells[selection]}
                                </button>
                            )}
                            <button onClick={() => void act({ kind: 'Treat' })}>Use supply</button>
                            {view.cells[actor.at] === 'Camp' && (
                                <button onClick={() => void act({ kind: 'Rest' })}>
                                    Rest {view.life.rest_cost > 0 && ' · ' + view.life.rest_cost + ' supplies'}
                                </button>
                            )}
                        </div>
                    )}
                </section>
                <aside className="panel stack">
                    <div className="eyebrow">
                        <Compass />
                        {view.completed ? 'Completed' : 'Objective'}
                    </div>
                    <h3>{view.chapter?.title || view.quest || 'Explore freely'}</h3>
                    {view.chapter?.choices.map((c, i) => (
                        <button key={i} className="outline" onClick={() => void act({ kind: 'Resolve', choice: i })}>
                            {c.label} · {c.method} · {c.cost} supplies
                        </button>
                    ))}
                    {tab === 'Roster' && (
                        <Roster
                            frame={frame}
                            act={act}
                            account={user.name}
                            actor={actor}
                            regions={view.routes}
                            others={view.others}
                        />
                    )}
                    {tab === 'Sheet' && (
                        <div className="stack">
                            <Advancement frame={frame} act={act} build={actor.build} />
                            <h3>Skills</h3>
                            <p>
                                Train at camp · {view.life.training.cost} supplies · {view.life.training.minutes}m
                            </p>
                            {skills.map((skill, i) => (
                                <div className="row" key={skill}>
                                    {skill} +{actor.journey.skills[i]}
                                    <button
                                        className="outline"
                                        disabled={!view.life.training.enabled}
                                        onClick={() => void act({ kind: 'Train', skill })}
                                    >
                                        Train
                                    </button>
                                </div>
                            ))}
                            <h3>Relics</h3>
                            <p>{actor.journey.inventory.join(', ') || 'No relics found.'}</p>
                            <h3>Standing</h3>
                            {Object.entries(actor.journey.standing).map(([name, n]) => (
                                <p key={name}>
                                    {name} · {n}
                                </p>
                            ))}
                            <h3>Contacts</h3>
                            {Object.entries(actor.journey.contacts).map(([name, n]) => (
                                <p key={name}>
                                    {name} · {n} visits
                                </p>
                            ))}
                        </div>
                    )}
                    <div className="bar">
                        {tabs.map((t) => (
                            <button key={t} onClick={() => open(t)} className={tab === t ? 'selected' : ''}>
                                {t}
                            </button>
                        ))}
                    </div>
                    {tab === 'AI' && (
                        <>
                            <Prompt purpose="Personal" game={game} />
                            {view.sight[selection] && (
                                <Prompt
                                    key={actor.region + '-' + selection}
                                    purpose="Discovery"
                                    game={game}
                                    subject={selection}
                                    draft={'Describe this ' + view.cells[selection] + ' as I approach.'}
                                />
                            )}
                            <Prompt
                                key={[frame.focus, frame.epoch, actor.region, actor.at].join('-')}
                                purpose="Interpret"
                                game={game}
                                resolveCommand={(text) => parseCommand(text, view, frame.focus)}
                                accept={(text) => void issue(text)}
                            />
                        </>
                    )}
                    {tab === 'World' && actor.journal[0] && <p aria-live="polite">{actor.journal[0]}</p>}
                    {tab === 'World' && (
                        <Society
                            life={view.life}
                            challenge={(resident) => void act({ kind: 'Challenge', resident })}
                            camp={view.cells[actor.at] === 'Camp'}
                            game={game}
                            send={(order) => void act({ kind: 'Living', order })}
                        />
                    )}{' '}
                    {tab === 'Journal' && (
                        <>
                            <div className="log">
                                {actor.journal.map((entry, i) => (
                                    <p key={i}>{entry}</p>
                                ))}
                            </div>
                            <details>
                                <summary>Journal commands</summary>
                                <p>/north · /south · /east · /west · /inspect 3,7 · /interact east · /travel 2</p>
                                <p>
                                    /party create · /party join NAME · /party leave · /follow · /unfollow · /revive NAME
                                </p>
                                <p>/rest · /treat · /train insight · /strike · /defend · /flee · /roll 2d6</p>
                                <p>/talk NAME · /gift NAME · /challenge NAME · /ability NAME · /choose 2</p>
                                <p>
                                    /craft · /research · /formation left · /sneak · /search · /tune 3 · /language NAME
                                </p>
                                <p>
                                    Columns, rows and destinations start at one. Use exact names for nearby travelers
                                    and residents.
                                </p>
                            </details>
                            <form key={frame.focus} className="stack" onSubmit={(e) => void speak(e)}>
                                <select
                                    name="audience"
                                    aria-label="Audience"
                                    value={dest}
                                    onChange={(e) => address(e.target.value)}
                                >
                                    {!view.life.allow_local && (
                                        <option disabled value="Local">
                                            Choose a channel
                                        </option>
                                    )}
                                    {channels.map((c) => (
                                        <option key={c}>{c}</option>
                                    ))}
                                    {view.life.radio && view.life.frequency > 0 && (
                                        <option value="Radio">Radio {view.life.frequency}</option>
                                    )}
                                    {view.life.telepathy && actor.party && <option>Telepathy</option>}
                                    {view.life.ooc && <option value="OutOfCharacter">Out of character</option>}
                                    {view.life.letters &&
                                        contacts.map((o) => (
                                            <option key={'letter' + o.id} value={'!' + o.id}>
                                                Letter · {o.name}
                                            </option>
                                        ))}
                                    {view.life.allow_direct &&
                                        view.others.map((o) => (
                                            <option value={'@' + o.id} key={o.id}>
                                                {o.name}
                                            </option>
                                        ))}
                                </select>
                                <div className="row">
                                    <input name="say" placeholder="Speak or /roll 2d6" required maxLength={500} />
                                    <button aria-label="Send">
                                        <Send />
                                    </button>
                                </div>
                            </form>
                            <ReportForm game={game} others={view.others} />
                        </>
                    )}
                    {tab === 'Dice' && <DiceTray cast={async (action) => (await act(action))?.actor.journal[0]} />}
                    {tab === 'Travel' && (
                        <p>
                            {view.life.travel.enabled
                                ? 'Travel · ' + view.life.travel.minutes + 'm · ' + view.life.travel.cost + ' supplies'
                                : 'Travel is disabled'}
                        </p>
                    )}
                    {tab === 'Travel' && view.life.travel.enabled && (
                        <Travel
                            departures={view.departures}
                            regions={view.routes}
                            origin={actor.region}
                            theme={view.theme}
                            visited={view.visited}
                            travel={(region) => void act({ kind: 'Travel', region })}
                        />
                    )}
                    {tab === 'Party' && (
                        <>
                            <button
                                className="outline"
                                onClick={() => void act({ kind: 'Party', leader: actor.party ? null : frame.focus })}
                            >
                                <Users />
                                {actor.party ? 'Leave party' : 'Form party'}
                            </button>
                            {actor.party && actor.party !== frame.focus && (
                                <button
                                    onClick={() =>
                                        void act({ kind: 'Follow', leader: actor.follow ? null : actor.party })
                                    }
                                >
                                    {actor.follow ? 'Stop following' : 'Follow leader'}
                                </button>
                            )}
                            <Posture
                                rules={view.tactics}
                                stance={actor.stance}
                                act={(order) => void act({ kind: 'Tactic', order })}
                            />
                            <p>In sight</p>
                            {view.others.map((o) => (
                                <div key={o.id} className="bar">
                                    {o.name} · {o.hp} HP
                                    {o.party === o.id && (
                                        <button onClick={() => void act({ kind: 'Party', leader: o.id })}>Join</button>
                                    )}
                                    <TargetActions
                                        target={o.id}
                                        rules={view.tactics}
                                        ally={actor.party !== null && actor.party === o.party}
                                        down={!o.hp}
                                        cover={o.cover}
                                        act={(order) => void act({ kind: 'Tactic', order })}
                                    />
                                    {view.pvp && (
                                        <button onClick={() => void act({ kind: 'Duel', target: o.id })}>Attack</button>
                                    )}
                                    {!o.hp && (
                                        <button onClick={() => void act({ kind: 'Assist', target: o.id })}>
                                            Revive
                                        </button>
                                    )}
                                </div>
                            ))}
                        </>
                    )}
                </aside>
            </div>
        </div>
    );
}

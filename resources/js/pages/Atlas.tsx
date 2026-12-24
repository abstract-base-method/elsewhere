import { Link, router, usePage } from '@inertiajs/react';
import { useEffect, useState, type FormEvent } from 'react';
import {
    ArrowRight,
    BookOpen,
    ChevronDown,
    Compass,
    Crown,
    DoorOpen,
    EyeOff,
    Globe2,
    KeyRound,
    Layers,
    LibraryBig,
    LockKeyhole,
    Mail,
    Map,
    Plus,
    RefreshCw,
    ScrollText,
    Search,
    Settings2,
    Users,
} from 'lucide-react';
import { type Viewer, request } from '../connection';
import { Shell, Modal } from '../ui';
import { Builder } from '../game/Builder';
import { Catalogue } from '../game/Governance';
import { Reports } from '../game/Reports';
import { Connection } from '../game/Story';
import { Controls, AdminPage } from '../game/Controls';
import { Play } from '../game/Play';
import { themes, type Listing } from '../game/world';
import '../../css/game.css';
import '../../css/atlas.css';

type Admission = Pick<Listing, 'id' | 'seat' | 'title' | 'question' | 'protected'> &
    Partial<Pick<Listing, 'visibility' | 'theme'>>;
const joined = ({ seat }: Admission) => seat === 'dm' || seat === 'player';
const full = (game: Listing) => game.capacity > 0 && game.players >= game.capacity;

function access(game: Listing) {
    if (game.seat === 'blocked') return { label: 'Unavailable', disabled: true };
    if (game.seat === 'pending') return { label: 'Pending', disabled: true };
    if (full(game)) return { label: 'Full', disabled: true };
    if (game.seat === 'invited') return { label: 'Accept invitation', disabled: false };
    if (game.allowlist || game.visibility === 'Private') return { label: 'By invitation', disabled: true };
    if (game.visibility === 'Unlisted') return { label: 'Link required', disabled: true };
    return { label: game.visibility === 'Request' ? 'Apply' : 'Join', disabled: false };
}

function Entry({ game, select }: { game: Listing; select: (game: Listing) => void }) {
    const Visibility = { Public: Globe2, Private: LockKeyhole, Unlisted: EyeOff, Request: ScrollText }[game.visibility];
    const { label, disabled } = access(game);
    return (
        <article className="atlas-world">
            <div className="atlas-cover">
                <div aria-hidden className={'art art' + game.theme} />
                <div className="atlas-markers">
                    <span>
                        <Visibility />
                        {game.visibility === 'Request' ? 'By request' : game.visibility}
                    </span>
                    {game.seat === 'dm' ? (
                        <span>
                            <Crown />
                            Director
                        </span>
                    ) : game.seat === 'invited' ? (
                        <span>
                            <Mail />
                            Invited
                        </span>
                    ) : game.protected && !joined(game) ? (
                        <span>
                            <KeyRound />
                            Password
                        </span>
                    ) : null}
                </div>
                <div className="atlas-caption">
                    <p className="eyebrow">{themes[game.theme]}</p>
                    <h3>{game.title}</h3>
                </div>
            </div>
            <div className="atlas-actions">
                <span className="atlas-players">
                    <Users />
                    {game.players}
                    {game.capacity > 0 && ' / ' + game.capacity}
                    <span className="sr-only"> players</span>
                </span>
                {game.manager && (
                    <Link href={'/atlas?controls=' + game.id} className="atlas-manage">
                        <Settings2 />
                        Manage
                    </Link>
                )}
                {joined(game) ? (
                    <Link className="atlas-enter" href={'/atlas?game=' + game.id}>
                        Play <ArrowRight />
                    </Link>
                ) : (
                    <button className="atlas-enter" disabled={disabled} onClick={() => select(game)}>
                        {label}
                    </button>
                )}
            </div>
        </article>
    );
}

function Join({ game, inviteKey, close }: { game: Admission; inviteKey: string | null; close: () => void }) {
    const [error, fail] = useState('');
    const [busy, setBusy] = useState(false);
    const invited = game.seat === 'invited';
    const apply = !invited && game.visibility === 'Request';
    const questions = invited ? [] : (game.question?.trim().split(/\r?\n/) ?? []);
    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        fail('');
        const form = new FormData(event.currentTarget);
        try {
            const result = await request<string>('/games/' + game.id + '/join', {
                passcode: form.get('passcode'),
                answer:
                    form
                        .getAll('answer')
                        .filter((answer) => typeof answer === 'string')
                        .join('\n') || null,
                link: inviteKey,
            });
            router.visit(result === 'pending' ? '/atlas' : '/atlas?game=' + game.id, { replace: Boolean(inviteKey) });
        } catch (e) {
            fail(String(e));
            setBusy(false);
        }
    }
    return (
        <Modal title={game.title} close={close}>
            <form className="atlas-admission" onSubmit={submit} aria-busy={busy}>
                <div className={'atlas-seal art art' + (game.theme ?? 0)}>
                    <span className="eyebrow">
                        {invited ? <Mail /> : apply ? <ScrollText /> : <DoorOpen />}
                        {invited ? 'Invitation' : apply ? 'Request a seat' : 'Join world'}
                    </span>
                </div>
                <p>
                    {apply
                        ? 'The host will review your request. Check the atlas for approval.'
                        : 'Take a seat in this world, then prepare your traveler at camp.'}
                </p>
                {!invited && game.protected && (
                    <label>
                        World password
                        <input type="password" name="passcode" autoComplete="off" required />
                    </label>
                )}
                {questions.map((prompt, index) => (
                    <label key={index}>
                        {prompt}
                        <input name="answer" required maxLength={Math.floor(501 / questions.length) - 1} />
                    </label>
                ))}
                {questions.length > 0 && (
                    <small>Membership managers can read your answers. Leave out private details.</small>
                )}
                {error && <p role="alert">{error}</p>}
                <button className="primary" disabled={busy}>
                    {busy ? 'Sending…' : apply ? 'Send application' : 'Continue'} <ArrowRight />
                </button>
            </form>
        </Modal>
    );
}

function Featured({ games, create, select }: { games: Listing[]; create: boolean; select: (game: Listing) => void }) {
    const current = games.find(joined);
    const invitation = games.find((game) => game.seat === 'invited' && !full(game));
    const game = current ?? invitation;
    return (
        <section className="atlas-horizon">
            <div aria-hidden className={'atlas-scene art art' + (game?.theme ?? 0)} />
            <svg className="atlas-sky" viewBox="0 0 520 260" fill="none" aria-hidden>
                <path d="M-2 121Q240 -12 360 86T522 97" stroke="currentColor" strokeDasharray="2 6" />
                <circle cx="360" cy="86" r="68" stroke="currentColor" strokeOpacity=".33" />
                <circle cx="360" cy="86" r="81" stroke="currentColor" strokeDasharray="1 4" />
                <path d="M360 60L364 82L386 86L364 90L360 112L356 90L334 86L356 82Z" fill="currentColor" />
                <path d="M326 52L394 120M394 52L326 120" stroke="currentColor" strokeOpacity=".65" />
                <circle cx="132" cy="62" r="3" fill="currentColor" />
                <circle cx="420" cy="123" r="3" fill="currentColor" />
            </svg>
            <p className="eyebrow">
                {current ? <Compass /> : invitation ? <Mail /> : <Map />}
                {current ? 'Recently active' : invitation ? 'You’re invited' : 'Explorer’s atlas'}
            </p>
            <h1>{game?.title ?? 'Your first expedition'}</h1>
            {game ? (
                <div className="atlas-facts">
                    {themes[game.theme]} <i /> {game.players} {game.players === 1 ? 'player' : 'players'}
                    {current?.seat === 'dm' && (
                        <>
                            <i /> Director
                        </>
                    )}
                </div>
            ) : (
                <p className="atlas-intro">
                    {games.length
                        ? 'Find a world, choose a traveler and set out from camp.'
                        : create
                          ? 'Choose a setting and invite your party to a new world.'
                          : 'Ask your host for a world invitation. Your journey starts here.'}
                </p>
            )}
            <div className="atlas-shortcuts">
                {current ? (
                    <Link className="primary" href={'/atlas?game=' + current.id}>
                        Continue <ArrowRight />
                    </Link>
                ) : invitation ? (
                    <button className="primary" onClick={() => select(invitation)}>
                        Accept invitation <ArrowRight />
                    </button>
                ) : games.length ? (
                    <a href="#worlds" className="primary">
                        Browse worlds <ChevronDown />
                    </a>
                ) : create ? (
                    <Link className="primary" href="/atlas?build">
                        <Plus /> Create world
                    </Link>
                ) : null}
                <Link className={games.length || create ? 'atlas-guide' : 'primary'} href="/guide">
                    <BookOpen /> Field guide
                </Link>
            </div>
        </section>
    );
}

const filters = {
    All: () => true,
    Joined: joined,
    Invited: (game: Listing) => game.seat === 'invited',
    Pending: (game: Listing) => game.seat === 'pending',
};

function Directory({ games, select, user }: { games: Listing[]; select: (game: Listing) => void; user: Viewer }) {
    const [filter, show] = useState<keyof typeof filters>('All');
    const [theme, setTheme] = useState('');
    const [query, search] = useState('');
    const list = games.filter(
        (g) =>
            filters[filter](g) &&
            (!theme || themes[g.theme] === theme) &&
            g.title.toLowerCase().includes(query.trim().toLowerCase()),
    );
    return (
        <section id="worlds" className="atlas-directory" aria-labelledby="worlds-title" tabIndex={-1}>
            <div className="atlas-heading">
                <h2 id="worlds-title">Worlds</h2>
                <div className="atlas-rule" />
                {(user.permissions.create || user.permissions.publish) && (
                    <Link className="atlas-presets" href="/atlas?presets" title="Preset library">
                        <LibraryBig />
                        <span>Preset library</span>
                    </Link>
                )}
                {user.permissions.create && (
                    <Link className="outline" href="/atlas?build">
                        <Plus />
                        Create world
                    </Link>
                )}
            </div>
            <div className="atlas-toolbar">
                <div className="atlas-filters" role="group" aria-label="Membership">
                    {(Object.keys(filters) as (keyof typeof filters)[]).map((name) => {
                        const count = games.filter(filters[name]).length;
                        if (!count && (name === 'Invited' || name === 'Pending')) return null;
                        return (
                            <button key={name} aria-pressed={filter === name} onClick={() => show(name)}>
                                {name}
                                <span>{count}</span>
                            </button>
                        );
                    })}
                </div>
                <label className="atlas-search">
                    <Search />
                    <input
                        type="search"
                        aria-label="Search worlds"
                        placeholder="Search worlds"
                        value={query}
                        onChange={(e) => search(e.target.value)}
                    />
                </label>
                <label className="atlas-theme">
                    <Layers />
                    <select aria-label="Setting" value={theme} onChange={(e) => setTheme(e.target.value)}>
                        <option value="">All settings</option>
                        {themes.map((name) => (
                            <option key={name}>{name}</option>
                        ))}
                    </select>
                    <ChevronDown />
                </label>
            </div>
            <div className="sr-only" role="status">
                {list.length} {list.length === 1 ? 'world' : 'worlds'} found
            </div>
            {!list.length ? (
                <div className="atlas-state">
                    <Compass />
                    <h3>
                        {filter === 'Joined' && !games.some(joined)
                            ? 'You haven’t joined a world yet'
                            : 'No matching worlds'}
                    </h3>
                    <button
                        className="outline"
                        onClick={() => {
                            show('All');
                            setTheme('');
                            search('');
                        }}
                    >
                        Show all worlds
                    </button>
                </div>
            ) : (
                <div className="atlas-grid">
                    {list.map((game) => (
                        <Entry key={game.id} game={game} select={select} />
                    ))}
                </div>
            )}
        </section>
    );
}

const firstSteps = [
    {
        title: 'Choose a traveler',
        slug: 'arrival/choose-a-traveler',
        art: 1,
        description: 'Learn how to pick your class, traits and starting skills.',
    },
    {
        title: 'Read the map',
        slug: 'exploration/walk-and-inspect',
        art: 4,
        description: 'Take your first steps and inspect the world around camp.',
    },
    {
        title: 'Form a party',
        slug: 'party/form-a-party',
        art: 2,
        description: 'Meet nearby travelers and follow a party leader.',
    },
];

function FirstSteps({ user }: { user: Viewer }) {
    return (
        <section className="atlas-first">
            <div className="atlas-heading">
                <h2>Before you set out</h2>
                <div className="atlas-rule" />
                {(user.permissions.create || user.permissions.publish) && (
                    <Link className="atlas-presets" href="/atlas?presets" title="Preset library">
                        <LibraryBig />
                        <span>Preset library</span>
                    </Link>
                )}
            </div>
            <p>
                No worlds yet. Public worlds and private invitations will appear here. Open your host’s world link while
                signed in.
            </p>
            <div className="atlas-lessons">
                {firstSteps.map((step) => (
                    <Link key={step.slug} href={'/guide#' + step.slug}>
                        <div aria-hidden className="atlas-lesson-scene">
                            <div className={'art art' + step.art} />
                        </div>
                        <div>
                            <h3>
                                {step.title} <ArrowRight />
                            </h3>
                            <p>{step.description}</p>
                        </div>
                    </Link>
                ))}
            </div>
        </section>
    );
}

function Lobby({ user, query }: { user: Viewer; query: URLSearchParams }) {
    const [games, setGames] = useState<Listing[]>();
    const [error, fail] = useState('');
    const [selected, select] = useState<Admission>();
    const [invalidLink, setInvalidLink] = useState(false);
    const link = Number(query.get('join'));
    const key = query.get('key');
    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        request<Listing[]>('/games', undefined, signal)
            .then(setGames)
            .catch((e) => {
                if (!signal.aborted) fail(String(e));
            });
        if (link > 0) {
            request<Admission>('/games/' + link + '/admission', { link: key }, signal)
                .then((game) => {
                    if (joined(game)) router.visit('/atlas?game=' + game.id, { replace: true });
                    else select(game);
                })
                .catch(() => {
                    if (!signal.aborted) setInvalidLink(true);
                });
        }
        return () => controller.abort();
    }, [link, key]);
    return (
        <div className="atlas-lobby">
            {invalidLink && (
                <p role="alert">
                    This invitation is invalid or unavailable.{' '}
                    <Link href="/atlas" replace>
                        Dismiss
                    </Link>
                </p>
            )}
            {error ? (
                <div className="atlas-state">
                    <Compass />
                    <h1>Atlas unavailable</h1>
                    <p role="alert">{error}</p>
                    <Link className="outline" href="/atlas">
                        <RefreshCw />
                        Try again
                    </Link>
                </div>
            ) : !games ? (
                <div className="atlas-state" role="status">
                    <Compass />
                    Charting your worlds…
                </div>
            ) : (
                <>
                    <Featured games={games} create={user.permissions.create} select={select} />
                    {games.length ? (
                        <Directory games={games} user={user} select={select} />
                    ) : (
                        <FirstSteps user={user} />
                    )}
                </>
            )}
            {selected && (
                <Join
                    key={selected.id}
                    game={selected}
                    inviteKey={selected.id === link ? key : null}
                    close={() => {
                        if (selected.id === link) router.visit('/atlas', { replace: true });
                        else select(undefined);
                    }}
                />
            )}
        </div>
    );
}

export default function Atlas(user: Viewer) {
    const query = new URL(usePage().url, 'https://localhost').searchParams;
    const id = Number(query.get('game'));
    return (
        <Shell title="Atlas" user={user}>
            {query.has('presets') ? (
                <Catalogue create={user.permissions.create} />
            ) : query.has('reports') && user.permissions.moderate ? (
                <Reports />
            ) : query.has('story') ? (
                <Connection />
            ) : query.has('admin') && (user.permissions.administer || user.permissions.invite) ? (
                <AdminPage user={user} />
            ) : query.has('controls') ? (
                <Controls user={user} game={Number(query.get('controls'))} />
            ) : id ? (
                <Play key={id} game={id} user={user} />
            ) : query.has('build') && user.permissions.create ? (
                <Builder />
            ) : (
                <Lobby user={user} query={query} />
            )}
        </Shell>
    );
}

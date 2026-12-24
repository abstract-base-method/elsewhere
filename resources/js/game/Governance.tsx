import { useState, useEffect, type ReactNode, type FormEvent } from 'react';
import {
    BookOpen,
    BookPlus,
    Check,
    Eye,
    FilePlus2,
    LibraryBig,
    RefreshCw,
    Search,
    ShieldCheck,
    type LucideIcon,
} from 'lucide-react';
import { Modal } from '../ui';
import { request, type Permission } from '../connection';
import { Grid } from './Grid';
import { Builder } from './Builder';
import type { Region, Blueprint } from './world';

const capabilities = {
    administer: 'Manage player suspensions',
    create: 'Create worlds',
    moderate: 'Review reports',
    invite: 'Invite new players',
    publish: 'Publish presets',
    share_art: 'Publish server artwork',
    ai: 'Use AI',
} satisfies Record<Permission, string>;
const quotas = {
    worlds: 'Owned worlds',
    players: 'Capacity per new world',
    invitations: 'Active invitations',
    presets: 'Published presets',
    daily_requests: 'AI requests per day',
    storage_bytes: 'Artwork bytes',
};
export type Overrides = Partial<Record<Permission, boolean | null> & Record<keyof typeof quotas, number | null>>;
const grants = {
    narrate: 'Broadcast notices and narration',
    build: 'Edit terrain, export and upload art',
    moderate: 'Manage ordinary seats',
    intervene: 'Pause, reposition and aid',
    recover: 'Take and restore snapshots',
    spectate: 'Observe live maps',
};
export type Powers = Record<keyof typeof grants, boolean>;

export function PageTitle({
    icon: Icon,
    eyebrow,
    title,
    theme,
    children,
}: {
    icon: LucideIcon;
    eyebrow: string;
    title: string;
    theme?: number;
    children?: ReactNode;
}) {
    return (
        <div className={'st-mast' + (theme === undefined ? '' : ' st-world')}>
            {theme !== undefined && <div className={'art st-image art' + theme} aria-hidden />}
            <span className="st-seal" aria-hidden>
                <Icon />
            </span>
            <div className="st-grow">
                <span className="st-kicker">{eyebrow}</span>
                <h1>{title}</h1>
            </div>
            {children && <div className="st-line">{children}</div>}
        </div>
    );
}
export function SearchBox({
    value,
    change,
    label,
    placeholder,
}: {
    value: string;
    change: (next: string) => void;
    label: string;
    placeholder: string;
}) {
    return (
        <label className="st-query">
            <Search aria-hidden />
            <input
                type="search"
                aria-label={label}
                value={value}
                onChange={(event) => change(event.target.value)}
                placeholder={placeholder}
            />
        </label>
    );
}
const localTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' });
export function Stamp({ value }: { value: string }) {
    const date = new Date(value.replace(' ', 'T').replace(/([+-]\d\d)$/, '$1:00'));
    return Number.isNaN(date.valueOf()) ? (
        <span>{value}</span>
    ) : (
        <time dateTime={date.toISOString()} title={date.toLocaleString()}>
            {localTime.format(date)}
        </time>
    );
}

export type RulesChange = { kind: 'Rules'; player: number; overrides: Overrides; reason: string };
export function AccountRules({
    id,
    policy,
    send,
}: {
    id: number;
    policy: Overrides;
    send: (change: RulesChange) => Promise<boolean>;
}) {
    const [draft, set] = useState(policy);
    const [reason, note] = useState('');
    async function apply(event: FormEvent) {
        event.preventDefault();
        if (await send({ kind: 'Rules', player: id, overrides: draft, reason })) note('');
    }
    return (
        <form className="st-flow" onSubmit={apply}>
            <p>Inherited permissions follow this account’s server role.</p>
            <div className="st-fields">
                {(Object.keys(capabilities) as Permission[]).map((key) => (
                    <label key={key}>
                        {capabilities[key]}
                        <select
                            value={String(draft[key] ?? '')}
                            onChange={(e) =>
                                set({ ...draft, [key]: e.target.value === '' ? null : e.target.value === 'true' })
                            }
                        >
                            <option value="">Inherit</option>
                            <option value="true">Allow</option>
                            <option value="false">Deny</option>
                        </select>
                    </label>
                ))}
            </div>
            <div className="st-divide">
                <h3>Usage limits</h3>
                <p>Leave a limit blank for the server default. Zero prevents new allocations.</p>
            </div>
            <div className="st-fields">
                {(Object.keys(quotas) as (keyof typeof quotas)[]).map((key) => (
                    <label key={key}>
                        {quotas[key]}
                        <input
                            type="number"
                            min={0}
                            max={4294967295}
                            value={draft[key] ?? ''}
                            placeholder="Default"
                            onChange={(e) =>
                                set({ ...draft, [key]: e.target.value === '' ? null : Number(e.target.value) })
                            }
                        />
                    </label>
                ))}
            </div>
            {draft.invite !== true && (
                <p className="st-warn">Applying this policy will revoke invitations issued by this account.</p>
            )}
            <label>
                Reason for changing permissions
                <input required maxLength={200} value={reason} onChange={(e) => note(e.target.value)} />
            </label>
            <div className="st-line">
                <button className="primary" disabled={!reason.trim()}>
                    <ShieldCheck />
                    Apply policy and revoke sessions
                </button>
                <button
                    type="button"
                    className="st-button"
                    onClick={() => {
                        set(policy);
                        note('');
                    }}
                >
                    Reset edits
                </button>
            </div>
        </form>
    );
}
export function Delegate({
    member,
    apply,
}: {
    member: { status: string; powers: Powers | null };
    apply: (powers: Powers | null) => void;
}) {
    const initial = member.powers ?? {
        narrate: member.status === 'dm',
        build: member.status === 'dm',
        intervene: member.status === 'dm',
        recover: false,
        moderate: false,
        spectate: false,
    };
    const [draft, set] = useState(initial);
    return (
        <div className="st-flow st-divide">
            <h3>{member.powers ? 'Custom powers' : 'Delegate powers'}</h3>
            <p>A custom selection replaces the defaults. Change a DM’s seat to player to remove all powers.</p>
            <div className="st-fields">
                {(Object.keys(grants) as (keyof typeof grants)[]).map((key) => (
                    <label className="st-check" key={key}>
                        <input
                            type="checkbox"
                            checked={draft[key]}
                            onChange={(event) => set({ ...draft, [key]: event.target.checked })}
                        />
                        {grants[key]}
                    </label>
                ))}
            </div>
            <div className="st-line">
                <button
                    className="st-button"
                    disabled={!Object.values(draft).some(Boolean)}
                    onClick={() => apply(draft)}
                >
                    <Check />
                    Apply selection
                </button>
                {member.powers && (
                    <button className="st-button" onClick={() => apply(null)}>
                        Restore seat defaults
                    </button>
                )}
            </div>
        </div>
    );
}
type Observation = {
    regions: Region[];
    actors: { name: string; region: number; at: number; hp: number }[];
};
export function Spectator({ game, theme }: { game: number; theme: number }) {
    const [data, set] = useState<Observation>();
    const [region, select] = useState(0);
    const [reason, note] = useState('');
    const [error, fail] = useState('');
    const [busy, wait] = useState(false);
    const [at, mark] = useState<number>();
    async function observe(event: FormEvent) {
        event.preventDefault();
        fail('');
        wait(true);
        try {
            set(await request<Observation>('/games/' + game + '/spectate', { reason }));
            mark(undefined);
        } catch (e) {
            fail(String(e));
            set(undefined);
        } finally {
            wait(false);
        }
    }
    const people = data?.actors.filter((a) => a.region === region) ?? [];
    return (
        <div className="st-flow">
            <section className="st-card st-flow">
                <h2>
                    <Eye />
                    Spectate world
                </h2>
                <p>
                    Each refresh records your reason. You can see terrain, health and positions. Inventories and
                    journals stay private.
                </p>
                <form className="st-line st-observe" onSubmit={observe}>
                    <label className="st-grow">
                        <input
                            aria-label="Reason for observing"
                            required
                            placeholder="Reason for observing"
                            value={reason}
                            onChange={(e) => note(e.target.value)}
                            maxLength={200}
                        />
                    </label>
                    <button className="primary" disabled={!reason.trim() || busy}>
                        <RefreshCw />
                        {busy ? 'Checking…' : data ? 'Refresh map' : 'Observe map'}
                    </button>
                </form>
                {error && <p role="alert">{error}</p>}
            </section>
            {data && (
                <div className="st-map">
                    <Grid
                        theme={theme}
                        cells={data.regions[region].tiles}
                        others={people.map((a) => a.at)}
                        marked={at === undefined ? [] : [at]}
                        select={mark}
                    />
                    <div className="st-card st-flow">
                        <label>
                            Region
                            <select
                                value={region}
                                onChange={(e) => {
                                    select(Number(e.target.value));
                                    mark(undefined);
                                }}
                            >
                                {data.regions.map((r, i) => (
                                    <option value={i} key={i}>
                                        {r.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        {at !== undefined && (
                            <p role="status">
                                {data.regions[region].tiles[at]} · Tile {at}
                            </p>
                        )}
                        <h3>Travelers · {people.length}</h3>
                        <div className="st-list">
                            {people.map((a, i) => (
                                <button key={i} type="button" aria-pressed={at === a.at} onClick={() => mark(a.at)}>
                                    <span className="st-grow">
                                        {a.name}
                                        <small>Tile {a.at}</small>
                                    </span>
                                    <span className="st-badge">{a.hp} HP</span>
                                </button>
                            ))}
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

type Publication = { id: number; title: string; author: string; withdraw: boolean };
function PublicationDialog({
    change,
    close,
    success,
}: {
    change: { game: number } | { withdraw: number; title: string };
    close: () => void;
    success: () => void;
}) {
    const [reason, note] = useState('');
    const [error, fail] = useState('');
    const [busy, wait] = useState(false);
    const publish = 'game' in change;
    async function submit(event: FormEvent) {
        event.preventDefault();
        wait(true);
        try {
            await request('/presets', publish ? { game: change.game, reason } : { withdraw: change.withdraw, reason });
            success();
        } catch (e) {
            fail(String(e));
            wait(false);
        }
    }
    return (
        <Modal
            title={publish ? 'Publish preset' : 'Withdraw preset'}
            close={() => {
                if (!busy) close();
            }}
        >
            <form className="st-flow" onSubmit={submit}>
                <p>
                    {publish
                        ? 'All server creators will be able to copy the blueprint, including hidden story outcomes.'
                        : 'Remove “' + change.title + '” from the creator library? Existing copies stay in place.'}
                </p>
                <label>
                    Reason for the audit log
                    <input required value={reason} onChange={(e) => note(e.target.value)} maxLength={200} />
                </label>
                {error && <p role="alert">{error}</p>}
                <div className="st-line">
                    <button disabled={busy || !reason.trim()} className="primary">
                        {publish ? 'Publish' : 'Withdraw'}
                    </button>
                    <button className="st-button" type="button" disabled={busy} onClick={close}>
                        Cancel
                    </button>
                </div>
            </form>
        </Modal>
    );
}

export function Catalogue({ create }: { create: boolean }) {
    const [list, set] = useState<Publication[]>();
    const [draft, open] = useState<Blueprint>();
    const [message, note] = useState('');
    const [query, search] = useState('');
    const [busy, wait] = useState<number>();
    const [item, withdraw] = useState<Publication>();
    useEffect(() => {
        const abort = new AbortController();
        request<Publication[]>('/presets', undefined, abort.signal)
            .then(set)
            .catch((e) => {
                if (!abort.signal.aborted) note(String(e));
            });
        return () => abort.abort();
    }, []);
    async function clone(id: number) {
        wait(id);
        note('');
        try {
            open(await request<Blueprint>('/presets/' + id));
        } catch (e) {
            note(String(e));
        } finally {
            wait(undefined);
        }
    }
    if (draft) return <Builder initial={draft} />;
    const visible = list?.filter((item) =>
        (item.title + ' ' + item.author).toLowerCase().includes(query.trim().toLowerCase()),
    );
    return (
        <section className="steward">
            <PageTitle title="Published worlds" eyebrow="Creator library" icon={LibraryBig}>
                <SearchBox
                    label="Search published worlds"
                    placeholder="World or author"
                    value={query}
                    change={search}
                />
            </PageTitle>
            <p>
                Copy a map, story and rules into the builder. Sessions and custom artwork stay with the original world.
            </p>
            {message && <p role="alert">{message}</p>}
            {!message && !visible?.length && (
                <div className="st-blank">
                    <BookOpen />
                    <h2>
                        {list ? (list.length ? 'No matching presets' : 'No published worlds yet') : 'Opening library…'}
                    </h2>
                    {!list?.length && <p>World owners with publishing access can add a preset from World controls.</p>}
                </div>
            )}
            <div className="st-shelves">
                {visible?.map((p) => (
                    <article key={p.id} className="st-card st-flow">
                        <span className="st-kicker">
                            <BookOpen />
                            Preset · {p.id}
                        </span>
                        <div>
                            <h2>{p.title}</h2>
                            <p>By {p.author}</p>
                        </div>
                        <div className="st-line">
                            {create && (
                                <button
                                    className="st-button"
                                    disabled={busy !== undefined}
                                    onClick={() => void clone(p.id)}
                                >
                                    <FilePlus2 />
                                    {busy === p.id ? 'Opening…' : 'Clone in builder'}
                                </button>
                            )}
                            {p.withdraw && (
                                <button className="st-button st-danger" onClick={() => withdraw(p)}>
                                    Withdraw
                                </button>
                            )}
                        </div>
                    </article>
                ))}
            </div>
            {item && (
                <PublicationDialog
                    change={{ withdraw: item.id, title: item.title }}
                    close={() => withdraw(undefined)}
                    success={() => {
                        set(list?.filter((p) => p.id !== item.id));
                        withdraw(undefined);
                    }}
                />
            )}
        </section>
    );
}
export function Publish({ game }: { game: number }) {
    const [open, toggle] = useState(false);
    const [success, done] = useState(false);
    return (
        <div className="st-line st-divide">
            <button className="st-button" onClick={() => toggle(true)}>
                <BookPlus />
                Publish preset
            </button>
            {success && (
                <span className="st-good" role="status">
                    Published in the creator library.
                </span>
            )}
            {open && (
                <PublicationDialog
                    change={{ game }}
                    close={() => toggle(false)}
                    success={() => {
                        done(true);
                        toggle(false);
                    }}
                />
            )}
        </div>
    );
}

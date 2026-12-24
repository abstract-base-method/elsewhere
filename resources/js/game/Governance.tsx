import { useState, useEffect } from 'react';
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
export type Send = (change: Record<string, unknown>) => Promise<void>;

export function AccountRules({ id, policy, send }: { id: number; policy: Overrides; send: Send }) {
    const [draft, set] = useState(policy);
    const [reason, note] = useState('');
    return (
        <details className="policies">
            <summary>Permissions and limits</summary>
            <div className="stack">
                <p>
                    Inherited permissions follow this account’s role. Changing the role resets overrides and quotas.
                    Leave a limit empty for the server default. Zero prevents new allocations.
                </p>
                <div className="fields">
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
                <label>
                    Reason for changing permissions
                    <input maxLength={200} value={reason} onChange={(e) => note(e.target.value)} />
                </label>
                <button
                    type="button"
                    className="outline"
                    disabled={!reason.trim()}
                    onClick={() => void send({ kind: 'Rules', player: id, overrides: draft, reason })}
                >
                    Apply policy and revoke sessions
                </button>
            </div>
        </details>
    );
}

export function Delegate({
    member,
    send,
}: {
    member: { player: number; status: string; powers: Powers | null };
    send: Send;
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
        <details>
            <summary>{member.powers ? 'Custom powers' : 'Delegate powers'}</summary>
            <div className="stack">
                <p>
                    A custom selection replaces the seat defaults. To remove all DM powers, change the seat to player.
                </p>
                {(Object.keys(grants) as (keyof typeof grants)[]).map((key) => (
                    <label className="bar" key={key}>
                        <input
                            type="checkbox"
                            checked={draft[key]}
                            onChange={(event) => set({ ...draft, [key]: event.target.checked })}
                        />
                        {grants[key]}
                    </label>
                ))}
                <div className="bar">
                    <button
                        disabled={!Object.values(draft).some(Boolean)}
                        onClick={() => void send({ kind: 'Delegate', player: member.player, powers: draft })}
                    >
                        Apply selection
                    </button>
                    <button onClick={() => void send({ kind: 'Delegate', player: member.player, powers: null })}>
                        Restore seat defaults
                    </button>
                </div>
            </div>
        </details>
    );
}

type Observation = {
    regions: Region[];
    actors: { name: string; region: number; at: number; hp: number }[];
};
export function Spectator({ game, theme }: { game: number; theme: number }) {
    const [data, set] = useState<Observation>(),
        [region, select] = useState(0),
        [reason, note] = useState(''),
        [error, fail] = useState('');
    async function observe() {
        try {
            set(await request<Observation>('/games/' + game + '/spectate', { reason }));
            fail('');
        } catch (e) {
            fail(String(e));
            set(undefined);
        }
    }
    const people = data?.actors.filter((a) => a.region === region) ?? [];
    return (
        <details className="panel">
            <summary>Spectate world</summary>
            <div className="stack">
                <p>Each refresh is recorded in the audit history. Private journals and inventory remain hidden.</p>
                <label>
                    Reason for observing
                    <input value={reason} onChange={(e) => note(e.target.value)} maxLength={200} />
                </label>
                <button className="outline" disabled={!reason.trim()} onClick={() => void observe()}>
                    {data ? 'Refresh map' : 'Observe map'}
                </button>
                {error && <p role="alert">{error}</p>}
                {data && (
                    <div className="columns">
                        <Grid
                            theme={theme}
                            cells={data.regions[region].tiles}
                            others={people.map((a) => a.at)}
                            select={() => {}}
                        />
                        <div className="stack">
                            <label>
                                Region
                                <select value={region} onChange={(e) => select(Number(e.target.value))}>
                                    {data.regions.map((r, i) => (
                                        <option value={i} key={i}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {people.length === 0 && <p>No travelers in this region.</p>}
                            {people.map((a, i) => (
                                <p key={i}>
                                    {a.name} · {a.hp} HP · Tile {a.at}
                                </p>
                            ))}
                        </div>
                    </div>
                )}
            </div>
        </details>
    );
}

type Publication = { id: number; title: string; author: string; withdraw: boolean };
export function Catalogue({ create }: { create: boolean }) {
    const [list, set] = useState<Publication[]>([]),
        [draft, open] = useState<Blueprint>(),
        [message, note] = useState('');
    useEffect(() => {
        request<Publication[]>('/presets')
            .then(set)
            .catch((error) => note(String(error)));
    }, []);
    async function withdraw(id: number) {
        const reason = prompt('Reason for withdrawing this preset');
        if (!reason?.trim()) return;
        try {
            await request('/presets', { withdraw: id, reason });
            set(list.filter((item) => item.id !== id));
        } catch (error) {
            note(String(error));
        }
    }
    if (draft) return <Builder initial={draft} />;
    return (
        <section className="stack">
            <div className="eyebrow">Creator library</div>
            <h1>Published worlds</h1>
            <p>
                Each preset contains a copy of the authored map, story and rules. Sessions and game artwork stay with
                the source world.
            </p>
            {message && <p role="alert">{message}</p>}
            {!list.length && <p>No published worlds available.</p>}
            <div className="listing">
                {list.map((item) => (
                    <article key={item.id} className="panel stack">
                        <h2>{item.title}</h2>
                        <p>{item.author}</p>
                        {create && (
                            <button
                                className="outline"
                                onClick={() =>
                                    void request<Blueprint>('/presets/' + item.id)
                                        .then(open)
                                        .catch((e) => note(String(e)))
                                }
                            >
                                Clone in builder
                            </button>
                        )}
                        {item.withdraw && <button onClick={() => void withdraw(item.id)}>Withdraw</button>}
                    </article>
                ))}
            </div>
        </section>
    );
}
export function Publish({ game }: { game: number }) {
    const [message, note] = useState('');
    async function publish() {
        const reason = prompt(
            'Share the blueprint, including hidden story outcomes, with all server creators? Enter a reason to publish.',
        );
        if (!reason?.trim()) return;
        try {
            await request('/presets', { game, reason });
            note('Published in the creator library.');
        } catch (error) {
            note(String(error));
        }
    }
    return (
        <>
            <button onClick={() => void publish()}>Publish preset</button>
            <span role="status">{message}</span>
        </>
    );
}

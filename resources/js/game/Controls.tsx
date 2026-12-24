import { AccountRules, Delegate, Spectator, Publish, type Powers, type Overrides } from './Governance';
import { Prompt, type Duty } from './Story';
import { ArtLibrary } from './Art';
import { useState, useEffect, type FormEvent } from 'react';
import { request, type Viewer } from '../connection';
import { Grid } from './Grid';
import { Builder, download } from './Builder';
import { type Blueprint, type Tile, tiles } from './world';
import type { Resident } from './living';
type Access = {
    id: number;
    email: string;
    name: string;
    role: string;
    suspended: boolean;
    overrides: Overrides | null;
};
type Admin = {
    users: Access[];
    usage: {
        player: number;
        world: number | null;
        purpose: string;
        provider: string;
        requests: number;
        tokens: number;
    }[];
    invites: { id: number; email: string }[];
    history: { id: number; stamp: string; actor: number | null; action: string; subject: string }[];
};
type Management = {
    heroes: Record<number, { actor: number; name: string }[]>;
    residents: Pick<Resident, 'name' | 'region' | 'faction'>[] | null;
    assignments: Record<number, number>;
    removed: number[] | null;
    title: string;
    owner: boolean;
    ownerId: number;
    question: string | null;
    paused: boolean;
    powers: Powers;
    play: boolean;
    allowlist: boolean;
    theme: number;
    regions: Blueprint['regions'] | null;
    blueprint: Blueprint | null;
    link: string | null;
    visibility: string;
    members: { player: number; name: string; answer: string; powers: Powers | null; status: string }[];
    saves: { id: number; stamp: string }[];
};
function useControl<T>(url: string) {
    const [reason, explain] = useState('');
    const [data, set] = useState<T>(),
        [status, note] = useState(''),
        [code, reveal] = useState('');
    async function refresh() {
        try {
            set(await request<T>(url));
        } catch (e) {
            note(String(e));
        }
    }
    useEffect(() => {
        void refresh();
    }, [url]);
    async function send(change: Record<string, unknown>) {
        if (url !== '/admin' && !reason.trim()) {
            note('Enter a reason for the audit trail.');
            return;
        }
        note('Saving…');
        reveal('');
        try {
            const result = await request<{ code?: string }>(url, { change, reason: reason || null });
            reveal(result.code ?? '');
            note('Saved');
            await refresh();
        } catch (e) {
            note(String(e));
        }
    }
    return { data, send, status, code, reason, explain };
}
function fields(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
}
const roles = ['player', 'creator', 'moderator', 'admin'];
export function AdminPage({ user }: { user: Viewer }) {
    const { data, send, status, code } = useControl<Admin>('/admin');
    const admin = user.role === 'admin';
    if (!data) return <p>{status || 'Checking access…'}</p>;
    return (
        <div className="stack">
            <div className="eyebrow">Server administration</div>
            <h1>Access &amp; history</h1>
            {user.permissions.invite && (
                <form className="panel stack" onSubmit={(e) => void send({ kind: 'Invite', ...fields(e) })}>
                    <h2>Invite a player</h2>
                    <div className="fields">
                        <label>
                            Email
                            <input name="email" type="email" required />
                        </label>
                        <label>
                            Server role
                            <select name="role">
                                {(admin ? roles : ['player']).map((role) => (
                                    <option key={role}>{role}</option>
                                ))}
                            </select>
                        </label>
                    </div>
                    <button className="primary">Issue invitation</button>
                    {code && (
                        <div>
                            <p>Send this code privately. It expires in 48 hours and is only displayed once.</p>
                            <code>{code}</code>
                        </div>
                    )}
                    {data.invites.map((inv) => (
                        <div key={inv.id} className="row">
                            {inv.email}
                            <button type="button" onClick={() => void send({ kind: 'Revoke', id: inv.id })}>
                                Revoke
                            </button>
                        </div>
                    ))}
                </form>
            )}
            <p role="status">{status}</p>
            {user.permissions.administer && <h2>Accounts</h2>}
            {data.users.map((u) => (
                <form
                    key={JSON.stringify(u)}
                    className="panel bar"
                    onSubmit={(e) => {
                        const f = fields(e);
                        void send({
                            kind: 'Access',
                            player: u.id,
                            role: f.role,
                            suspended: f.suspended === 'on',
                            reason: f.reason,
                        });
                    }}
                >
                    <strong>
                        #{u.id} · {u.name} {u.email}
                    </strong>
                    {u.id === user.viewer ? (
                        <span>You</span>
                    ) : (
                        <>
                            <label>
                                Role
                                <select name="role" defaultValue={u.role}>
                                    {(admin ? roles : ['player']).map((r) => (
                                        <option key={r}>{r}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Suspend
                                <input type="checkbox" name="suspended" defaultChecked={u.suspended} />
                            </label>
                            <label>
                                Reason
                                <input name="reason" maxLength={200} required />
                            </label>
                            <button>Save and revoke sessions</button>
                            {admin && u.overrides && u.role !== 'admin' && (
                                <AccountRules id={u.id} policy={u.overrides} send={send} />
                            )}
                        </>
                    )}
                </form>
            ))}
            {admin && (
                <>
                    <h2>AI activity · Last 30 days</h2>
                    <div className="panel stack">
                        {data.usage.length === 0 && <p>No requests recorded.</p>}
                        {data.usage.map((row, i) => (
                            <div key={i}>
                                <strong>
                                    Account #{row.player} · {row.world ? 'World #' + row.world : 'Personal'} ·{' '}
                                    {row.purpose}
                                </strong>
                                <p>
                                    {row.provider} · {row.requests} attempts · {row.tokens.toLocaleString()} tokens
                                </p>
                            </div>
                        ))}
                    </div>
                    <h2>Audit trail</h2>
                    <div className="panel stack">
                        {data.history.map((h) => (
                            <div key={h.id}>
                                <strong>
                                    #{h.actor ?? 'Console'} · {h.action} · {h.subject}
                                </strong>
                                <p>{h.stamp}</p>
                            </div>
                        ))}
                    </div>
                </>
            )}
        </div>
    );
}
export function Controls({ game, user }: { game: number; user: Viewer }) {
    const { data: g, status, send, reason, explain } = useControl<Management>('/games/' + game + '/controls');
    const [area, choose] = useState(0),
        [at, select] = useState(0),
        [tile, paint] = useState<Tile>('Floor'),
        [clone, edit] = useState(false);
    if (!g) return <p>{status || 'Checking permissions…'}</p>;
    if (clone && g.blueprint) return <Builder initial={g.blueprint} />;
    const { powers, blueprint } = g;
    const maps = g.regions ?? blueprint?.regions;
    return (
        <div className="stack">
            <div className="eyebrow">World controls</div>
            <h1>{g.title}</h1>
            <label>
                Reason for world changes
                <input
                    maxLength={200}
                    value={reason}
                    onChange={(e) => explain(e.target.value)}
                    placeholder="Recorded with each action"
                />
            </label>
            <div className="bar">
                {g.play && (
                    <a className="selected" href={'/atlas?game=' + game}>
                        Play
                    </a>
                )}
                {powers.intervene && (
                    <button onClick={() => void send({ kind: 'Pause' })}>{g.paused ? 'Resume' : 'Pause'}</button>
                )}
                {(powers.intervene || powers.recover) && (
                    <button onClick={() => void send({ kind: 'Save' })}>Take snapshot</button>
                )}
                {blueprint && <button onClick={() => download(blueprint)}>Export blueprint</button>}
                {blueprint && user.permissions.create && <button onClick={() => edit(true)}>Clone in builder</button>}
                {g.owner && user.permissions.publish && <Publish game={game} />}
                {g.owner && (
                    <button onClick={() => void send({ kind: 'Allowlist', enabled: !g.allowlist })}>
                        {g.allowlist ? 'Disable invitation requirement' : 'Require invitations'}
                    </button>
                )}
            </div>
            {g.owner && g.link && g.visibility === 'Unlisted' && (
                <label>
                    Unlisted link
                    <input readOnly value={location.origin + '/atlas?join=' + game + '&key=' + g.link} />
                </label>
            )}
            <p role="status">{status}</p>
            <div className="fields">
                {powers.intervene && g.regions && !!g.residents?.length && (
                    <Directions
                        game={game}
                        residents={g.residents}
                        regions={g.regions}
                        ai={user.permissions.ai}
                        removed={g.removed ?? []}
                        send={send}
                    />
                )}
                {powers.narrate && (
                    <form className="panel stack" onSubmit={(e) => void send({ kind: 'Tell', ...fields(e) })}>
                        <h2>World notice</h2>
                        <input name="text" maxLength={500} placeholder="Write to every journal" required />
                        <button className="outline">Broadcast</button>
                    </form>
                )}
                {powers.moderate && (
                    <form className="panel stack" onSubmit={(e) => void send({ kind: 'Invite', ...fields(e) })}>
                        <h2>Game invitation</h2>
                        <input name="email" type="email" placeholder="Existing account email" required />
                        <button className="outline">Invite</button>
                    </form>
                )}
            </div>
            {powers.build && <ArtLibrary id={game} admin={user.permissions.share_art} />}
            {powers.narrate && user.permissions.ai && <Prompt purpose="World" game={game} />}
            {powers.narrate && user.permissions.ai && (
                <Prompt purpose="Event" game={game} draft="Describe the latest world notice and current conditions." />
            )}
            {powers.spectate && <Spectator game={game} theme={g.theme} />}
            {maps && (
                <>
                    <h2>Live interventions</h2>
                    <p>Select a destination on the {g.regions ? 'live map' : 'original blueprint'}.</p>
                    <div className="columns">
                        <Grid cells={maps[area].tiles} theme={g.theme} marked={[at]} select={select} />
                        <aside className="panel stack">
                            <label>
                                Region
                                <select value={area} onChange={(e) => choose(Number(e.target.value))}>
                                    {maps.map((r, i) => (
                                        <option key={i} value={i}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {powers.build && (
                                <>
                                    <label>
                                        Place at {at}
                                        <select value={tile} onChange={(e) => paint(e.target.value as Tile)}>
                                            {tiles.map((t) => (
                                                <option key={t}>{t}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <button
                                        className="outline"
                                        onClick={() => void send({ kind: 'Spawn', region: area, at, tile })}
                                    >
                                        Place tile
                                    </button>
                                </>
                            )}
                        </aside>
                    </div>
                </>
            )}
            {powers.recover && (
                <>
                    <h2>Snapshots</h2>
                    {!g.saves.length && <p>No snapshots saved.</p>}
                    {g.saves.map((s) => (
                        <div key={s.id} className="row wrap">
                            <span>{s.stamp}</span>
                            <button
                                className="outline"
                                onClick={() => {
                                    if (confirm('Replace the live world with this snapshot?'))
                                        void send({ kind: 'Restore', save: s.id });
                                }}
                            >
                                Restore
                            </button>
                        </div>
                    ))}
                </>
            )}
            {g.members.length > 0 && <h2>Membership</h2>}
            {g.members.map((m) => (
                <div key={JSON.stringify(m)} className="panel stack">
                    <strong>
                        {m.name} · {m.status}
                    </strong>
                    {m.answer &&
                        m.answer.split(/\r?\n/).map((line, i) => (
                            <p key={i}>
                                <strong>{g.question?.split(/\r?\n/)[i]}</strong> {line}
                            </p>
                        ))}
                    {g.owner &&
                    g.blueprint?.roster?.presets.length &&
                    ['player', 'dm', 'invited'].includes(m.status) ? (
                        <label>
                            Assign before first entry
                            <select
                                value={g.assignments[m.player] ?? ''}
                                onChange={(e) =>
                                    void send({
                                        kind: 'Assign',
                                        player: m.player,
                                        preset: e.target.value === '' ? null : Number(e.target.value),
                                    })
                                }
                            >
                                <option value="">No assignment</option>
                                {g.blueprint.roster.presets.map((hero, i) => (
                                    <option key={i} value={i}>
                                        {hero.name} · {hero.class}
                                    </option>
                                ))}
                            </select>
                        </label>
                    ) : null}
                    <div className="bar">
                        {powers.moderate &&
                            user.viewer !== m.player &&
                            g.ownerId !== m.player &&
                            (g.owner ? ['player', 'dm', 'blocked'] : ['player', 'blocked']).map((next) => (
                                <button
                                    key={next}
                                    onClick={() => void send({ kind: 'Seat', player: m.player, status: next })}
                                >
                                    {next === 'player' ? 'Admit player' : next === 'dm' ? 'Assign DM' : 'Block'}
                                </button>
                            ))}
                        {powers.intervene &&
                            g.heroes[m.player]?.map(({ actor, name }) => (
                                <div className="bar" key={actor}>
                                    {name}
                                    <button onClick={() => void send({ kind: 'Aid', player: m.player, actor })}>
                                        Restore health
                                    </button>
                                    <button
                                        onClick={() =>
                                            void send({ kind: 'Relocate', player: m.player, actor, region: area, at })
                                        }
                                    >
                                        Move to {at}
                                    </button>
                                </div>
                            ))}
                    </div>
                    {g.owner &&
                        user.viewer !== m.player &&
                        g.ownerId !== m.player &&
                        ['player', 'dm'].includes(m.status) && <Delegate member={m} send={send} />}
                </div>
            ))}
        </div>
    );
}

function Directions({
    game,
    residents,
    removed,
    regions,
    ai,
    send,
}: {
    game: number;
    residents: Pick<Resident, 'name' | 'region' | 'faction'>[];
    ai: boolean;
    regions: Blueprint['regions'];
    removed: number[];
    send: (change: Record<string, unknown>) => Promise<void>;
}) {
    const [resident, select] = useState(0),
        [duty, setDuty] = useState<Duty>('Resume'),
        [line, setLine] = useState(''),
        [faction, setFaction] = useState(false);
    return (
        <div className="panel stack">
            <h2>Direct a resident</h2>
            <form
                className="stack"
                onSubmit={(e) => {
                    e.preventDefault();
                    void send({ kind: 'Direct', resident, duty, line, faction });
                }}
            >
                <select
                    aria-label="Resident"
                    value={resident}
                    onChange={(e) => {
                        select(+e.target.value);
                        setLine('');
                        setDuty('Resume');
                        setFaction(false);
                    }}
                >
                    {residents.map((r, i) => (
                        <option key={i} value={i}>
                            {r.name} · {regions[r.region].name}
                        </option>
                    ))}
                </select>
                <label>
                    <input type="checkbox" checked={faction} onChange={(e) => setFaction(e.target.checked)} />
                    Also direct all of {residents[resident].faction}
                </label>
                <select aria-label="Duty" value={duty} onChange={(e) => setDuty(e.target.value as Duty)}>
                    <option>Resume</option>
                    <option>Home</option>
                    <option>Work</option>
                </select>
                <input
                    value={line}
                    onChange={(e) => setLine(e.target.value)}
                    maxLength={240}
                    placeholder="Optional greeting override"
                />
                <button className="outline" disabled={removed.includes(resident)}>
                    Send direction
                </button>
                <button
                    type="button"
                    onClick={() => {
                        const removing = !removed.includes(resident);
                        if (
                            removing &&
                            !confirm('Remove this resident? Their loss permanently changes unfinished quests.')
                        )
                            return;
                        void send({ kind: 'Presence', resident, removed: removing });
                    }}
                >
                    {removed.includes(resident) ? 'Restore resident' : 'Remove from play'}
                </button>
            </form>
            {ai && (
                <Prompt
                    key={resident}
                    purpose="Enrich"
                    game={game}
                    subject={resident}
                    suggest={(next, text) => {
                        setDuty(next);
                        setLine(text);
                    }}
                />
            )}
        </div>
    );
}

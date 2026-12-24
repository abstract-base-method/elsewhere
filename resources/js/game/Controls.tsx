import { Prompt } from './Story';
import { ArtLibrary } from './Art';
import { useState, useEffect, type FormEvent } from 'react';
import { request, type Viewer } from '../connection';
import { Grid } from './Grid';
import { Builder, download } from './Builder';
import { type Blueprint, type Tile, tiles } from './world';
type Access = { id: number; email: string; name: string; role: string; suspended: boolean };
type Admin = {
    users: Access[];
    invites: { id: number; email: string }[];
    history: { id: number; stamp: string; actor: number | null; action: string; subject: string }[];
};
type Management = {
    title: string;
    owner: boolean;
    paused: boolean;
    blueprint: Blueprint;
    link: string | null;
    visibility: string;
    members: { player: number; name: string; answer: string; status: string }[];
    saves: { id: number; stamp: string }[];
};
function useControl<T>(url: string) {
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
        note('Saving…');
        reveal('');
        try {
            const result = await request<{ code?: string }>(url, { change });
            reveal(result.code ?? '');
            note('Saved');
            await refresh();
        } catch (e) {
            note(String(e));
        }
    }
    return { data, send, status, code };
}
function fields(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    return Object.fromEntries(new FormData(e.currentTarget));
}
const roles = ['player', 'creator', 'moderator', 'admin'];
export function AdminPage({ user }: { user: Viewer }) {
    const { data, send, status, code } = useControl<Admin>('/admin');
    if (!data) return <p>{status || 'Checking access…'}</p>;
    return (
        <div className="stack">
            <div className="eyebrow">Server administration</div>
            <h1>Access &amp; history</h1>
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
                            {roles.map((role) => (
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
            <p role="status">{status}</p>
            <h2>Accounts</h2>
            {data.users.map((u) => (
                <form
                    key={u.id}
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
                        {u.name} · {u.email}
                    </strong>
                    {u.id === user.viewer ? (
                        <span>You</span>
                    ) : (
                        <>
                            <label>
                                Role
                                <select name="role" defaultValue={u.role}>
                                    {roles.map((r) => (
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
                        </>
                    )}
                </form>
            ))}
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
        </div>
    );
}
export function Controls({ game, admin }: { game: number; admin: boolean }) {
    const { data: g, status, send } = useControl<Management>('/games/' + game + '/controls');
    const [area, choose] = useState(0),
        [at, select] = useState(0),
        [tile, paint] = useState<Tile>('Floor'),
        [clone, edit] = useState(false);
    if (!g) return <p>{status || 'Checking permissions…'}</p>;
    if (clone) return <Builder initial={g.blueprint} />;
    return (
        <div className="stack">
            <div className="eyebrow">World controls</div>
            <h1>{g.title}</h1>
            <div className="bar">
                <a className="selected" href={'/atlas?game=' + game}>
                    Play
                </a>
                <button onClick={() => void send({ kind: 'Pause' })}>{g.paused ? 'Resume' : 'Pause'}</button>
                <button onClick={() => void send({ kind: 'Save' })}>Take snapshot</button>
                <button onClick={() => download(g.blueprint)}>Export blueprint</button>
                <button onClick={() => edit(true)}>Clone in builder</button>
            </div>
            {g.owner && g.link && g.visibility === 'Unlisted' && (
                <label>
                    Unlisted link
                    <input readOnly value={location.origin + '/atlas?join=' + game + '&key=' + g.link} />
                </label>
            )}
            <p role="status">{status}</p>
            <div className="fields">
                <form className="panel stack" onSubmit={(e) => void send({ kind: 'Tell', ...fields(e) })}>
                    <h2>World notice</h2>
                    <input name="text" maxLength={500} placeholder="Write to every journal" required />
                    <button className="outline">Broadcast</button>
                </form>
                {g.owner && (
                    <form className="panel stack" onSubmit={(e) => void send({ kind: 'Invite', ...fields(e) })}>
                        <h2>Game invitation</h2>
                        <input name="email" type="email" placeholder="Existing account email" required />
                        <button className="outline">Invite</button>
                    </form>
                )}
            </div>
            <ArtLibrary id={game} admin={admin} />
            <Prompt purpose="World" game={game} />
            <h2>Live interventions</h2>
            <p>Select a destination on the original blueprint, then place a tile or move a character.</p>
            <div className="columns">
                <Grid cells={g.blueprint.regions[area].tiles} theme={g.blueprint.theme} marked={[at]} select={select} />
                <aside className="panel stack">
                    <label>
                        Region
                        <select value={area} onChange={(e) => choose(Number(e.target.value))}>
                            {g.blueprint.regions.map((r, i) => (
                                <option key={i} value={i}>
                                    {r.name}
                                </option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Place at {at}
                        <select value={tile} onChange={(e) => paint(e.target.value as Tile)}>
                            {tiles.map((t) => (
                                <option key={t}>{t}</option>
                            ))}
                        </select>
                    </label>
                    <button className="outline" onClick={() => void send({ kind: 'Spawn', region: area, at, tile })}>
                        Place tile
                    </button>
                    <h3>Snapshots</h3>
                    {g.saves.map((s) => (
                        <div key={s.id} className="row wrap">
                            <span>{s.stamp}</span>
                            {g.owner && (
                                <button
                                    className="outline"
                                    onClick={() => {
                                        if (confirm('Replace the live world with this snapshot?'))
                                            void send({ kind: 'Restore', save: s.id });
                                    }}
                                >
                                    Restore
                                </button>
                            )}
                        </div>
                    ))}
                </aside>
            </div>
            <h2>Membership</h2>
            {g.members.map((m) => (
                <div key={m.player} className="panel stack">
                    <strong>
                        {m.name} · {m.status}
                    </strong>
                    {m.answer && <p>{m.answer}</p>}
                    <div className="bar">
                        {g.owner &&
                            ['player', 'dm', 'blocked'].map((next) => (
                                <button
                                    key={next}
                                    onClick={() => void send({ kind: 'Seat', player: m.player, status: next })}
                                >
                                    {next === 'player' ? 'Admit player' : next === 'dm' ? 'Assign DM' : 'Block'}
                                </button>
                            ))}
                        <button onClick={() => void send({ kind: 'Aid', player: m.player })}>Restore health</button>
                        <button onClick={() => void send({ kind: 'Relocate', player: m.player, region: area, at })}>
                            Move to {at}
                        </button>
                    </div>
                </div>
            ))}
        </div>
    );
}

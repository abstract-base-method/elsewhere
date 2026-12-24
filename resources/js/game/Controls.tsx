import '../../css/steward.css';
import { Link } from '@inertiajs/react';
import {
    Activity,
    Archive,
    ArrowRight,
    BookOpen,
    Brush,
    Check,
    ChevronRight,
    Clipboard,
    Compass,
    Download,
    Eye,
    FileClock,
    FilePlus2,
    HeartPulse,
    History,
    KeyRound,
    MailPlus,
    MapPinned,
    Megaphone,
    MessagesSquare,
    Pause,
    Play,
    RefreshCw,
    ShieldCheck,
    ShieldOff,
    UserPlus,
    Users,
    type LucideIcon,
} from 'lucide-react';
import { useState, useEffect, type FormEvent } from 'react';
import { Modal } from '../ui';
import {
    AccountRules,
    Delegate,
    Spectator,
    Publish,
    SearchBox,
    PageTitle,
    Stamp,
    type Powers,
    type Overrides,
    type RulesChange,
} from './Governance';
import { Prompt, type Duty } from './Story';
import { ArtLibrary } from './Art';
import { request, type Viewer } from '../connection';
import { Grid } from './Grid';
import { Builder, download } from './Builder';
import { type Blueprint, type Tile, tiles, themes, width } from './world';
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

type AdminChange =
    | RulesChange
    | { kind: 'Invite'; email: string; role: string }
    | { kind: 'Revoke'; id: number }
    | { kind: 'Access'; player: number; role: string; suspended: boolean; reason: string };
type WorldChange =
    | { kind: 'Pause' | 'Save' }
    | { kind: 'Restore'; save: number }
    | { kind: 'Invite'; email: string }
    | { kind: 'Seat'; player: number; status: string }
    | { kind: 'Delegate'; player: number; powers: Powers | null }
    | { kind: 'Assign'; player: number; preset: number | null }
    | { kind: 'Allowlist'; enabled: boolean }
    | { kind: 'Tell'; text: string }
    | { kind: 'Aid'; player: number; actor: number }
    | { kind: 'Relocate'; player: number; actor: number; region: number; at: number }
    | { kind: 'Spawn'; region: number; at: number; tile: Tile }
    | { kind: 'Direct'; resident: number; duty: Duty; line: string; faction: boolean }
    | { kind: 'Presence'; resident: number; removed: boolean };
type Review = { title: string; change: WorldChange; detail?: string; done?: () => void };
type Propose = (action: Review) => void;
type Seat = Management['members'][number];

function useControl<T, C extends AdminChange | WorldChange>(url: string) {
    const [data, set] = useState<T>();
    const [busy, wait] = useState(false);
    const [error, fail] = useState('');
    const [status, note] = useState('');
    const [code, reveal] = useState('');
    function clear() {
        fail('');
        note('');
        reveal('');
    }
    async function refresh(signal?: AbortSignal) {
        wait(true);
        fail('');
        try {
            const next = await request<T>(url, undefined, signal);
            if (!signal?.aborted) set(next);
        } catch (e) {
            if (!signal?.aborted) fail(String(e));
        } finally {
            if (!signal?.aborted) wait(false);
        }
    }
    useEffect(() => {
        const abort = new AbortController();
        void refresh(abort.signal);
        return () => abort.abort();
    }, [url]);
    async function save(change: C, message: string, reason?: string) {
        if (busy) return false;
        clear();
        wait(true);
        try {
            const result = await request<true | { code?: string }>(url, { change, reason: reason ?? null });
            if (result !== true) reveal(result.code ?? '');
            note(message);
            await refresh();
            return true;
        } catch (e) {
            fail(String(e));
            wait(false);
            return false;
        }
    }
    return { data, busy, error, status, code, save, clear, refresh };
}

type Section = { name: string; icon: LucideIcon; count?: number };
function Sections({
    label,
    items,
    active,
    change,
}: {
    label: string;
    items: Section[];
    active: string;
    change: (next: string) => void;
}) {
    return (
        <div role="group" aria-label={label} className="st-tabs">
            {items.map(({ name, icon: Icon, count }) => (
                <button key={name} type="button" aria-pressed={name === active} onClick={() => change(name)}>
                    <Icon />
                    {name}
                    {count !== undefined && <span>{count}</span>}
                </button>
            ))}
        </div>
    );
}

function Feedback({ error, status, refresh }: { error: string; status: string; refresh: () => Promise<void> }) {
    if (error)
        return (
            <div className="st-line st-feedback" role="alert">
                {error}
                <button type="button" className="st-button" onClick={() => void refresh()}>
                    <RefreshCw />
                    Reload data
                </button>
            </div>
        );
    if (status)
        return (
            <p role="status" className="st-good st-feedback">
                <Check />
                {status}
            </p>
        );
    return null;
}

function CopyField({ value, label }: { value: string; label: string }) {
    const [result, note] = useState('');
    async function copy() {
        try {
            await navigator.clipboard.writeText(value);
            note('Copied');
        } catch {
            note('Select the text to copy it manually.');
        }
    }
    return (
        <div className="st-line">
            <input
                className="st-grow"
                aria-label={label}
                readOnly
                value={value}
                onFocus={(event) => event.currentTarget.select()}
            />
            <button className="st-button" type="button" onClick={() => void copy()}>
                <Clipboard />
                Copy
            </button>
            {result && <span role="status">{result}</span>}
        </div>
    );
}

const roles = ['player', 'creator', 'moderator', 'admin'];
type SaveAdmin = (change: AdminChange, message: string) => Promise<boolean>;
export function AdminPage({ user }: { user: Viewer }) {
    const control = useControl<Admin, AdminChange>('/admin');
    const { data, busy, code, clear, save } = control;
    const [section, choose] = useState('');
    const admin = user.role === 'admin';
    if (!data)
        return (
            <div className="steward">
                <Feedback {...control} status={busy ? 'Checking access…' : ''} />
            </div>
        );
    const tabs: Section[] = [];
    if (user.permissions.administer) tabs.push({ name: 'Accounts', icon: Users, count: data.users.length });
    if (user.permissions.invite) tabs.push({ name: 'Invitations', icon: MailPlus, count: data.invites.length });
    if (admin) tabs.push({ name: 'AI activity', icon: Activity }, { name: 'Audit trail', icon: FileClock });
    const active = section || tabs[0]?.name;
    return (
        <div className="steward">
            <PageTitle icon={ShieldCheck} eyebrow="Server administration" title="Access & history">
                {user.permissions.moderate && (
                    <Link className="st-button" href="/atlas?reports">
                        <MessagesSquare />
                        Review reports
                        <ArrowRight />
                    </Link>
                )}
            </PageTitle>
            <fieldset disabled={busy} className="st-flow">
                <Sections
                    label="Server administration"
                    items={tabs}
                    active={active}
                    change={(next) => {
                        if (next !== active) {
                            clear();
                            choose(next);
                        }
                    }}
                />
                <Feedback {...control} />
                {active === 'Accounts' && <Accounts users={data.users} user={user} save={save} clear={clear} />}
                {active === 'Invitations' && (
                    <Invitations invites={data.invites} admin={admin} save={save} code={code} />
                )}
                {active === 'AI activity' && <Usage entries={data.usage} />}
                {active === 'Audit trail' && <Audit entries={data.history} />}
            </fieldset>
        </div>
    );
}

function Invitations({
    invites,
    admin,
    save,
    code,
}: {
    invites: Admin['invites'];
    admin: boolean;
    save: SaveAdmin;
    code: string;
}) {
    const [query, search] = useState('');
    const [recipient, show] = useState('');
    const [revoke, select] = useState<Admin['invites'][number]>();
    async function invite(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const input = new FormData(form);
        const email = input.get('email');
        const role = input.get('role');
        if (typeof email !== 'string' || typeof role !== 'string') return;
        if (await save({ kind: 'Invite', email: email.trim(), role }, 'Invitation issued.')) {
            show(email);
            form.reset();
        }
    }
    const visible = invites.filter((i) => i.email.toLowerCase().includes(query.trim().toLowerCase()));
    return (
        <div className="st-split">
            <section className="st-card st-flow">
                <h2>
                    <UserPlus />
                    Invite a player
                </h2>
                <p>Send the single-use code privately. It expires in 48 hours.</p>
                <form className="st-flow" onSubmit={invite}>
                    <label>
                        Email
                        <input name="email" type="email" required maxLength={254} placeholder="player@example.com" />
                    </label>
                    <label>
                        Server role
                        <select name="role">
                            {(admin ? roles : ['player']).map((role) => (
                                <option key={role}>{role}</option>
                            ))}
                        </select>
                    </label>
                    <button className="primary">
                        <MailPlus />
                        Issue invitation
                    </button>
                </form>
                {code && (
                    <div className="st-inset st-flow">
                        <strong>Code for {recipient}</strong>
                        <CopyField key={code} value={code} label="Invitation code" />
                        <p>Copy it now. You can’t retrieve it later.</p>
                    </div>
                )}
            </section>
            <section className="st-card st-flow">
                <div className="st-between">
                    <h2>Active invitations</h2>
                    <SearchBox label="Search invitations" placeholder="Email address" value={query} change={search} />
                </div>
                {!visible.length && (
                    <p>
                        {invites.length
                            ? 'No invitations match your search.'
                            : 'No invitations are waiting for a response.'}
                    </p>
                )}
                <div className="st-rows">
                    {visible.map((i) => (
                        <div className="st-between" key={i.id}>
                            <span>{i.email}</span>
                            <button className="st-button st-danger" type="button" onClick={() => select(i)}>
                                Revoke
                            </button>
                        </div>
                    ))}
                </div>
            </section>
            {revoke && (
                <Modal title="Revoke invitation?" close={() => select(undefined)}>
                    <p>The code for {revoke.email} will stop working immediately.</p>
                    <div className="st-line">
                        <button className="st-button" onClick={() => select(undefined)}>
                            Cancel
                        </button>
                        <button
                            className="st-button st-danger"
                            onClick={() => {
                                void save({ kind: 'Revoke', id: revoke.id }, 'Invitation revoked.');
                                select(undefined);
                            }}
                        >
                            Revoke invitation
                        </button>
                    </div>
                </Modal>
            )}
        </div>
    );
}

function Accounts({ users, user, save, clear }: { users: Access[]; user: Viewer; save: SaveAdmin; clear: () => void }) {
    const [query, search] = useState('');
    const [filter, show] = useState('');
    const [id, select] = useState<number>();
    const admin = user.role === 'admin';
    const visible = users.filter(
        (u) =>
            (!filter || (filter === 'suspended' ? u.suspended : u.role === filter)) &&
            matches(query, u.name, u.email, '#' + u.id),
    );
    const selected = visible.find((u) => u.id === id) ?? visible.find((u) => u.id !== user.viewer) ?? visible[0];
    return (
        <div className="st-split">
            <section className="st-card st-flow">
                <div className="st-line">
                    <SearchBox label="Search accounts" placeholder="Find account" value={query} change={search} />
                    <select
                        aria-label="Filter accounts"
                        className="st-filter"
                        value={filter}
                        onChange={(e) => show(e.target.value)}
                    >
                        <option value="">All accounts</option>
                        {admin &&
                            roles.map((r) => (
                                <option value={r} key={r}>
                                    {r}
                                </option>
                            ))}
                        <option value="suspended">Suspended</option>
                    </select>
                </div>
                <div className="st-list" aria-label="Accounts">
                    {visible.map((u) => (
                        <button
                            key={u.id}
                            type="button"
                            aria-pressed={selected.id === u.id}
                            onClick={() => {
                                select(u.id);
                                clear();
                            }}
                        >
                            <span className="st-avatar">{Array.from(u.name)[0]}</span>
                            <span className="st-grow">
                                <strong>
                                    {u.name} {u.id === user.viewer && '· You'}
                                </strong>
                                <small>
                                    #{u.id} · {u.role}
                                </small>
                            </span>
                            {u.suspended ? <span className="st-badge st-danger">Suspended</span> : <ChevronRight />}
                        </button>
                    ))}
                    {!visible.length && <p>No matching accounts.</p>}
                </div>
            </section>
            {selected && (
                <Account
                    key={JSON.stringify(selected)}
                    self={selected.id === user.viewer}
                    account={selected}
                    admin={admin}
                    save={save}
                />
            )}
        </div>
    );
}

function Account({ account, self, admin, save }: { account: Access; self: boolean; admin: boolean; save: SaveAdmin }) {
    const [role, choose] = useState(account.role);
    const [suspended, suspend] = useState(account.suspended);
    const [reason, explain] = useState('');
    const [policy, show] = useState(false);
    const rules = admin && account.overrides && account.role !== 'admin' && !self;
    async function apply(e: FormEvent) {
        e.preventDefault();
        if (
            await save(
                { kind: 'Access', player: account.id, role, suspended, reason },
                'Access saved. Sessions revoked.',
            )
        )
            explain('');
    }
    return (
        <section className="st-card st-flow">
            <div className="st-between">
                <div>
                    <h2>{account.name}</h2>
                    <p>
                        #{account.id} · {account.email || account.role}
                    </p>
                </div>
                <span className={'st-badge ' + (account.suspended ? 'st-danger' : 'st-good')}>
                    {account.suspended ? 'Suspended' : 'Active'}
                </span>
            </div>
            {self ? (
                <p>Another server administrator can make changes to your account.</p>
            ) : (
                <>
                    {rules && (
                        <div className="st-switch">
                            <button aria-pressed={!policy} onClick={() => show(false)}>
                                Role & sessions
                            </button>
                            <button aria-pressed={policy} onClick={() => show(true)}>
                                Permissions & limits
                            </button>
                        </div>
                    )}
                    <form className="st-flow" hidden={policy} onSubmit={apply}>
                        {admin && (
                            <label>
                                Server role
                                <select name="role" value={role} onChange={(e) => choose(e.target.value)}>
                                    {roles.map((r) => (
                                        <option key={r}>{r}</option>
                                    ))}
                                </select>
                            </label>
                        )}
                        <label className="st-check">
                            <input type="checkbox" checked={suspended} onChange={(e) => suspend(e.target.checked)} />
                            Suspend account
                        </label>
                        {role !== account.role && (
                            <p className="st-warn">Changing the role resets custom permissions and quotas.</p>
                        )}
                        {(suspended || role !== account.role) && (
                            <p className="st-warn">This also revokes invitations issued by {account.name}.</p>
                        )}
                        <label>
                            Reason for the audit log
                            <input maxLength={200} value={reason} onChange={(e) => explain(e.target.value)} required />
                        </label>
                        <div className="st-line">
                            <button className="primary" disabled={!reason.trim()}>
                                <KeyRound />
                                Save and revoke sessions
                            </button>
                        </div>
                    </form>
                    {rules && account.overrides && (
                        <div hidden={!policy}>
                            <AccountRules
                                id={account.id}
                                policy={account.overrides}
                                send={(change) => save(change, 'Policy applied. Sessions revoked.')}
                            />
                        </div>
                    )}
                </>
            )}
        </section>
    );
}

function matches(query: string, ...parts: (string | number)[]) {
    const haystack = parts.join(' ').toLowerCase();
    return query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((term) => haystack.includes(term));
}
function Usage({ entries }: { entries: Admin['usage'] }) {
    const [query, search] = useState('');
    const rows = entries.filter((row) =>
        matches(query, '#' + row.player, row.world ? '#' + row.world : 'Personal', row.provider, row.purpose),
    );
    const totals = rows.reduce(
        (total, row) => ({ requests: total.requests + row.requests, tokens: total.tokens + row.tokens }),
        { requests: 0, tokens: 0 },
    );
    const max = Math.max(1, rows[0]?.tokens ?? 0);
    return (
        <section className="st-card st-flow">
            <div className="st-between">
                <div>
                    <h2>Last 30 days</h2>
                    <p>
                        {totals.requests.toLocaleString()} attempts · {totals.tokens.toLocaleString()} tokens{' '}
                        {query && 'in these results'}
                    </p>
                </div>
                <SearchBox
                    value={query}
                    change={search}
                    label="Search AI activity"
                    placeholder="Account, world or provider"
                />
            </div>
            {rows.length ? (
                <div className="st-table">
                    <table>
                        <thead>
                            <tr>
                                <th>Account</th>
                                <th>World</th>
                                <th>Provider</th>
                                <th>Purpose</th>
                                <th>Attempts</th>
                                <th>Tokens</th>
                            </tr>
                        </thead>
                        <tbody>
                            {rows.map((row, i) => (
                                <tr key={i}>
                                    <td>#{row.player}</td>
                                    <td>{row.world ? '#' + row.world : 'Personal'}</td>
                                    <td>{row.provider}</td>
                                    <td>{row.purpose}</td>
                                    <td>{row.requests.toLocaleString()}</td>
                                    <td>
                                        {row.tokens.toLocaleString()}
                                        <meter
                                            aria-label="Tokens compared with highest usage"
                                            min={0}
                                            value={row.tokens}
                                            max={max}
                                        />
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            ) : (
                <p>{entries.length ? 'No matching requests.' : 'No requests recorded.'}</p>
            )}
        </section>
    );
}

function AuditAction({ action }: { action: string }) {
    const summary = action.startsWith('permissions ')
        ? 'Account permissions changed'
        : action.startsWith('grant ')
          ? 'Member powers changed'
          : action.length > 150
            ? action.slice(0, 80) + '…'
            : null;
    if (!summary) return <strong>{action}</strong>;
    const reason = action.split(' · ').slice(1).join(' · ');
    return (
        <details>
            <summary>
                {summary}
                {reason && ' · ' + reason}
            </summary>
            <div className="st-inset">{action}</div>
        </details>
    );
}

function Audit({ entries }: { entries: Admin['history'] }) {
    const [query, search] = useState('');
    const rows = entries.filter((row) =>
        matches(query, '#' + row.id, row.actor ? '#' + row.actor : 'Console', row.action, row.subject, row.stamp),
    );
    return (
        <section className="st-card st-flow">
            <div className="st-between">
                <div>
                    <h2>Audit trail</h2>
                    <p>
                        Showing {rows.length} of the latest {entries.length} records
                    </p>
                </div>
                <SearchBox
                    value={query}
                    change={search}
                    label="Search audit trail"
                    placeholder="Account, action or subject"
                />
            </div>
            <div className="st-rows">
                {rows.map((row) => (
                    <div className="st-log" key={row.id}>
                        <div>
                            <strong>{row.actor ? 'Account #' + row.actor : 'Console'}</strong>
                            <small>
                                <Stamp value={row.stamp} />
                            </small>
                        </div>
                        <div>
                            <AuditAction action={row.action} />
                            <small>Subject · {row.subject}</small>
                        </div>
                        <span>#{row.id}</span>
                    </div>
                ))}
            </div>
            {!rows.length && <p>No matching records.</p>}
        </section>
    );
}

export function Controls({ game, user }: { game: number; user: Viewer }) {
    return <WorldDesk key={game} game={game} user={user} />;
}

function WorldDesk({ game, user }: { game: number; user: Viewer }) {
    const control = useControl<Management, WorldChange>('/games/' + game + '/controls');
    const { data: g, busy, save, clear, error } = control;
    const [section, choose] = useState('');
    const [pending, review] = useState<Review>();
    const [clone, edit] = useState(false);
    const [notice, write] = useState('');
    if (!g)
        return (
            <div className="steward">
                <Feedback {...control} status={busy ? 'Checking permissions…' : ''} />
            </div>
        );
    if (clone && g.blueprint) return <Builder initial={g.blueprint} />;
    const { powers, blueprint } = g;
    const maps = g.regions ?? blueprint?.regions;
    const tabs: Section[] = [];
    if (powers.narrate || blueprint) tabs.push({ name: 'Session', icon: Compass });
    if (powers.moderate) tabs.push({ name: 'Members', icon: Users, count: g.members.length });
    if (maps) tabs.push({ name: 'Live map', icon: MapPinned });
    if (g.residents?.length && powers.intervene) tabs.push({ name: 'Residents', icon: MessagesSquare });
    if (powers.build) tabs.push({ name: 'Artwork', icon: Brush });
    if (powers.recover) tabs.push({ name: 'Snapshots', icon: Archive, count: g.saves.length });
    if (powers.spectate) tabs.push({ name: 'Observe', icon: Eye });
    const active = tabs.find((t) => t.name === section)?.name ?? tabs[0]?.name;
    function propose(action: Review) {
        clear();
        review(action);
    }
    function cancel() {
        if (!busy) {
            clear();
            review(undefined);
        }
    }
    async function confirm(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const reason = new FormData(event.currentTarget).get('reason');
        if (!pending || typeof reason !== 'string' || !reason.trim()) return;
        if (await save(pending.change, 'World updated. Change recorded in the audit trail.', reason)) {
            pending.done?.();
            review(undefined);
        }
    }
    return (
        <div className="steward">
            <PageTitle
                title={g.title}
                icon={Compass}
                eyebrow={'World controls · ' + themes[g.theme] + ' · ' + g.visibility}
                theme={g.theme}
            >
                <span className={'st-badge ' + (g.paused ? 'st-warn' : 'st-good')}>
                    <span className="st-dot" />
                    {g.paused ? 'Paused' : 'Running'}
                </span>
                {powers.intervene && (
                    <button
                        type="button"
                        className="st-button"
                        onClick={() =>
                            propose({ title: g.paused ? 'Resume world' : 'Pause world', change: { kind: 'Pause' } })
                        }
                    >
                        {g.paused ? (
                            <>
                                <Play />
                                Resume
                            </>
                        ) : (
                            <>
                                <Pause />
                                Pause
                            </>
                        )}
                    </button>
                )}
                {(powers.intervene || powers.recover) && (
                    <button
                        className="st-button"
                        onClick={() => propose({ title: 'Take snapshot', change: { kind: 'Save' } })}
                    >
                        <Archive />
                        Take snapshot
                    </button>
                )}
                {g.play && (
                    <Link className="primary" href={'/atlas?game=' + game}>
                        Play
                        <ArrowRight />
                    </Link>
                )}
            </PageTitle>
            {tabs.length > 1 && (
                <Sections
                    label="World controls"
                    items={tabs}
                    active={active}
                    change={(next) => {
                        clear();
                        choose(next);
                    }}
                />
            )}
            {!pending && <Feedback {...control} />}
            {active === 'Session' && (
                <div className="st-pair">
                    {powers.narrate && (
                        <Announcements
                            game={game}
                            ai={user.permissions.ai}
                            propose={propose}
                            text={notice}
                            write={write}
                        />
                    )}
                    {blueprint && (
                        <section className="st-card st-flow">
                            <h2>
                                <BookOpen />
                                World blueprint
                            </h2>
                            <div className="st-inset st-flow">
                                <strong>{blueprint.objective}</strong>
                                <div className="st-line">
                                    <span className="st-badge">{blueprint.regions.length} regions</span>
                                    <span className="st-badge">{blueprint.settings.persistence}</span>
                                    <span className="st-badge">
                                        {blueprint.settings.pvp ? 'PvP enabled' : 'PvP off'}
                                    </span>
                                </div>
                            </div>
                            <p>Export the original design or start a separate campaign. Player progress stays here.</p>
                            <div className="st-line">
                                <button className="st-button" onClick={() => download(blueprint)}>
                                    <Download />
                                    Export blueprint
                                </button>
                                {user.permissions.create && (
                                    <button className="st-button" onClick={() => edit(true)}>
                                        <FilePlus2 />
                                        Clone in builder
                                    </button>
                                )}
                            </div>
                            {g.owner && user.permissions.publish && <Publish game={game} />}
                        </section>
                    )}
                </div>
            )}
            {active === 'Members' && <Members game={game} g={g} user={user} propose={propose} />}
            {active === 'Live map' && maps && <Interventions g={g} maps={maps} propose={propose} />}
            {active === 'Residents' && g.regions && g.residents && (
                <Directions
                    game={game}
                    residents={g.residents}
                    regions={g.regions}
                    removed={g.removed ?? []}
                    ai={user.permissions.ai}
                    propose={propose}
                />
            )}
            {active === 'Artwork' && (
                <ArtLibrary id={game} admin={user.permissions.share_art} ai={user.permissions.ai} />
            )}
            {active === 'Observe' && <Spectator game={game} theme={g.theme} />}
            {active === 'Snapshots' && (
                <section className="st-card st-flow">
                    <h2>
                        <History />
                        Snapshots
                    </h2>
                    <p>
                        Restoring a snapshot replaces the live world. Take a new snapshot first to keep current
                        progress.
                    </p>
                    {!g.saves.length && <p>No snapshots saved yet.</p>}
                    <div className="st-rows">
                        {g.saves.map((s) => (
                            <div className="st-between" key={s.id}>
                                <span className="st-line">
                                    <span className="st-badge">#{s.id}</span>
                                    <Stamp value={s.stamp} />
                                </span>
                                <button
                                    className="st-button st-danger"
                                    onClick={() =>
                                        propose({
                                            title: 'Restore snapshot #' + s.id,
                                            detail: 'This replaces the live world and discards unsaved progress for all players.',
                                            change: { kind: 'Restore', save: s.id },
                                        })
                                    }
                                >
                                    <History />
                                    Restore
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}
            {pending && (
                <Modal title={pending.title} close={cancel}>
                    <form className="st-flow" onSubmit={confirm}>
                        {pending.detail && <p className="st-inset">{pending.detail}</p>}
                        <label>
                            Reason for the audit log
                            <input
                                name="reason"
                                pattern=".*\S.*"
                                required
                                maxLength={200}
                                placeholder="Why are you making this change?"
                                disabled={busy}
                            />
                        </label>
                        {error && <p role="alert">{error}</p>}
                        <div className="st-line">
                            <button className="primary" disabled={busy}>
                                <Check />
                                {busy ? 'Saving…' : 'Confirm change'}
                            </button>
                            <button className="st-button" type="button" disabled={busy} onClick={cancel}>
                                Cancel
                            </button>
                        </div>
                    </form>
                </Modal>
            )}
        </div>
    );
}

function Announcements({
    game,
    ai,
    propose,
    text,
    write,
}: {
    game: number;
    ai: boolean;
    propose: Propose;
    text: string;
    write: (next: string) => void;
}) {
    return (
        <section className="st-card st-flow">
            <h2>
                <Megaphone />
                World notice
            </h2>
            <form
                className="st-flow"
                onSubmit={(event) => {
                    event.preventDefault();
                    propose({
                        title: 'Broadcast to all journals',
                        detail: text,
                        change: { kind: 'Tell', text },
                        done: () => write(''),
                    });
                }}
            >
                <label>
                    Write to every player’s journal
                    <textarea
                        required
                        rows={4}
                        maxLength={500}
                        value={text}
                        onChange={(e) => write(e.target.value)}
                        placeholder="What has changed in the world?"
                    />
                </label>
                <div className="st-between">
                    <button className="primary" disabled={!text.trim()}>
                        <Megaphone />
                        Broadcast
                    </button>
                    <small>{text.length} / 500</small>
                </div>
            </form>
            {ai && (
                <>
                    <Prompt purpose="World" game={game} />
                    <Prompt
                        purpose="Event"
                        game={game}
                        draft="Describe the latest world notice and current conditions."
                    />
                </>
            )}
        </section>
    );
}

function Members({ game, g, user, propose }: { game: number; g: Management; user: Viewer; propose: Propose }) {
    const [query, search] = useState('');
    const [status, filter] = useState('');
    const [id, select] = useState<number>();
    const [email, write] = useState('');
    const visible = g.members.filter((m) => (!status || status === m.status) && matches(query, m.name, '#' + m.player));
    const member = visible.find((m) => m.player === id) ?? visible.find((m) => m.status === 'pending') ?? visible[0];
    const pending = g.members.filter((m) => m.status === 'pending').length;
    const admission =
        g.visibility === 'Private'
            ? 'Private worlds always require an invitation.'
            : g.allowlist
              ? 'Only invited accounts can enter.'
              : g.visibility === 'Request'
                ? 'Players can apply for a seat.'
                : g.visibility === 'Unlisted'
                  ? 'Players can request entry with the private link.'
                  : 'Players can join through the atlas.';
    return (
        <div className="st-split">
            <section className="st-flow st-card">
                <div className="st-between">
                    <h2>Membership</h2>
                    {pending > 0 && (
                        <button className="st-button" onClick={() => filter('pending')}>
                            {pending} pending
                        </button>
                    )}
                </div>
                <div className="st-line">
                    <SearchBox label="Search members" value={query} change={search} placeholder="Name or ID" />
                    <select
                        aria-label="Filter members"
                        className="st-filter"
                        value={status}
                        onChange={(e) => filter(e.target.value)}
                    >
                        <option value="">All seats</option>
                        {['pending', 'invited', 'player', 'dm', 'blocked'].map((s) => (
                            <option key={s} value={s}>
                                {s === 'dm' ? 'DM' : s}
                            </option>
                        ))}
                    </select>
                </div>
                <div className="st-list">
                    {!visible.length && <p>No members to display.</p>}
                    {visible.map((m) => (
                        <button
                            key={m.player}
                            type="button"
                            aria-pressed={m.player === member.player}
                            onClick={() => select(m.player)}
                        >
                            <span className="st-avatar">{Array.from(m.name)[0]}</span>
                            <span className="st-grow">
                                {m.name}
                                {m.player === g.ownerId && ' · Owner'}
                                <small>#{m.player}</small>
                            </span>
                            <span className="st-badge">{m.status === 'dm' ? 'DM' : m.status}</span>
                        </button>
                    ))}
                </div>
                <form
                    className="st-flow st-divide"
                    onSubmit={(event) => {
                        event.preventDefault();
                        propose({
                            title: 'Invite player',
                            detail: email,
                            change: { kind: 'Invite', email: email.trim() },
                            done: () => write(''),
                        });
                    }}
                >
                    <label>
                        Existing account email
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={(e) => write(e.target.value)}
                            maxLength={254}
                        />
                    </label>
                    <button className="st-button">
                        <MailPlus />
                        Invite to world
                    </button>
                </form>
            </section>
            <div className="st-flow">
                {member && (
                    <SeatEditor key={JSON.stringify(member)} member={member} g={g} user={user} propose={propose} />
                )}
                {g.owner && (
                    <section className="st-card st-flow">
                        <div className="st-between">
                            <h2>
                                <KeyRound />
                                Entry rules
                            </h2>
                            <span className="st-badge">{g.visibility}</span>
                        </div>
                        <p>{admission}</p>
                        {g.visibility !== 'Private' && (
                            <div className="st-line">
                                <button
                                    className="st-button"
                                    onClick={() =>
                                        propose({
                                            title: g.allowlist
                                                ? 'Disable invitation requirement'
                                                : 'Require invitations',
                                            change: { kind: 'Allowlist', enabled: !g.allowlist },
                                        })
                                    }
                                >
                                    {g.allowlist ? 'Disable invitation requirement' : 'Require invitations'}
                                </button>
                            </div>
                        )}
                        {g.link && g.visibility === 'Unlisted' && (
                            <>
                                <strong>Unlisted link</strong>
                                <CopyField
                                    label="Unlisted link"
                                    value={location.origin + '/atlas?join=' + game + '&key=' + g.link}
                                />
                            </>
                        )}
                    </section>
                )}
            </div>
        </div>
    );
}

function SeatEditor({ g, user, member: m, propose }: { g: Management; user: Viewer; member: Seat; propose: Propose }) {
    const presets = g.blueprint?.roster?.presets;
    const editable =
        m.player !== user.viewer && m.player !== g.ownerId && (g.owner || !['dm', 'blocked'].includes(m.status));
    const canAssign =
        g.owner && presets?.length && ['player', 'dm', 'invited'].includes(m.status) && !g.heroes[m.player]?.length;
    return (
        <section className="st-card st-flow">
            <div className="st-between">
                <h2>{m.name}</h2>
                <span className="st-badge">{m.status === 'dm' ? 'DM' : m.status}</span>
            </div>
            {m.answer && (
                <div className="st-inset">
                    {m.answer.split(/\r?\n/).map((line, i) => (
                        <div key={i}>
                            <strong>{g.question?.split(/\r?\n/)[i]}</strong>
                            <p>{line}</p>
                        </div>
                    ))}
                </div>
            )}
            {editable && (
                <div className="st-line">
                    {(g.owner ? ['player', 'dm', 'blocked'] : ['player', 'blocked'])
                        .filter((next) => next !== m.status)
                        .map((next) => {
                            const label =
                                next === 'dm'
                                    ? 'Assign DM'
                                    : next === 'blocked'
                                      ? 'Block'
                                      : m.status === 'dm'
                                        ? 'Change to player'
                                        : 'Admit player';
                            return (
                                <button
                                    key={next}
                                    className={'st-button ' + (next === 'blocked' ? 'st-danger' : '')}
                                    onClick={() =>
                                        propose({
                                            title: label + ' · ' + m.name,
                                            detail: 'Changing a seat resets custom powers.',
                                            change: { kind: 'Seat', player: m.player, status: next },
                                        })
                                    }
                                >
                                    {next === 'blocked' ? <ShieldOff /> : <UserPlus />}
                                    {label}
                                </button>
                            );
                        })}
                </div>
            )}
            {canAssign && (
                <label>
                    Assign before first entry
                    <select
                        value={g.assignments[m.player] ?? ''}
                        onChange={(e) => {
                            const preset = e.target.value === '' ? null : Number(e.target.value);
                            propose({
                                title: 'Assign character · ' + m.name,
                                detail: preset === null ? 'Remove assignment' : presets[preset].name,
                                change: { kind: 'Assign', player: m.player, preset },
                            });
                        }}
                    >
                        <option value="">No assignment</option>
                        {presets.map((hero, i) => (
                            <option value={i} key={i}>
                                {hero.name} · {hero.class}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {g.owner && editable && ['dm', 'player'].includes(m.status) && (
                <Delegate
                    member={m}
                    apply={(powers) =>
                        propose({
                            title: (powers ? 'Delegate powers · ' : 'Restore seat defaults · ') + m.name,
                            change: { kind: 'Delegate', player: m.player, powers },
                        })
                    }
                />
            )}
            {g.heroes[m.player]?.length > 0 && <p>Open Live map to move or heal this player’s characters.</p>}
        </section>
    );
}

function Interventions({ g, maps, propose }: { g: Management; maps: Blueprint['regions']; propose: Propose }) {
    const [area, choose] = useState(0);
    const [at, select] = useState<number>();
    const [tile, paint] = useState<Tile>('Floor');
    const [actor, pick] = useState<number>();
    const heroes = g.members.flatMap((m) =>
        (g.heroes[m.player] ?? []).map((h) => ({ ...h, player: m.player, owner: m.name })),
    );
    const hero = heroes.find((h) => h.actor === actor) ?? heroes[0];
    const region = maps[area];
    const destination =
        at === undefined
            ? 'Select a destination on the map.'
            : region.name + ' · Tile ' + at + ' · ' + region.tiles[at];
    const solid = at !== undefined && ['Wall', 'Water', 'Gate', 'Guard', 'Guide'].includes(region.tiles[at]);
    return (
        <div className="st-map">
            <section className="st-card st-flow">
                <div className="st-between">
                    <h2>
                        <MapPinned />
                        {g.regions ? 'Live terrain' : 'Original blueprint'}
                    </h2>
                    <select
                        aria-label="Region"
                        className="st-filter"
                        value={area}
                        onChange={(e) => {
                            choose(Number(e.target.value));
                            select(undefined);
                        }}
                    >
                        {maps.map((r, i) => (
                            <option key={i} value={i}>
                                {r.name}
                            </option>
                        ))}
                    </select>
                </div>
                <Grid cells={region.tiles} theme={g.theme} marked={at === undefined ? [] : [at]} select={select} />
                <p className="st-between" role="status">
                    {destination}
                    {at !== undefined && (
                        <span>
                            Column {(at % width) + 1} · Row {Math.floor(at / width) + 1}
                        </span>
                    )}
                </p>
            </section>
            <aside className="st-flow">
                {g.powers.intervene && (
                    <section className="st-card st-flow">
                        <h2>
                            <HeartPulse />
                            Characters
                        </h2>
                        {hero ? (
                            <>
                                <label>
                                    Character
                                    <select value={hero.actor} onChange={(e) => pick(Number(e.target.value))}>
                                        {heroes.map((h) => (
                                            <option key={h.actor} value={h.actor}>
                                                {h.name} · {h.owner}
                                            </option>
                                        ))}
                                    </select>
                                </label>
                                <button
                                    className="st-button"
                                    onClick={() =>
                                        propose({
                                            title: 'Restore health · ' + hero.name,
                                            detail: 'Heal, cure infection and grant three supplies.',
                                            change: { kind: 'Aid', player: hero.player, actor: hero.actor },
                                        })
                                    }
                                >
                                    Restore health
                                </button>
                                <button
                                    className="st-button"
                                    disabled={at === undefined || solid}
                                    onClick={() =>
                                        at !== undefined &&
                                        propose({
                                            title: 'Move ' + hero.name,
                                            detail: destination,
                                            change: {
                                                kind: 'Relocate',
                                                actor: hero.actor,
                                                player: hero.player,
                                                region: area,
                                                at,
                                            },
                                        })
                                    }
                                >
                                    Move to selected tile
                                </button>
                                {solid && <p>Choose a walkable destination.</p>}
                            </>
                        ) : (
                            <p>No characters have entered this world.</p>
                        )}
                    </section>
                )}
                {g.powers.build && (
                    <section className="st-card st-flow">
                        <h2>
                            <Brush />
                            Edit terrain
                        </h2>
                        <label>
                            New tile
                            <select value={tile} onChange={(e) => paint(e.target.value as Tile)}>
                                {tiles.map((t) => (
                                    <option key={t}>{t}</option>
                                ))}
                            </select>
                        </label>
                        <button
                            className="primary"
                            disabled={at === undefined}
                            onClick={() =>
                                at !== undefined &&
                                propose({
                                    title: 'Place ' + tile,
                                    detail: destination,
                                    change: { kind: 'Spawn', region: area, at, tile },
                                })
                            }
                        >
                            Place tile
                        </button>
                        {!g.regions && <p>The preview shows the original map. Changes apply to the running world.</p>}
                    </section>
                )}
            </aside>
        </div>
    );
}

function Directions({
    game,
    residents,
    removed,
    regions,
    ai,
    propose,
}: {
    game: number;
    residents: NonNullable<Management['residents']>;
    removed: number[];
    regions: Blueprint['regions'];
    ai: boolean;
    propose: Propose;
}) {
    const [resident, select] = useState(0);
    const [duty, setDuty] = useState<Duty>('Resume');
    const [line, setLine] = useState('');
    const [faction, setFaction] = useState(false);
    const person = residents[resident];
    const absent = removed.includes(resident);
    return (
        <div className="st-split">
            <section className="st-card st-flow">
                <h2>
                    <Users />
                    Residents
                </h2>
                <div className="st-list">
                    {residents.map((r, i) => (
                        <button
                            key={i}
                            aria-pressed={i === resident}
                            onClick={() => {
                                if (resident === i) return;
                                select(i);
                                setDuty('Resume');
                                setLine('');
                                setFaction(false);
                            }}
                        >
                            <span className="st-avatar">{Array.from(r.name)[0]}</span>
                            <span className="st-grow">
                                {r.name}
                                <small>
                                    {regions[r.region].name} · {r.faction}
                                </small>
                            </span>
                            {removed.includes(i) ? <span className="st-badge">Away</span> : <ChevronRight />}
                        </button>
                    ))}
                </div>
            </section>
            <section className="st-card st-flow">
                <h2>{person.name}</h2>
                {!absent && (
                    <>
                        <form
                            className="st-flow"
                            onSubmit={(event) => {
                                event.preventDefault();
                                propose({
                                    title: 'Direct ' + (faction ? person.faction : person.name),
                                    detail: [duty, line].filter(Boolean).join(' · '),
                                    change: { kind: 'Direct', resident, duty, line, faction },
                                });
                            }}
                        >
                            <label>
                                Duty
                                <select value={duty} onChange={(e) => setDuty(e.target.value as Duty)}>
                                    <option>Resume</option>
                                    <option>Home</option>
                                    <option>Work</option>
                                </select>
                            </label>
                            <label>
                                Greeting override
                                <input
                                    value={line}
                                    onChange={(e) => setLine(e.target.value)}
                                    maxLength={240}
                                    placeholder="Optional greeting"
                                />
                            </label>
                            <label className="st-check">
                                <input
                                    type="checkbox"
                                    checked={faction}
                                    onChange={(e) => setFaction(e.target.checked)}
                                />
                                Also direct all of {person.faction}
                            </label>
                            <div className="st-line">
                                <button className="primary">Send direction</button>
                            </div>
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
                    </>
                )}
                <div className="st-divide st-line">
                    <button
                        type="button"
                        className={'st-button ' + (!absent ? 'st-danger' : '')}
                        onClick={() =>
                            propose({
                                title: (absent ? 'Restore ' : 'Remove ') + person.name,
                                detail: absent ? undefined : 'Their loss permanently changes unfinished quests.',
                                change: { kind: 'Presence', resident, removed: !absent },
                            })
                        }
                    >
                        {absent ? 'Restore resident' : 'Remove from play'}
                    </button>
                </div>
            </section>
        </div>
    );
}

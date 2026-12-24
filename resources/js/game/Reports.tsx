import { useEffect, useState, type FormEvent } from 'react';
import { Check, CheckCircle2, ChevronRight, Flag, Globe2, RefreshCw, UserRound } from 'lucide-react';
import { request } from '../connection';
import { PageTitle, SearchBox, Stamp } from './Governance';

type Witness = { id: number; name: string };
interface Report {
    id: number;
    game: number;
    reporter: number;
    target: number | null;
    title: string;
    detail: string;
    stamp: string;
}
type Decision = 'Close' | 'Mute';

export function ReportForm({ game, others }: { game: number; others: Witness[] }) {
    const [status, note] = useState('');
    const [target, select] = useState<number>();
    const [busy, wait] = useState(false);
    const [error, fail] = useState('');
    const missing = target !== undefined && !others.some((person) => person.id === target);
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = e.currentTarget;
        const detail = new FormData(form).get('detail');
        if (typeof detail !== 'string' || missing || busy) return;
        if (!detail.trim()) {
            fail('Describe what happened before sending.');
            return;
        }
        wait(true);
        note('');
        fail('');
        try {
            await request('/games/' + game + '/reports', { target: target ?? null, detail });
            form.reset();
            select(undefined);
            note('Sent to server moderators.');
        } catch (e) {
            fail(String(e));
        } finally {
            wait(false);
        }
    }
    return (
        <details className="st-report" open>
            <summary>Report a problem</summary>
            <form
                className="stack"
                onSubmit={submit}
                onChange={() => {
                    note('');
                    fail('');
                }}
            >
                <label>
                    Subject
                    <select
                        name="target"
                        value={target ?? ''}
                        disabled={busy}
                        onChange={(e) => select(Number(e.target.value) || undefined)}
                    >
                        <option value="">This world</option>
                        {missing && (
                            <option value={target} disabled>
                                Traveler no longer visible
                            </option>
                        )}
                        {others.map((person) => (
                            <option key={person.id} value={person.id}>
                                {person.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    What happened?
                    <textarea name="detail" disabled={busy} maxLength={600} required rows={3} />
                </label>
                <p>Include only information you want to share with server moderators.</p>
                <button className="outline" disabled={busy || missing}>
                    <Flag />
                    {busy ? 'Sending…' : 'Submit report'}
                </button>
                {status && <p role="status">{status}</p>}
                {error && <p role="alert">{error}</p>}
            </form>
        </details>
    );
}
function Review({ item, done, pending }: { item: Report; done: () => void; pending: (value: boolean) => void }) {
    const [decision, choose] = useState<Decision>('Close');
    const [reason, write] = useState('');
    const [error, fail] = useState('');
    async function review(e: FormEvent) {
        e.preventDefault();
        pending(true);
        fail('');
        try {
            await request('/reports/' + item.id, { decision, reason });
            done();
        } catch (e) {
            fail(String(e));
        } finally {
            pending(false);
        }
    }
    return (
        <section className="st-card st-flow">
            <div className="st-between">
                <span className="st-kicker">Report #{item.id}</span>
                <small>
                    <Stamp value={item.stamp} />
                </small>
            </div>
            <h2>{item.title}</h2>
            <div className="st-line">
                <span className="st-badge">Reporter #{item.reporter}</span>
                <span className="st-badge">{item.target ? 'Account #' + item.target : 'World #' + item.game}</span>
            </div>
            <blockquote className="st-inset">{item.detail}</blockquote>
            <form className="st-flow" onSubmit={review}>
                <label>
                    Decision
                    <select value={decision} onChange={(e) => choose(e.target.value as Decision)}>
                        <option value="Close">Close without action</option>
                        {item.target && <option value="Mute">Mute chat in this world for 24 hours</option>}
                    </select>
                </label>
                <label>
                    Reason for the audit log
                    <textarea
                        required
                        maxLength={200}
                        rows={2}
                        value={reason}
                        onChange={(e) => write(e.target.value)}
                    />
                </label>
                {error && <p role="alert">{error}</p>}
                <div className="st-line">
                    <button className="primary" disabled={!reason.trim()}>
                        <Check />
                        {decision === 'Mute' ? 'Mute for 24 hours' : 'Record decision'}
                    </button>
                </div>
            </form>
        </section>
    );
}
export function Reports() {
    const [items, set] = useState<Report[]>();
    const [id, select] = useState<number>();
    const [query, search] = useState('');
    const [kind, filter] = useState('');
    const [status, note] = useState('');
    const [loading, wait] = useState(true);
    const [saving, pending] = useState(false);
    const [error, fail] = useState('');
    async function refresh(signal?: AbortSignal) {
        wait(true);
        fail('');
        try {
            const data = await request<Report[]>('/reports', undefined, signal);
            if (!signal?.aborted) set(data);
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
    }, []);
    const visible =
        items?.filter(
            (r) =>
                (!kind || (kind === 'world' ? !r.target : !!r.target)) &&
                [r.title, r.detail, '#' + r.id, '#' + r.game, '#' + r.reporter, r.target ? '#' + r.target : '']
                    .join(' ')
                    .toLowerCase()
                    .includes(query.trim().toLowerCase()),
        ) ?? [];
    const selected = visible.find((r) => r.id === id) ?? visible[0];
    return (
        <div className="steward">
            <PageTitle title="Player reports" eyebrow="Moderation" icon={Flag}>
                <button type="button" className="st-button" disabled={loading || saving} onClick={() => void refresh()}>
                    <RefreshCw />
                    {loading ? 'Checking…' : 'Refresh queue'}
                </button>
            </PageTitle>
            {error && <p role="alert">{error}</p>}
            {saving && (
                <p role="status" className="st-feedback">
                    Recording decision…
                </p>
            )}
            {!saving && status && (
                <p role="status" className="st-good">
                    <Check />
                    {status}
                </p>
            )}
            {items &&
                (items.length ? (
                    <fieldset className="st-split" disabled={saving || loading}>
                        <section className="st-card st-flow">
                            <h2>Awaiting review · {items.length}</h2>
                            <div className="st-line">
                                <SearchBox
                                    label="Search reports"
                                    value={query}
                                    change={search}
                                    placeholder="Find report"
                                />
                                <select
                                    className="st-filter"
                                    value={kind}
                                    onChange={(e) => filter(e.target.value)}
                                    aria-label="Report subject"
                                >
                                    <option value="">All subjects</option>
                                    <option value="world">Worlds</option>
                                    <option value="account">Players</option>
                                </select>
                            </div>
                            <div className="st-list">
                                {!visible.length && <p>No reports match these filters.</p>}
                                {visible.map((item) => (
                                    <button
                                        type="button"
                                        key={item.id}
                                        aria-pressed={selected.id === item.id}
                                        onClick={() => {
                                            select(item.id);
                                            note('');
                                        }}
                                    >
                                        {item.target ? <UserRound /> : <Globe2 />}
                                        <span className="st-grow">
                                            #{item.id} · {item.title}
                                            <small>
                                                <Stamp value={item.stamp} />
                                            </small>
                                        </span>
                                        <ChevronRight />
                                    </button>
                                ))}
                            </div>
                        </section>
                        {selected && (
                            <Review
                                pending={pending}
                                key={selected.id}
                                item={selected}
                                done={() => {
                                    set((current) => current?.filter((item) => item.id !== selected.id));
                                    note('Decision recorded for report #' + selected.id + '.');
                                }}
                            />
                        )}
                    </fieldset>
                ) : (
                    <section className="st-blank">
                        <CheckCircle2 />
                        <h2>Queue clear</h2>
                        <p>No reports awaiting your review.</p>
                    </section>
                ))}
        </div>
    );
}

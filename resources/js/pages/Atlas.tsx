import { Catalogue } from '../game/Governance';
import { Reports } from '../game/Reports';
import { Connection } from '../game/Story';
import { Controls, AdminPage } from '../game/Controls';
import { useState, useEffect } from 'react';
import { Plus, ArrowRight, Users, Compass } from 'lucide-react';
import { type Viewer, request } from '../connection';
import { Shell, Modal } from '../ui';
import { Builder } from '../game/Builder';
import { Play } from '../game/Play';
import { themes, type Listing } from '../game/world';
import '../../css/game.css';

type Admission = Pick<Listing, 'id' | 'seat' | 'title' | 'question' | 'protected'>;

function Lobby({ user, query }: { user: Viewer; query: URLSearchParams }) {
    const [games, set] = useState<Listing[]>([]),
        [filter, show] = useState('All'),
        [error, fail] = useState(''),
        [selected, select] = useState<Admission>(),
        [loading, wait] = useState(true);
    const link = Number(query.get('join'));
    const key = query.get('key');
    useEffect(() => {
        if (link > 0) {
            request<Admission>('/games/' + link + '/admission', { link: key })
                .then(select)
                .catch(() => fail('This invitation is invalid or unavailable.'));
        }
    }, [link, key]);
    useEffect(() => {
        request<Listing[]>('/games')
            .then(set)
            .catch((e) => fail(String(e)))
            .finally(() => wait(false));
    }, []);
    const list = games.filter((g) => filter === 'All' || (filter === 'Joined' && g.seat) || themes[g.theme] === filter);
    return (
        <div className="stack">
            <div className="row wrap">
                <div>
                    <p className="eyebrow">Explorer’s atlas</p>
                    <h1>Worlds</h1>
                </div>
                {user.permissions.create && (
                    <a className="primary" href="/atlas?build">
                        <Plus />
                        Create world
                    </a>
                )}
            </div>
            <div className="bar">
                {(user.permissions.create || user.permissions.publish) && <a href="/atlas?presets">Preset library</a>}
                {['All', 'Joined', ...themes].map((t) => (
                    <button onClick={() => show(t)} key={t} className={t === filter ? 'selected' : ''}>
                        {t}
                    </button>
                ))}
            </div>
            {error && <p role="alert">{error}</p>}
            {!loading && !list.length && (
                <div className="empty">
                    <Compass />
                    <h2>No worlds here yet</h2>
                    <p>Check your invitations or select another setting.</p>
                </div>
            )}
            <div className="listing">
                {list.map((g) => (
                    <article key={g.id} className="worldCard">
                        <div className={'art art' + g.theme} />
                        <div className="stack">
                            <div className="row">
                                <span className="eyebrow">{themes[g.theme]}</span>
                                <span>{g.visibility}</span>
                            </div>
                            <h2>{g.title}</h2>
                            <div className="bar">
                                <span>
                                    <Users />
                                    {g.players}
                                    {g.capacity ? '/' + g.capacity : ''}
                                </span>
                                {g.manager && <a href={'/atlas?controls=' + g.id}>Manage</a>}
                                {g.seat === 'dm' || g.seat === 'player' ? (
                                    <a href={'/atlas?game=' + g.id}>
                                        Play
                                        <ArrowRight />
                                    </a>
                                ) : (
                                    <button
                                        disabled={g.seat === 'pending' || (g.allowlist && !g.seat)}
                                        onClick={() => select(g)}
                                    >
                                        {g.allowlist && !g.seat
                                            ? 'By invitation'
                                            : g.seat === 'pending'
                                              ? 'Pending'
                                              : g.seat === 'invited'
                                                ? 'Accept invitation'
                                                : g.visibility === 'Request'
                                                  ? 'Apply'
                                                  : 'Join'}
                                    </button>
                                )}
                            </div>
                        </div>
                    </article>
                ))}
            </div>
            {selected && (
                <Modal
                    title={selected?.title ?? 'Unlisted world'}
                    close={() => {
                        fail('');
                        if (link) location.assign('/atlas');
                        else select(undefined);
                    }}
                >
                    <form
                        className="stack"
                        onSubmit={async (e) => {
                            e.preventDefault();
                            const form = new FormData(e.currentTarget);
                            const id = selected.id;
                            try {
                                const result = await request<string>('/games/' + id + '/join', {
                                    passcode: form.get('passcode'),
                                    answer:
                                        form
                                            .getAll('answer')
                                            .filter((value) => typeof value === 'string')
                                            .join('\n') || null,
                                    link: key,
                                });
                                location.assign(result === 'pending' ? '/atlas' : '/atlas?game=' + id);
                            } catch (e) {
                                fail(String(e));
                            }
                        }}
                    >
                        {selected.seat !== 'invited' && selected.protected && (
                            <label>
                                World password
                                <input type="password" name="passcode" />
                            </label>
                        )}
                        {selected.seat !== 'invited' &&
                            selected.question?.split(/\r?\n/).map((prompt, index, all) => (
                                <label key={index}>
                                    {prompt}
                                    <input name="answer" required maxLength={Math.floor(501 / all.length) - 1} />
                                </label>
                            ))}
                        {error && <p role="alert">{error}</p>}
                        <button className="primary">Continue</button>
                    </form>
                </Modal>
            )}
        </div>
    );
}
export default function Atlas(user: Viewer) {
    const query = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search);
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
                <Play game={id} user={user} />
            ) : query.has('build') && user.permissions.create ? (
                <Builder />
            ) : (
                <Lobby user={user} query={query} />
            )}
        </Shell>
    );
}

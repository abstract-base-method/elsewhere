import type { Living, Resident, Errand } from './living';
import type { Skill } from './Chapters';
import { Prompt } from './Story';

type Task = 'Craft' | 'Research' | { Train: Skill } | { Travel: number };
type Contact = Pick<Resident, 'name' | 'faction' | 'dialogue' | 'hostile'> & {
    id: number;
    at: number;
    close: boolean;
    hungry: boolean;
    trust: number | null;
    fear: number | null;
    visits: number | null;
};
export type Life = Pick<
    Living,
    | 'languages'
    | 'craft'
    | 'research'
    | 'training'
    | 'travel'
    | 'rest_cost'
    | 'disguise'
    | 'radio'
    | 'letters'
    | 'telepathy'
    | 'allow_local'
    | 'allow_direct'
    | 'allow_party'
    | 'ooc'
> & {
    addresses: { id: number; name: string }[];
    residents: Contact[];
    errands: (Pick<Errand, 'title' | 'shared'> & { stage: number; step: string | null; loss?: string })[];
    work: { task: Task; minutes: number }[];
    consent: boolean;
    skip: boolean;
    masked: boolean;
    language: number;
    learned: number[];
    frequency: number;
    season: string;
    night: boolean;
    day: number;
    year: number;
};
export type Order =
    | { kind: 'Talk' | 'Gift'; resident: number }
    | { kind: 'Disguise' | 'Vote' }
    | { kind: 'Tune'; frequency: number }
    | { kind: 'Language'; index: number }
    | { kind: 'Begin'; task: 'Research' | 'Craft' }
    | { kind: 'Cancel'; slot: number };
function taskName(task: Task) {
    if (typeof task === 'string') return task;
    return 'Train' in task ? 'Training · ' + task.Train : 'Travel';
}
export function Society({
    life: l,
    send,
    challenge,
    game,
    camp,
}: {
    life: Life;
    send: (order: Order) => void;
    challenge: (resident: number) => void;
    game: number;
    camp: boolean;
}) {
    return (
        <div className="stack">
            <h3>In sight</h3>
            {!l.residents.length && <p>No residents in sight.</p>}
            {l.residents.map((r) => (
                <div className="panel stack" key={r.id}>
                    <strong>
                        {r.name} · {r.faction}
                        {r.hungry ? ' · Hungry' : ''}
                    </strong>
                    {r.visits !== null && (
                        <small>
                            Trust {r.trust} · Fear {r.fear} · Visits {r.visits}
                        </small>
                    )}
                    {r.close ? (
                        <>
                            <div className="bar">
                                <button onClick={() => send({ kind: 'Talk', resident: r.id })}>Talk</button>
                                {r.hostile && (
                                    <button className="outline" onClick={() => challenge(r.id)}>
                                        Challenge
                                    </button>
                                )}
                                <button onClick={() => send({ kind: 'Gift', resident: r.id })}>Give 1 supply</button>
                            </div>
                            {r.dialogue && !!r.visits && (
                                <Prompt
                                    game={game}
                                    purpose="Dialogue"
                                    subject={r.id}
                                    draft={'Hello, ' + r.name + '. '}
                                />
                            )}
                        </>
                    ) : (
                        <small>Move beside the speech bubble to meet.</small>
                    )}
                </div>
            ))}
            {l.disguise && (
                <button disabled={l.masked} onClick={() => send({ kind: 'Disguise' })}>
                    {l.masked ? 'Disguised' : 'Disguise for an hour · 1 supply'}
                </button>
            )}
            {l.errands.length > 0 && <h3>Local stories</h3>}
            {l.errands.map((e, i) => (
                <div key={i}>
                    <strong>{e.title}</strong>
                    {e.loss && <p>{e.loss}</p>}
                    <p>
                        {e.shared ? 'World' : 'Personal'} ·{' '}
                        {e.stage === 3
                            ? 'Failed'
                            : e.stage === 2
                              ? 'Complete'
                              : e.step + ' · Step ' + (e.stage + 1) + ' of 2'}
                    </p>
                </div>
            ))}
            <h3>Activities</h3>
            {l.work.map((w, i) => (
                <div className="bar" key={i}>
                    {taskName(w.task)} · {w.minutes}m{' '}
                    <button onClick={() => send({ kind: 'Cancel', slot: i })}>Cancel</button>
                </div>
            ))}
            <p>{camp ? 'World minutes · Rest costs ' + l.rest_cost + ' supplies.' : 'Return to camp to begin.'}</p>
            {(['craft', 'research'] as const).map(
                (k) =>
                    l[k].enabled && (
                        <button
                            disabled={!camp}
                            key={k}
                            className="outline"
                            onClick={() => send({ kind: 'Begin', task: k === 'craft' ? 'Craft' : 'Research' })}
                        >
                            {k === 'craft' ? 'Craft 2 supplies' : 'Research language or earn 3 XP'} · {l[k].minutes}m ·{' '}
                            {l[k].cost} supplies
                        </button>
                    ),
            )}
            {l.skip && (
                <button disabled={!camp} onClick={() => send({ kind: 'Vote' })}>
                    {l.consent ? 'Withdraw vote' : 'Vote to finish with party · 1 supply'}
                </button>
            )}
            {l.radio && (
                <label>
                    Radio frequency
                    <select value={l.frequency} onChange={(e) => send({ kind: 'Tune', frequency: +e.target.value })}>
                        {Array.from({ length: 9 }, (_, i) => (
                            <option key={i} value={i}>
                                {i || 'Off'}
                            </option>
                        ))}
                    </select>
                </label>
            )}
            {l.languages.length > 0 && (
                <label>
                    Spoken language
                    <select value={l.language} onChange={(e) => send({ kind: 'Language', index: +e.target.value })}>
                        {l.learned.map((i) => (
                            <option key={i} value={i}>
                                {l.languages[i]}
                            </option>
                        ))}
                    </select>
                </label>
            )}
        </div>
    );
}

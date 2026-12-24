import {
    calendarEvent,
    benefits,
    repeats,
    type CalendarEvent,
    errand,
    resident,
    society,
    type Living,
    type Resident,
    type Errand,
    type Activity,
} from './living';
import { triggers, type Blueprint } from './world';

function field(
    label: string,
    v: string | boolean | number,
    set: (v: string | number | boolean) => void,
    range?: [number, number],
) {
    return (
        <label>
            {label}
            {typeof v === 'boolean' ? (
                <input type="checkbox" checked={v} onChange={(e) => set(e.target.checked)} />
            ) : (
                <input
                    type={typeof v === 'number' ? 'number' : 'text'}
                    value={v}
                    min={range?.[0]}
                    max={range?.[1]}
                    onChange={(e) => set(typeof v === 'number' ? Number(e.target.value) : e.target.value)}
                />
            )}
        </label>
    );
}
function controls<T extends object>(data: T, update: (patch: Partial<T>) => void) {
    return <K extends keyof T>(key: K, label: string, range?: [number, number]) => {
        const value = data[key];
        if (typeof value === 'object') return null;
        return (
            <div key={String(key)}>
                {field(label, value as string | number | boolean, (v) => update({ [key]: v } as Partial<T>), range)}
            </div>
        );
    };
}
export function LivingEditor({ bp, change }: { bp: Blueprint; change: (value: Living) => void }) {
    const l = { ...society(), ...bp.settings.living };
    const update = (patch: Partial<Living>) => change({ ...l, ...patch });
    const control = controls(l, update);
    const region = (value: number, set: (index: number) => void) => (
        <label>
            Region
            <select value={value} onChange={(e) => set(+e.target.value)}>
                {bp.regions.map((r, i) => (
                    <option key={i} value={i}>
                        {r.name}
                    </option>
                ))}
            </select>
        </label>
    );
    const lists = (key: 'seasons' | 'forecast' | 'languages', label: string) => (
        <label>
            {label}
            <input
                value={l[key].join(',')}
                onChange={(e) =>
                    update({ [key]: e.target.value ? e.target.value.split(',').map((x) => x.trimStart()) : [] })
                }
            />
        </label>
    );
    return (
        <div className="stack">
            <details className="panel stack" open>
                <summary>Calendar and simulation</summary>
                <div className="fields">
                    {lists('seasons', 'Seasons, comma separated')}
                    {control('season_days', 'Days per season', [1, 365])}
                    {lists('forecast', 'Daily weather cycle, comma separated')}
                    {control('start_hour', 'Opening hour', [0, 23])}
                    {control('dawn', 'Sunrise', [0, 22])}
                    {control('dusk', 'Sunset', [1, 23])}
                </div>
                <p>Keep up to two regions fully active even far from players.</p>
                <div className="bar">
                    {bp.regions.map((r, i) => (
                        <button
                            type="button"
                            key={i}
                            className={l.priorities.includes(i) ? 'selected' : ''}
                            disabled={l.priorities.length === 2 && !l.priorities.includes(i)}
                            onClick={() =>
                                update({
                                    priorities: l.priorities.includes(i)
                                        ? l.priorities.filter((n) => n !== i)
                                        : [...l.priorities, i],
                                })
                            }
                        >
                            {r.name}
                        </button>
                    ))}
                </div>
            </details>
            <details className="panel stack">
                <summary>Scheduled events · {l.calendar.length}</summary>
                <p>Days count from the start of the world. Events begin on the first matching hour, in world time.</p>
                {l.calendar.map((entry, i) => {
                    const edit = (patch: Partial<CalendarEvent>) =>
                        update({ calendar: l.calendar.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
                    const row = controls(entry, edit);
                    return (
                        <div className="panel fields" key={i}>
                            {row('day', 'First day', [1, 3650])}
                            {row('hour', 'Hour', [0, 23])}
                            <label>
                                Frequency
                                <select
                                    value={entry.repeat}
                                    onChange={(e) => edit({ repeat: e.target.value as CalendarEvent['repeat'] })}
                                >
                                    {repeats.map((r) => (
                                        <option key={r}>{r}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Audience
                                <select
                                    value={entry.region ?? ''}
                                    onChange={(e) => edit({ region: e.target.value === '' ? null : +e.target.value })}
                                >
                                    <option value="">Everyone</option>
                                    {bp.regions.map((r, n) => (
                                        <option key={n} value={n}>
                                            {r.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {row('message', 'Journal entry')}
                            <label>
                                Effect
                                <select
                                    value={entry.benefit}
                                    onChange={(e) => edit({ benefit: e.target.value as CalendarEvent['benefit'] })}
                                >
                                    {benefits.map((b) => (
                                        <option key={b}>{b}</option>
                                    ))}
                                </select>
                            </label>
                            {['Supply', 'Heal'].includes(entry.benefit) && row('amount', 'Amount', [1, 20])}
                            <button onClick={() => update({ calendar: l.calendar.filter((_, n) => n !== i) })}>
                                Remove event
                            </button>
                        </div>
                    );
                })}
                <button
                    disabled={l.calendar.length >= 16}
                    onClick={() => update({ calendar: [...l.calendar, calendarEvent()] })}
                >
                    Add event
                </button>
            </details>
            <details className="panel stack">
                <summary>Residents and reputation · {l.residents.length}</summary>
                <div className="fields">
                    {control('disguise', 'Allow disguises')}
                    {control('rumors', 'Spread rumors')}
                    {control('minimum_trust', 'Trust needed for dialogue', [-32768, 32767])}
                    {control('max_fear', 'Fear tolerated', [0, 65535])}
                    {control('faction_weight', 'Faction hostility blocks dialogue')}
                    {control('rumor_hours', 'Hours before faction hears news', [0, 168])}
                    {control('forgiveness_days', 'Days per point of forgiveness (0 keeps grudges)', [0, 365])}
                </div>
                <p>
                    Home and work use the map’s tile numbers, 0 to 191. Use matching faction names to connect witnesses.
                </p>
                {l.residents.map((r, i) => {
                    const edit = (patch: Partial<Resident>) =>
                        update({ residents: l.residents.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
                    const row = controls({ ...r, dialogue: r.dialogue ?? false, hostile: r.hostile ?? false }, edit);
                    return (
                        <div className="panel fields" key={i}>
                            {row('name', 'Name')}
                            {row('faction', 'Faction')}
                            {row('greeting', 'Greeting')}
                            {region(r.region, (region) => edit({ region }))}
                            {row('home', 'Home', [0, 191])}
                            {row('work', 'Work or food source', [0, 191])}
                            <label>
                                Routine
                                <select
                                    value={r.routine}
                                    onChange={(e) => edit({ routine: e.target.value as Resident['routine'] })}
                                >
                                    {['Day', 'Night', 'Patrol', 'Forage'].map((s) => (
                                        <option key={s}>{s}</option>
                                    ))}
                                </select>
                            </label>
                            {row('sight', 'Witness range', [0, 24])}
                            {row('important', 'Keep fully active')}
                            {row('dialogue', 'Allow personal AI dialogue')}
                            {row('hostile', 'Allow combat')}
                            {l.errands.some((e) => e.loss?.resident === i) && (
                                <p>Remove quest dependencies before deleting this resident.</p>
                            )}
                            <button
                                disabled={l.errands.some((e) => e.loss?.resident === i)}
                                onClick={() =>
                                    update({
                                        residents: l.residents.filter((_, n) => n !== i),
                                        errands: l.errands.map((e) =>
                                            e.loss && e.loss.resident > i
                                                ? { ...e, loss: { ...e.loss, resident: e.loss.resident - 1 } }
                                                : e,
                                        ),
                                    })
                                }
                            >
                                Remove resident
                            </button>
                        </div>
                    );
                })}
                <button
                    disabled={l.residents.length >= 32}
                    onClick={() => update({ residents: [...l.residents, resident()] })}
                >
                    Add resident
                </button>
            </details>
            <details className="panel stack">
                <summary>Side quests and personal arcs · {l.errands.length}</summary>
                {l.errands.map((r, i) => {
                    const edit = (patch: Partial<Errand>) =>
                        update({ errands: l.errands.map((x, n) => (n === i ? { ...x, ...patch } : x)) });
                    const row = controls(r, edit);
                    const loss = r.loss;
                    return (
                        <div key={i} className="panel fields">
                            {row('title', 'Quest title')}
                            {region(r.region, (region) => edit({ region }))}
                            {row('shared', 'Shared progress')}
                            <label>
                                Unlock after
                                <select
                                    value={r.requires?.join('/') ?? ''}
                                    onChange={(e) =>
                                        edit({
                                            requires: e.target.value
                                                ? (e.target.value.split('/').map(Number) as [number, number])
                                                : null,
                                        })
                                    }
                                >
                                    <option value="">Always available</option>
                                    {bp.chapters?.flatMap((c, n) =>
                                        c.choices.map((opt, j) => (
                                            <option key={n + '/' + j} value={n + '/' + j}>
                                                {bp.regions[n]?.name} · {opt.label}
                                            </option>
                                        )),
                                    )}
                                </select>
                            </label>
                            {(['first', 'final_step'] as const).map((key) => (
                                <label key={key}>
                                    {key === 'first' ? 'First step' : 'Final step'}
                                    <select value={r[key]} onChange={(e) => edit({ [key]: e.target.value })}>
                                        {triggers.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                            ))}
                            <label>
                                Requires living resident
                                <select
                                    value={loss?.resident ?? ''}
                                    onChange={(e) =>
                                        edit({
                                            loss:
                                                e.target.value === ''
                                                    ? null
                                                    : {
                                                          resident: +e.target.value,
                                                          alternative: null,
                                                          outcome: 'The quest can no longer be completed.',
                                                      },
                                        })
                                    }
                                >
                                    <option value="">No dependency</option>
                                    {l.residents.map((person, n) => (
                                        <option key={n} value={n}>
                                            {person.name} · {bp.regions[person.region]?.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {loss && (
                                <>
                                    <label>
                                        After their loss
                                        <select
                                            value={loss.alternative ?? ''}
                                            onChange={(e) =>
                                                edit({
                                                    loss: {
                                                        ...loss,
                                                        alternative: (e.target.value as Errand['first']) || null,
                                                    },
                                                })
                                            }
                                        >
                                            <option value="">Fail the quest</option>
                                            {triggers.map((t) => (
                                                <option key={t} value={t}>
                                                    Finish with {t}
                                                </option>
                                            ))}
                                        </select>
                                    </label>
                                    <label>
                                        Alternate outcome
                                        <input
                                            maxLength={300}
                                            value={loss.outcome}
                                            onChange={(e) => edit({ loss: { ...loss, outcome: e.target.value } })}
                                        />
                                    </label>
                                </>
                            )}
                            {row('ending', 'Ending')}
                            {row('reward', 'XP', [0, 255])}
                            <button onClick={() => update({ errands: l.errands.filter((_, n) => n !== i) })}>
                                Remove quest
                            </button>
                        </div>
                    );
                })}
                <button disabled={l.errands.length >= 24} onClick={() => update({ errands: [...l.errands, errand()] })}>
                    Add quest
                </button>
            </details>
            <details className="panel stack">
                <summary>Communication</summary>
                <div className="fields">
                    {lists('languages', 'Languages by class, comma separated')}
                    {control('allow_local', 'Local speech')}
                    {control('allow_direct', 'Direct speech')}
                    {control('allow_party', 'Party speech')}
                    {control('ooc', 'Out of character')}
                    {control('radio', 'Radios')}
                    {control('telepathy', 'Party telepathy')}
                    {control('letters', 'Letters')}
                    {control('letter_minutes', 'Delivery in world minutes', [0, 10080])}
                    {control('whisper', 'Whisper range', [0, 32])}
                    {control('shout', 'Shout range (0 doubles hearing)', [0, 64])}
                </div>
            </details>
            <details className="panel stack">
                <summary>Camp and travel</summary>
                <div className="fields">
                    {control('rest_offline', 'Rest while offline')}
                    {control('rest_cost', 'Rest supplies', [0, 255])}
                    {control('slots', 'Simultaneous activities', [1, 3])}
                    {control('expedition_skip', 'Unanimous party time skip')}
                </div>
                {(['training', 'travel', 'craft', 'research'] as const).map((key) => {
                    const row = controls(l[key], (patch: Partial<Activity>) =>
                        update({ [key]: { ...l[key], ...patch } }),
                    );
                    return (
                        <div key={key}>
                            <h3>{key}</h3>
                            <div className="fields">
                                {row('enabled', 'Enabled')}
                                {row('minutes', 'World minutes', [
                                    key === 'training' || key === 'travel' ? 0 : 1,
                                    10080,
                                ])}
                                {row('cost', 'Supplies', [0, 255])}
                                {row('offline', 'Continue offline')}
                                {row('interrupt', 'Interrupt on movement')}
                            </div>
                        </div>
                    );
                })}
            </details>
        </div>
    );
}

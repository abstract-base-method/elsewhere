import { MixPanel } from './MixPanel';
import { readBlueprint } from './mixing';
import { TerrainTools } from './Drafts';
import { AdventureEditor } from './AdventureEditor';
import { CharacterEditor } from './CharacterEditor';
import { LivingEditor } from './LivingEditor';
import { DiceFields } from './Dice';
import { Chapters } from './Chapters';
import { Prompt } from './Story';
import { useState, type FormEvent } from 'react';
import { ArrowLeft, Download, Plus, Trash2 } from 'lucide-react';
import { request } from '../connection';
import {
    checks,
    conditions,
    recipients,
    effects,
    generate,
    preset,
    rule,
    start,
    themes,
    tiles,
    titles,
    triggers,
    type Blueprint,
    type Settings,
    type Rule,
    type Tile,
} from './world';
import { TacticsEditor } from './Tactics';
import { Grid } from './Grid';
const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export function download(blueprint: Blueprint) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'elsewhere-world.json';
    link.click();
    URL.revokeObjectURL(url);
}
export function Builder({ initial }: { initial?: Blueprint }) {
    const [bp, set] = useState(() => initial ?? preset(0, seed())),
        [title, setTitle] = useState(initial ? 'New expedition' : titles[0]),
        [page, show] = useState('Setting'),
        [error, fail] = useState(''),
        [busy, wait] = useState(false);
    const [area, select] = useState(0),
        [height, level] = useState(-1),
        [brush, paint] = useState<Tile>('Grove');
    const region = bp.regions[area];
    const locks = region.locked ?? [];
    const change = (value: Partial<Blueprint>) => set({ ...bp, ...value });
    const option = (settings: Partial<Settings>) => change({ settings: { ...bp.settings, ...settings } });
    const updateRule = (i: number, value: Partial<Rule>) =>
        change({ rules: bp.rules.map((r, n) => (i === n ? { ...r, ...value } : r)) });
    const updateRegion = (changes: Partial<typeof region>) =>
        change({ regions: bp.regions.map((r, i) => (area === i ? { ...region, ...changes } : r)) });
    function load(world: Blueprint) {
        set(world);
        select(0);
        fail('');
    }
    async function publish(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        wait(true);
        const fields = Object.fromEntries(new FormData(e.currentTarget));
        try {
            const id = await request<number>('/games', {
                ...fields,
                title,
                capacity: Number(fields.capacity),
                allowlist: fields.allowlist === 'on',
                blueprint: bp,
            });
            location.assign('/atlas?game=' + id);
        } catch (err) {
            fail(String(err));
            wait(false);
        }
    }
    return (
        <div className="stack">
            <a href="/atlas" className="quiet">
                <ArrowLeft />
                Return to atlas
            </a>
            <div className="row wrap">
                <h1>World builder</h1>
                <button className="outline" onClick={() => download(bp)}>
                    <Download />
                    Export
                </button>
            </div>
            <div className="bar">
                {[
                    'Setting',
                    'Mix',
                    'Map',
                    'Chapters',
                    'Encounters',
                    'Characters',
                    'Society',
                    'Mechanics',
                    'Rules',
                    'Publish',
                ].map((tab) => (
                    <button key={tab} className={page === tab ? 'selected' : ''} onClick={() => show(tab)}>
                        {tab}
                    </button>
                ))}
            </div>
            {error && <p role="alert">{error}</p>}
            {page === 'Mix' && <MixPanel current={bp} apply={load} />}
            {page === 'Characters' && <CharacterEditor bp={bp} change={change} />}
            {page === 'Setting' && (
                <>
                    <div className="cards">
                        {themes.map((theme, i) => (
                            <button
                                key={theme}
                                className={'feature art art' + i + (bp.theme === i ? ' chosen' : '')}
                                onClick={() => {
                                    load(preset(i, seed()));
                                    setTitle(titles[i]);
                                }}
                            >
                                {theme}
                            </button>
                        ))}
                    </div>
                    <div className="row wrap">
                        <button
                            className="outline"
                            onClick={() => {
                                load(preset(bp.theme, seed(), true));
                                setTitle('Untitled expedition');
                            }}
                        >
                            <Plus />
                            Start blank
                        </button>
                        <label>
                            Import a world file
                            <input
                                type="file"
                                accept=".json"
                                onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    try {
                                        load(
                                            await readBlueprint(file, (blueprint) =>
                                                request<Blueprint>('/blueprints', { blueprint }),
                                            ),
                                        );
                                    } catch {
                                        fail('Choose a valid Elsewhere world file.');
                                    }
                                }}
                            />
                        </label>
                    </div>
                    <Prompt purpose="Builder" accept={(intro) => change({ intro })} />
                    <div className="fields">
                        <label>
                            World name
                            <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} />
                        </label>
                        <label>
                            Character classes, comma separated
                            <input
                                value={bp.classes.join(',')}
                                onChange={(e) => {
                                    const classes = e.target.value.split(',');
                                    const roster = bp.roster;
                                    if (!roster || roster.classless) change({ classes });
                                    else
                                        change({
                                            classes,
                                            roster: {
                                                ...roster,
                                                presets: roster.presets.map((h) => ({
                                                    ...h,
                                                    class: classes[bp.classes.indexOf(h.class)] ?? classes[0],
                                                })),
                                                talents: roster.talents.map((t) => ({
                                                    ...t,
                                                    class:
                                                        t.class !== null && t.class >= classes.length ? null : t.class,
                                                })),
                                            },
                                        });
                                }}
                            />
                        </label>
                        {(['intro', 'objective', 'guide', 'enemy'] as const).map((key) => (
                            <label key={key}>
                                {
                                    {
                                        intro: 'Opening journal entry',
                                        objective: 'Objective',
                                        enemy: 'Enemy name',
                                        guide: 'Guide dialogue',
                                    }[key]
                                }
                                <textarea value={bp[key]} onChange={(e) => change({ [key]: e.target.value })} />
                            </label>
                        ))}
                    </div>
                </>
            )}
            {page === 'Map' && (
                <div className="columns">
                    <Grid
                        theme={bp.theme}
                        cells={region.tiles}
                        heights={region.elevation}
                        marked={locks}
                        select={(i) => {
                            if (height >= 0) {
                                updateRegion({
                                    elevation: region.tiles.map((_, j) =>
                                        j === i ? height : (region.elevation?.[j] ?? 0),
                                    ),
                                });
                                return;
                            }
                            if (i === start) return;
                            updateRegion({
                                tiles: region.tiles.map((t, j) => (i === j ? brush : t)),
                                locked: [...new Set([...locks, i])],
                            });
                        }}
                    />
                    <div className="panel stack">
                        <label>
                            Region
                            <select
                                value={area}
                                onChange={(e) => {
                                    select(Number(e.target.value));
                                }}
                            >
                                {bp.regions.map((r, i) => (
                                    <option key={i} value={i}>
                                        {r.name}
                                    </option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Name
                            <input value={region.name} onChange={(e) => updateRegion({ name: e.target.value })} />
                        </label>
                        <button
                            className="outline"
                            disabled={bp.regions.length >= 8}
                            onClick={() => {
                                change({
                                    regions: [...bp.regions, generate(bp.seed + bp.regions.length, 'New region')],
                                });
                                select(bp.regions.length);
                            }}
                        >
                            Add region
                        </button>
                        <div className="bar">
                            <label>
                                Height brush
                                <select value={height} onChange={(e) => level(Number(e.target.value))}>
                                    <option value={-1}>Paint terrain</option>
                                    {[0, 1, 2, 3, 4].map((h) => (
                                        <option value={h} key={h}>
                                            Level {h}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            {tiles.map((t) => (
                                <button
                                    key={t}
                                    className={t === brush ? 'selected' : ''}
                                    onClick={() => {
                                        level(-1);
                                        paint(t);
                                    }}
                                >
                                    {t}
                                </button>
                            ))}
                        </div>
                        <p>
                            Painted cells stay locked during regeneration until you unlock them. The starting camp is
                            fixed.
                        </p>
                        <label>
                            Terrain generation
                            <select
                                value={region.generation ?? 'Authored'}
                                onChange={(e) =>
                                    updateRegion({ generation: e.target.value as typeof region.generation })
                                }
                            >
                                <option value="Authored">Use the painted map</option>
                                <option value="OnArrival">Generate unlocked tiles on arrival</option>
                                <option value="Layered">Add detail to floors on arrival</option>
                            </select>
                        </label>
                        <label>
                            Generation seed
                            <input
                                type="number"
                                min={0}
                                value={bp.seed}
                                onChange={(e) => change({ seed: Number(e.target.value) >>> 0 })}
                            />
                        </label>
                        <TerrainTools
                            key={area}
                            theme={bp.theme}
                            region={region}
                            seed={bp.seed + area}
                            update={updateRegion}
                        />
                    </div>
                </div>
            )}
            {page === 'Encounters' && <AdventureEditor bp={bp} change={(adventure) => option({ adventure })} />}
            {page === 'Chapters' && <Chapters bp={bp} change={change} />}
            {page === 'Society' && <LivingEditor bp={bp} change={(living) => option({ living })} />}
            {page === 'Mechanics' && (
                <div className="fields panel">
                    <TacticsEditor value={bp.settings.tactics} update={(tactics) => option({ tactics })} />
                    {Object.entries(bp.settings).map(([k, value]) => {
                        if (typeof value === 'object') return null;
                        const choices: Record<string, readonly string[]> = {
                            check: checks,
                            persistence: ['Session', 'Continuous', 'Hybrid'],
                            death: ['Revive', 'Permanent', 'Respawn', 'Transform'],
                            weather: ['Clear', 'Fog', 'Rain'],
                        };
                        const update = (next: string | boolean | number) => option({ [k]: next });
                        return (
                            <label key={k} className="setting">
                                {k.replaceAll('_', ' ')}
                                {choices[k] ? (
                                    <select value={String(value)} onChange={(e) => update(e.target.value)}>
                                        {choices[k].map((v) => (
                                            <option key={v}>{v}</option>
                                        ))}
                                    </select>
                                ) : typeof value === 'boolean' ? (
                                    <input type="checkbox" checked={value} onChange={(e) => update(e.target.checked)} />
                                ) : (
                                    <input
                                        type="number"
                                        min={0}
                                        value={String(value)}
                                        onChange={(e) => update(Number(e.target.value))}
                                    />
                                )}
                            </label>
                        );
                    })}
                    <DiceFields
                        check={bp.settings.check}
                        rules={bp.settings.dice}
                        change={(dice) => option({ dice })}
                    />
                </div>
            )}
            {page === 'Rules' && (
                <>
                    <p>
                        Set a delay in world minutes or use zero for an immediate effect. Conditions are checked when
                        the effect is due.
                    </p>
                    {bp.rules.map((r, i) => (
                        <div className="panel stack" key={i}>
                            <div className="row wrap">
                                <label>
                                    When
                                    <select
                                        value={r.when}
                                        onChange={(e) => updateRule(i, { when: e.target.value as Rule['when'] })}
                                    >
                                        {triggers.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Minimum level
                                    <input
                                        type="number"
                                        min={1}
                                        max={bp.roster?.level_cap ?? 10}
                                        value={r.min_level}
                                        onChange={(e) => updateRule(i, { min_level: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Chance %
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        value={r.chance}
                                        onChange={(e) => updateRule(i, { chance: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Then
                                    <select
                                        value={r.effect}
                                        onChange={(e) => updateRule(i, { effect: e.target.value as Rule['effect'] })}
                                    >
                                        {effects.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Amount
                                    <input
                                        type="number"
                                        value={r.amount}
                                        onChange={(e) => updateRule(i, { amount: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Delay in minutes
                                    <input
                                        type="number"
                                        min={0}
                                        max={10080}
                                        value={r.delay_minutes ?? 0}
                                        onChange={(e) => updateRule(i, { delay_minutes: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Condition
                                    <select
                                        value={r.condition ?? 'Always'}
                                        onChange={(e) =>
                                            updateRule(i, { condition: e.target.value as Rule['condition'] })
                                        }
                                    >
                                        {conditions.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                {r.effect === 'Broadcast' && (
                                    <label>
                                        Journal recipients
                                        <select
                                            value={r.recipients ?? 'World'}
                                            onChange={(e) =>
                                                updateRule(i, { recipients: e.target.value as Rule['recipients'] })
                                            }
                                        >
                                            {recipients.map((t) => (
                                                <option key={t}>{t}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                <button
                                    aria-label="Delete rule"
                                    onClick={() => change({ rules: bp.rules.filter((_, j) => i !== j) })}
                                >
                                    <Trash2 />
                                </button>
                            </div>
                            <label>
                                Journal text
                                <input
                                    maxLength={300}
                                    value={r.text}
                                    onChange={(e) => updateRule(i, { text: e.target.value })}
                                />
                            </label>
                        </div>
                    ))}
                    <button className="outline" onClick={() => change({ rules: [...bp.rules, rule()] })}>
                        <Plus />
                        Add rule
                    </button>
                </>
            )}
            {page === 'Publish' && (
                <form onSubmit={publish} className="panel stack">
                    <h2>{title}</h2>
                    <p>
                        {themes[bp.theme]} · {bp.regions.length} regions · {bp.rules.length} rules
                    </p>
                    <div className="fields">
                        <label>
                            Access
                            <select name="visibility">
                                {['Private', 'Public', 'Unlisted', 'Request'].map((mode) => (
                                    <option key={mode}>{mode}</option>
                                ))}
                            </select>
                        </label>
                        <label>
                            Maximum players (0 for unlimited)
                            <input type="number" name="capacity" defaultValue={0} min={0} required />
                        </label>
                        <label>
                            Optional password
                            <input type="password" name="passcode" autoComplete="new-password" />
                        </label>
                        <label>
                            Require a game invitation, even for listed worlds
                            <input type="checkbox" name="allowlist" />
                        </label>
                        <label>
                            Admission questions (up to five, one per line)
                            <textarea name="question" maxLength={180} rows={3} />
                        </label>
                    </div>
                    <button disabled={busy} className="primary">
                        Create world
                    </button>
                </form>
            )}
        </div>
    );
}

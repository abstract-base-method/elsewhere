import { useState } from 'react';
import {
    emptyOrigin,
    exportIdentity,
    type Build,
    type Hero,
    type CharacterAction,
    type Entry,
    type RosterFrame,
    type RosterOrder,
    type Directive,
} from './characters';
import { OriginFields } from './CharacterEditor';
import { skills } from './Chapters';
import { width } from './world';

type Act = (action: CharacterAction) => void;

export function CharacterEntry({
    frame,
    act,
    account,
    additional = false,
}: {
    frame: RosterFrame;
    act: Act;
    account: string;
    additional?: boolean;
}) {
    const { rules, assigned } = frame.roster;
    const [character, name] = useState(additional ? '' : account);
    const [role, setRole] = useState(0);
    const [index, select] = useState(rules.creation === 'Free' ? -1 : 0);
    const [origin, change] = useState(emptyOrigin);
    const [companion, follow] = useState(false);
    const [error, fail] = useState('');
    const required = additional ? null : assigned;
    const choice = required ?? index;
    const preset = rules.presets[choice];
    if (required === null && rules.creation === 'Assigned')
        return <p role="status">Your host must assign a preset before you enter. Refresh when ready.</p>;
    const send = (entry: Entry) => {
        if (additional) act({ company: { task: 'Recruit', ...entry, companion } });
        else act(entry);
    };
    async function read(file: File) {
        try {
            if (file.size > 8192) throw Error();
            const parsed = JSON.parse(await file.text()) as { mode?: string; theme?: number; hero?: Hero };
            if (parsed.mode !== 'Import' || parsed.theme !== frame.theme || !parsed.hero) throw Error();
            fail('');
            send({ character: account, class: 0, profile: { mode: 'Import', theme: parsed.theme, hero: parsed.hero } });
        } catch {
            fail('Choose a character exported from this setting.');
        }
    }
    return (
        <div className="stack">
            {required !== null ? (
                <p>Assigned character · {preset.name}</p>
            ) : (
                frame.customize &&
                rules.presets.length > 0 && (
                    <label>
                        Starting character
                        <select value={choice} onChange={(e) => select(Number(e.target.value))}>
                            {rules.creation === 'Free' && <option value={-1}>Create my own</option>}
                            {rules.presets.map((h, i) => (
                                <option key={i} value={i}>
                                    {h.name} · {h.class}
                                </option>
                            ))}
                        </select>
                    </label>
                )
            )}
            {preset ? (
                <p>
                    {[preset.class, preset.origin.species, preset.origin.background, preset.origin.trait_name]
                        .filter(Boolean)
                        .join(' · ')}
                </p>
            ) : (
                <>
                    <label>
                        Character name
                        <input
                            name="character"
                            required
                            maxLength={48}
                            value={character}
                            onChange={(e) => name(e.target.value)}
                            disabled={!frame.customize}
                        />
                    </label>
                    {!rules.classless && (
                        <label>
                            Class
                            <select
                                name="class"
                                value={role}
                                disabled={!frame.customize}
                                onChange={(e) => setRole(Number(e.target.value))}
                            >
                                {frame.classes.map((c, i) => (
                                    <option key={i} value={i}>
                                        {c}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {frame.customize &&
                        rules.species.length + rules.backgrounds.length + rules.traits.length + rules.points > 0 && (
                            <details>
                                <summary>Origin and attributes</summary>
                                <div className="stack">
                                    <OriginFields rules={rules} origin={origin} change={change} />
                                </div>
                            </details>
                        )}
                </>
            )}
            {additional && rules.companions && rules.simultaneous && (
                <label>
                    <span>
                        <input type="checkbox" checked={companion} onChange={(e) => follow(e.target.checked)} /> Follow
                        as companion
                    </span>
                </label>
            )}
            <button
                type="button"
                className="primary"
                disabled={!preset && !character.trim()}
                onClick={() =>
                    send({
                        character: preset?.name ?? character,
                        class: role,
                        profile: preset ? { mode: 'Preset', index: choice } : { mode: 'Custom', origin },
                    })
                }
            >
                {additional ? 'Recruit at camp' : 'Enter world'}
            </button>
            {frame.customize && rules.imports && required === null && rules.creation === 'Free' && (
                <details>
                    <summary>Import a character</summary>
                    <label>
                        Import and enter with a compatible identity
                        <input
                            type="file"
                            accept=".json"
                            onChange={(e) => {
                                const file = e.currentTarget.files?.[0];
                                if (file) void read(file);
                                e.currentTarget.value = '';
                            }}
                        />
                    </label>
                </details>
            )}
            {error && <p role="alert">{error}</p>}
        </div>
    );
}

function save(theme: number, actor: { name: string; class: string; build: Build }) {
    const url = URL.createObjectURL(
        new Blob([JSON.stringify(exportIdentity(theme, actor))], { type: 'application/json' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = 'elsewhere-character.json';
    link.click();
    URL.revokeObjectURL(url);
}

export function Roster({
    frame,
    act,
    actor,
    account,
    others,
    regions,
}: {
    frame: RosterFrame;
    act: Act;
    actor: { name: string; class: string; build: Build };
    account: string;
    others: { primary?: boolean; name: string; id: number }[];
    regions: string[];
}) {
    const { rules, heroes } = frame.roster;
    const order = (company: RosterOrder) => act({ company });
    const mine = heroes.filter((h) => h.mine);
    const active = mine.find((h) => h.id === frame.focus);
    return (
        <div className="stack">
            <h3>
                Roster · {mine.length} / {rules.slots}
            </h3>
            {!rules.simultaneous && <p>Switch at camp. Your other travelers remain there.</p>}
            {heroes.map((hero) => {
                const direct = (directive: Directive) => order({ task: 'Direct', actor: hero.id, order: directive });
                return (
                    <section key={hero.id} className="stack border-t border-white/15 pt-3">
                        <div className="row wrap">
                            <strong>
                                {hero.name}
                                {!hero.mine ? ' · Shared' : hero.companion ? ' · Companion' : ''}
                            </strong>
                            {frame.focus !== hero.id && (
                                <button className="outline" onClick={() => order({ task: 'Focus', actor: hero.id })}>
                                    Control
                                </button>
                            )}
                        </div>
                        <p>
                            {regions[hero.region]} · {hero.hp} HP
                        </p>
                        {rules.simultaneous && hero.mine && hero.id !== frame.focus && hero.hp > 0 && (
                            <div className="bar">
                                {hero.fighting ? (
                                    (['Strike', 'Defend', 'Flee'] as const).map((kind) => (
                                        <button key={kind} onClick={() => direct({ kind })}>
                                            {kind}
                                        </button>
                                    ))
                                ) : (
                                    <>
                                        {([-1, -width, width, 1] as const).map((step, i) => (
                                            <button
                                                key={step}
                                                aria-label={
                                                    'Move ' + hero.name + ' ' + ['west', 'north', 'south', 'east'][i]
                                                }
                                                onClick={() => direct({ kind: 'Move', to: hero.at + step })}
                                            >
                                                {['←', '↑', '↓', '→'][i]}
                                            </button>
                                        ))}
                                        <button onClick={() => direct({ kind: 'Treat' })}>Treat</button>
                                    </>
                                )}
                            </div>
                        )}
                        {hero.mine && hero.shared && (
                            <button
                                className="outline"
                                onClick={() => order({ task: 'Share', actor: hero.id, target: null })}
                            >
                                Revoke shared control
                            </button>
                        )}
                    </section>
                );
            })}
            {active && rules.sharing && !active.shared && (
                <details>
                    <summary>Share control of {actor.name}</summary>
                    <p>
                        Grant a nearby player access to the full character sheet, journal, map memory and actions. You
                        retain control and can revoke this at any time.
                    </p>
                    <div className="bar">
                        {others
                            .filter((o) => o.primary && !mine.some((h) => h.id === o.id))
                            .map((other) => (
                                <button
                                    key={other.id}
                                    onClick={() => {
                                        if (
                                            confirm(
                                                'Grant ' +
                                                    other.name +
                                                    ' control of ' +
                                                    actor.name +
                                                    ' and access to their journal?',
                                            )
                                        )
                                            order({ task: 'Share', actor: frame.focus, target: other.id });
                                    }}
                                >
                                    Grant to {other.name}
                                </button>
                            ))}
                    </div>
                </details>
            )}
            {active && frame.customize && mine.length < rules.slots && rules.creation !== 'Assigned' && (
                <details>
                    <summary>Add character</summary>
                    <CharacterEntry frame={frame} act={act} account={account} additional />
                </details>
            )}
            {active && rules.imports && !actor.build.transformed && (
                <button className="outline" onClick={() => save(frame.theme, actor)}>
                    Export identity
                </button>
            )}
        </div>
    );
}

export function Advancement({ frame, act, build }: { frame: RosterFrame; act: Act; build: Build }) {
    const { rules } = frame.roster;
    const { origin } = build;
    return (
        <>
            <h3>Identity</h3>
            <p>{[origin.species, origin.background, origin.trait_name].filter(Boolean).join(' · ') || 'Traveler'}</p>
            {build.wounds > 0 && <p>Wounds · −{build.wounds} to checks</p>}
            {rules.points > 0 && <p>{skills.map((s, i) => s + ' +' + origin.attributes[i]).join(' · ')}</p>}
            {build.items.length > 0 && (
                <>
                    <h3>Pack</h3>
                    {build.items.map((id, i) => (
                        <button className="outline" key={i} onClick={() => act({ kind: 'Consume', slot: i })}>
                            Use {rules.items[id].name} · {rules.items[id].effect}
                        </button>
                    ))}
                </>
            )}
            {rules.talents.length > 0 && (
                <>
                    <h3>Talents</h3>
                    {rules.talents.map((t, i) => (
                        <div className="stack" key={i}>
                            <strong>
                                {t.name} · {t.skill} +1
                            </strong>
                            {build.talents.includes(i) ? (
                                <p>Learned</p>
                            ) : (
                                <>
                                    <p>
                                        Lv {t.level}
                                        {t.class !== null ? ' · ' + frame.classes[t.class] : ''}
                                        {t.prerequisite !== null
                                            ? ' · Requires ' + rules.talents[t.prerequisite].name
                                            : ''}
                                    </p>
                                    <button className="outline" onClick={() => act({ kind: 'Learn', talent: i })}>
                                        Learn at camp · {t.cost} supplies
                                    </button>
                                </>
                            )}
                        </div>
                    ))}
                </>
            )}
        </>
    );
}

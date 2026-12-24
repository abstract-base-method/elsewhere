import { Swords, Zap, Route } from 'lucide-react';
import { EditorList, EditorSections } from './EditorSections';
import { skills } from './Chapters';
import {
    ability,
    attacks,
    blankAdventure,
    enemy,
    techniques,
    type Ability,
    type Adventure,
    type Enemy,
    type Entrance,
    type Passage,
} from './adventure';
import { start, type Blueprint } from './world';

function NumberField({
    label,
    value,
    min = 0,
    max,
    change,
}: {
    label: string;
    value: number;
    min?: number;
    max: number;
    change: (n: number) => void;
}) {
    return (
        <label>
            {label}
            <input type="number" min={min} max={max} value={value} onChange={(e) => change(Number(e.target.value))} />
        </label>
    );
}
function Reference({
    label,
    value,
    entries,
    change,
}: {
    label: string;
    value: number | null;
    entries: string[];
    change: (value: number | null) => void;
}) {
    return (
        <label>
            {label}
            <select value={value ?? ''} onChange={(e) => change(e.target.value === '' ? null : Number(e.target.value))}>
                <option value="">None</option>
                {entries.map((name, i) => (
                    <option key={i} value={i}>
                        {name}
                    </option>
                ))}
            </select>
        </label>
    );
}
function Endpoint({
    bp,
    label,
    point,
    change,
}: {
    bp: Blueprint;
    label: string;
    point: Entrance;
    change: (point: Entrance) => void;
}) {
    return (
        <>
            <label>
                {label} region
                <select value={point.region} onChange={(e) => change({ region: Number(e.target.value), at: start })}>
                    {bp.regions.map((r, i) => (
                        <option key={i} value={i}>
                            {r.name}
                        </option>
                    ))}
                </select>
            </label>
            <label>
                {label} landmark
                <select value={point.at} onChange={(e) => change({ ...point, at: Number(e.target.value) })}>
                    {bp.regions[point.region]?.tiles.map(
                        (t, i) =>
                            (t === 'Exit' || t === 'Camp') && (
                                <option key={i} value={i}>
                                    {t} · tile {i}
                                </option>
                            ),
                    )}
                </select>
            </label>
        </>
    );
}

export function AdventureEditor({ bp, change }: { bp: Blueprint; change: (value: Adventure) => void }) {
    const rules = bp.settings.adventure ?? blankAdventure();
    const { adversaries, abilities, passages } = rules;
    const update = (patch: Partial<Adventure>) => change({ ...rules, ...patch });
    return (
        <EditorSections
            sections={[
                {
                    name: 'Enemies',
                    icon: Swords,
                    count: adversaries.length,
                    content: (
                        <>
                            <p>
                                Place guards and gates on the map. A tile-specific enemy takes priority over a region
                                default. Other regions use {bp.enemy || 'the world enemy'}.
                            </p>
                            <EditorList
                                entries={adversaries}
                                name="enemy"
                                describe={(foe) => foe.name + ' · ' + bp.regions[foe.region].name}
                                limit={48}
                                add={() => update({ adversaries: [...adversaries, enemy(0)] })}
                            >
                                {(foe, index) => {
                                    const edit = (patch: Partial<Enemy>) =>
                                        update({
                                            adversaries: adversaries.map((e, i) =>
                                                i === index ? { ...e, ...patch } : e,
                                            ),
                                        });
                                    return (
                                        <article key={index} className="panel stack">
                                            <div className="fields">
                                                <label>
                                                    Name
                                                    <input
                                                        maxLength={64}
                                                        value={foe.name}
                                                        onChange={(e) => edit({ name: e.target.value })}
                                                    />
                                                </label>
                                                <label>
                                                    Region
                                                    <select
                                                        value={foe.region}
                                                        onChange={(e) =>
                                                            edit({ region: Number(e.target.value), at: null })
                                                        }
                                                    >
                                                        {bp.regions.map((r, i) => (
                                                            <option key={i} value={i}>
                                                                {r.name}
                                                            </option>
                                                        ))}
                                                    </select>
                                                </label>
                                                <label>
                                                    Placement
                                                    <select
                                                        value={foe.at ?? ''}
                                                        onChange={(e) =>
                                                            edit({
                                                                at:
                                                                    e.target.value === ''
                                                                        ? null
                                                                        : Number(e.target.value),
                                                            })
                                                        }
                                                    >
                                                        <option value="">Region default</option>
                                                        {bp.regions[foe.region]?.tiles.map(
                                                            (t, i) =>
                                                                (t === 'Guard' || t === 'Gate') && (
                                                                    <option key={i} value={i}>
                                                                        {t} · tile {i}
                                                                    </option>
                                                                ),
                                                        )}
                                                    </select>
                                                </label>
                                                <NumberField
                                                    label="Health"
                                                    value={foe.health}
                                                    min={1}
                                                    max={500}
                                                    change={(health) => edit({ health })}
                                                />
                                                <label>
                                                    Counterattack
                                                    <input
                                                        maxLength={64}
                                                        value={foe.attack}
                                                        onChange={(e) => edit({ attack: e.target.value })}
                                                    />
                                                </label>
                                                <label>
                                                    Attack effect
                                                    <select
                                                        value={foe.effect}
                                                        onChange={(e) =>
                                                            edit({ effect: e.target.value as Enemy['effect'] })
                                                        }
                                                    >
                                                        {attacks.map((a) => (
                                                            <option key={a}>{a}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                                <NumberField
                                                    label="Damage"
                                                    value={foe.damage}
                                                    min={1}
                                                    max={20}
                                                    change={(damage) => edit({ damage })}
                                                />
                                                <NumberField
                                                    label="Victory XP"
                                                    value={foe.experience}
                                                    max={1000}
                                                    change={(experience) => edit({ experience })}
                                                />
                                                <NumberField
                                                    label="Supply reward"
                                                    value={foe.supplies}
                                                    max={100}
                                                    change={(supplies) => edit({ supplies })}
                                                />
                                                <Reference
                                                    label="Item reward"
                                                    value={foe.item}
                                                    entries={bp.roster?.items.map((t) => t.name) ?? []}
                                                    change={(item) => edit({ item })}
                                                />
                                            </div>
                                            <button
                                                className="editor-remove"
                                                onClick={() =>
                                                    update({ adversaries: adversaries.filter((_, i) => i !== index) })
                                                }
                                            >
                                                Remove enemy
                                            </button>
                                        </article>
                                    );
                                }}
                            </EditorList>
                        </>
                    ),
                },
                {
                    name: 'Abilities',
                    icon: Zap,
                    count: abilities.length,
                    content: (
                        <>
                            <p>
                                Each ability spends supplies and takes a turn. Pick a skill for the check. Add a class
                                or a learned talent to restrict who can use it.
                            </p>
                            <EditorList
                                entries={abilities}
                                name="ability"
                                describe={(move) => move.name + ' · ' + move.skill + ' · Level ' + move.level}
                                limit={24}
                                add={() => update({ abilities: [...abilities, ability()] })}
                            >
                                {(move, index) => {
                                    const edit = (patch: Partial<Ability>) =>
                                        update({
                                            abilities: abilities.map((a, i) => (i === index ? { ...a, ...patch } : a)),
                                        });
                                    return (
                                        <article className="panel stack" key={index}>
                                            <div className="fields">
                                                <label>
                                                    Name
                                                    <input
                                                        maxLength={64}
                                                        value={move.name}
                                                        onChange={(e) => edit({ name: e.target.value })}
                                                    />
                                                </label>
                                                <label>
                                                    Technique
                                                    <select
                                                        value={move.effect}
                                                        onChange={(e) =>
                                                            edit({ effect: e.target.value as Ability['effect'] })
                                                        }
                                                    >
                                                        {techniques.map((t) => (
                                                            <option key={t}>{t}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                                <label>
                                                    Skill
                                                    <select
                                                        value={move.skill}
                                                        onChange={(e) =>
                                                            edit({ skill: e.target.value as Ability['skill'] })
                                                        }
                                                    >
                                                        {skills.map((t) => (
                                                            <option key={t}>{t}</option>
                                                        ))}
                                                    </select>
                                                </label>
                                                <NumberField
                                                    label="Power"
                                                    value={move.power}
                                                    min={1}
                                                    max={40}
                                                    change={(power) => edit({ power })}
                                                />
                                                <NumberField
                                                    label="Supply cost"
                                                    value={move.cost}
                                                    max={100}
                                                    change={(cost) => edit({ cost })}
                                                />
                                                <NumberField
                                                    label="Minimum level"
                                                    min={1}
                                                    value={move.level}
                                                    max={bp.roster?.level_cap ?? 10}
                                                    change={(level) => edit({ level })}
                                                />
                                                <Reference
                                                    label="Required class"
                                                    entries={bp.roster?.classless ? [] : bp.classes}
                                                    value={move.class}
                                                    change={(value) => edit({ class: value })}
                                                />
                                                <Reference
                                                    label="Required talent"
                                                    entries={bp.roster?.talents.map((t) => t.name) ?? []}
                                                    value={move.talent}
                                                    change={(talent) => edit({ talent })}
                                                />
                                            </div>
                                            <button
                                                className="editor-remove"
                                                onClick={() =>
                                                    update({ abilities: abilities.filter((_, i) => i !== index) })
                                                }
                                            >
                                                Remove ability
                                            </button>
                                        </article>
                                    );
                                }}
                            </EditorList>
                        </>
                    ),
                },
                {
                    name: 'Passages',
                    icon: Route,
                    count: passages.length,
                    content: (
                        <>
                            <p>
                                Without passages, any camp or exit leads to every region. Adding a passage restricts
                                travel to these two-way routes. Paint exits or use camps at each end. Add at least two
                                regions to start.
                            </p>
                            <EditorList
                                entries={passages}
                                name="passage"
                                describe={(p) =>
                                    p.name +
                                    ' · ' +
                                    bp.regions[p.from.region].name +
                                    ' ↔ ' +
                                    bp.regions[p.to.region].name
                                }
                                limit={32}
                                disabled={bp.regions.length < 2}
                                add={() =>
                                    update({
                                        passages: [
                                            ...passages,
                                            {
                                                name: 'Crossing',
                                                from: { region: 0, at: start },
                                                to: { region: 1, at: start },
                                            },
                                        ],
                                    })
                                }
                            >
                                {(p, index) => {
                                    const edit = (patch: Partial<Passage>) =>
                                        update({
                                            passages: passages.map((entry, i) =>
                                                i === index ? { ...entry, ...patch } : entry,
                                            ),
                                        });
                                    return (
                                        <article className="panel stack" key={index}>
                                            <label>
                                                Passage name
                                                <input
                                                    value={p.name}
                                                    maxLength={64}
                                                    onChange={(e) => edit({ name: e.target.value })}
                                                />
                                            </label>
                                            <div className="fields">
                                                <Endpoint
                                                    bp={bp}
                                                    label="First"
                                                    point={p.from}
                                                    change={(from) => edit({ from })}
                                                />
                                                <Endpoint
                                                    bp={bp}
                                                    label="Second"
                                                    point={p.to}
                                                    change={(to) => edit({ to })}
                                                />
                                            </div>
                                            <button
                                                className="editor-remove"
                                                onClick={() =>
                                                    update({ passages: passages.filter((_, i) => i !== index) })
                                                }
                                            >
                                                Remove passage
                                            </button>
                                        </article>
                                    );
                                }}
                            </EditorList>
                        </>
                    ),
                },
            ]}
        />
    );
}

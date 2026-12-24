import { Users, Sparkles, Box, Sprout, UserRound } from 'lucide-react';
import { EditorSections, EditorList } from './EditorSections';
import { type RosterRules, type Hero, type Origin, emptyOrigin, characterRules, remedies } from './characters';
import { skills } from './Chapters';
import type { Blueprint } from './world';

export function OriginFields({
    rules,
    origin,
    change,
}: {
    rules: RosterRules;
    origin: Origin;
    change: (v: Origin) => void;
}) {
    const fields = [
        ['species', 'Species', rules.species],
        ['background', 'Background', rules.backgrounds],
        ['trait_name', 'Trait', rules.traits],
    ] as const;
    const spent = origin.attributes.reduce((total, value) => total + value, 0);
    return (
        <>
            {fields.map(
                ([key, title, options]) =>
                    options.length > 0 && (
                        <label key={key}>
                            {title}
                            <select
                                value={origin[key] ?? ''}
                                onChange={(e) => change({ ...origin, [key]: e.target.value || null })}
                            >
                                <option value="">Unspecified</option>
                                {options.map((option, i) => (
                                    <option key={i}>{option}</option>
                                ))}
                            </select>
                        </label>
                    ),
            )}
            {rules.points > 0 && (
                <div className="stack">
                    <p>
                        Attribute points · {spent} / {rules.points}
                    </p>
                    <div className="bar">
                        {skills.map((skill, index) => (
                            <label key={skill}>
                                {skill}
                                <input
                                    type="number"
                                    min="0"
                                    max={Math.min(3, rules.points - spent + origin.attributes[index])}
                                    value={origin.attributes[index]}
                                    onChange={(e) => {
                                        const attributes: [number, number, number] = [...origin.attributes];
                                        attributes[index] = Number(e.target.value);
                                        change({ ...origin, attributes });
                                    }}
                                />
                            </label>
                        ))}
                    </div>
                </div>
            )}
        </>
    );
}

const toggles = [
    ['simultaneous', 'Control multiple characters'],
    ['companions', 'Recruit companions'],
    ['sharing', 'Allow shared control'],
    ['imports', 'Allow same-setting imports'],
    ['classless', 'Classless play'],
    ['wounds', 'Injuries on defeat'],
] as const;
const numbers = [
    ['slots', 'Roster slots', 1, 8],
    ['points', 'Attribute points', 0, 6],
    ['level_cap', 'Level cap', 1, 30],
    ['xp_step', 'XP per level', 1, 65535],
    ['skill_cap', 'Skill cap', 1, 10],
    ['uses_per_rank', 'Successes per skill rank (0 disables)', 0, 65535],
    ['chapter_xp', 'Chapter XP', 0, 65535],
    ['victory_xp', 'Combat XP', 0, 65535],
    ['supply_loss', 'Supplies lost on respawn or transformation (%)', 0, 100],
] as const;
function replace<T>(rows: T[], index: number, patch: Partial<T>) {
    return rows.map((row, i) => (i === index ? { ...row, ...patch } : row));
}

export function CharacterEditor({ bp, change }: { bp: Blueprint; change: (v: Partial<Blueprint>) => void }) {
    const rules = bp.roster ?? characterRules(bp.theme, bp.classes, true);
    function update(patch: Partial<RosterRules>, removed?: number) {
        const roster = { ...rules, ...patch };
        const adventure = bp.settings.adventure;
        if (!adventure || (!patch.classless && removed === undefined)) return change({ roster });
        // Item rewards and ability requirements refer to their list positions.
        function remap(index: number | null) {
            if (index === null || removed === undefined || index < removed) return index;
            return index === removed ? null : index - 1;
        }
        change({
            roster,
            settings: {
                ...bp.settings,
                adventure: {
                    ...adventure,
                    abilities: adventure.abilities.map((a) => ({
                        ...a,
                        class: roster.classless ? null : a.class,
                        talent: patch.talents ? remap(a.talent) : a.talent,
                    })),
                    adversaries: adventure.adversaries.map((e) => ({
                        ...e,
                        item: patch.items ? remap(e.item) : e.item,
                    })),
                },
            },
        });
    }
    function classesFrom(value: string) {
        const classes = value.split(',');
        const adventure = bp.settings.adventure;
        const valid = (slot: number | null) => (slot !== null && slot < classes.length ? slot : null);
        change({
            classes,
            roster: {
                ...rules,
                presets: rules.presets.map((h) => ({
                    ...h,
                    class: rules.classless ? 'Independent' : (classes[bp.classes.indexOf(h.class)] ?? classes[0]),
                })),
                talents: rules.talents.map((t) => ({ ...t, class: valid(t.class) })),
            },
            settings: adventure
                ? {
                      ...bp.settings,
                      adventure: {
                          ...adventure,
                          abilities: adventure.abilities.map((a) => ({ ...a, class: valid(a.class) })),
                      },
                  }
                : bp.settings,
        });
    }
    function setOptions(key: 'species' | 'backgrounds' | 'traits', value: string) {
        const field = { species: 'species', backgrounds: 'background', traits: 'trait_name' } as const;
        const prop = field[key];
        const options = value ? value.split(',') : [];
        const presets = rules.presets.map((h) => {
            const old = h.origin[prop];
            if (old === null || options.includes(old)) return h;
            return { ...h, origin: { ...h.origin, [prop]: options[rules[key].indexOf(old)] ?? null } };
        });
        update({ [key]: options, presets });
    }
    function setNumber(key: (typeof numbers)[number][0], value: number) {
        if (key === 'points' && value < rules.points) {
            const presets = rules.presets.map((h) => {
                const spent = h.origin.attributes.reduce((sum, n) => sum + n, 0);
                return spent <= value ? h : { ...h, origin: { ...h.origin, attributes: emptyOrigin().attributes } };
            });
            update({ points: value, presets });
        } else update({ [key]: value });
    }
    const choices = rules.classless ? ['Independent'] : bp.classes;
    const hero = (i: number, patch: Partial<Hero>) => update({ presets: replace(rules.presets, i, patch) });

    const creation = (
        <>
            <p>
                Players can choose a preset or create their own character when customization is enabled in Mechanics.
                Host assignments happen in Manage before first entry.
            </p>
            <div className="fields">
                <label>
                    Entry policy
                    <select
                        value={rules.creation}
                        onChange={(e) => update({ creation: e.target.value as RosterRules['creation'] })}
                    >
                        <option value="Free">Custom or preset</option>
                        <option value="Presets">Preset only</option>
                        <option value="Assigned">Host assignment</option>
                    </select>
                </label>
                {toggles.map(([key, label]) => (
                    <label key={key}>
                        <span>
                            <input
                                type="checkbox"
                                checked={rules[key]}
                                onChange={(e) => {
                                    const value = e.target.checked;
                                    if (key === 'classless') {
                                        update({
                                            classless: value,
                                            presets: rules.presets.map((h) => ({
                                                ...h,
                                                class: value ? 'Independent' : bp.classes[0],
                                            })),
                                            talents: rules.talents.map((t) => ({ ...t, class: null })),
                                        });
                                    } else update({ [key]: value });
                                }}
                            />{' '}
                            {label}
                        </span>
                    </label>
                ))}
            </div>
            <p>Companions need simultaneous control and an available slot.</p>
            <h3>Origins and classes</h3>
            <p>Separate the choices in each list with commas.</p>
            <div className="fields">
                {(['species', 'backgrounds', 'traits'] as const).map((key) => (
                    <label key={key} className="setting">
                        {key[0].toUpperCase() + key.slice(1)}
                        <input value={rules[key].join(',')} onChange={(e) => setOptions(key, e.target.value)} />
                    </label>
                ))}

                <label>
                    Character classes
                    <input value={bp.classes.join(',')} onChange={(e) => classesFrom(e.target.value)} />
                </label>
                {numbers.slice(0, 2).map(([key, label, min, max]) => (
                    <label key={key}>
                        {label}
                        <input
                            type="number"
                            min={min}
                            max={max}
                            value={rules[key]}
                            onChange={(e) => setNumber(key, +e.target.value)}
                        />
                    </label>
                ))}
            </div>
        </>
    );
    const progress = (
        <>
            <h3>Advancement and defeat</h3>
            <p>Level and skill gains require progression in Mechanics.</p>
            <div className="fields">
                <label>
                    Transformation class
                    <input value={rules.transformation} onChange={(e) => update({ transformation: e.target.value })} />
                </label>
                {numbers.slice(2).map(([key, label, min, max]) => (
                    <label key={key}>
                        {label}
                        <input
                            type="number"
                            min={min}
                            max={max}
                            value={rules[key]}
                            onChange={(e) => setNumber(key, Number(e.target.value))}
                        />
                    </label>
                ))}
            </div>
        </>
    );
    const presets = (
        <>
            <p>Each traveler starts with the selected class, origin and attributes.</p>
            {rules.creation !== 'Free' && !rules.presets.length && (
                <p role="alert">Add at least one preset for this entry policy.</p>
            )}
            <EditorList
                entries={rules.presets}
                name="preset"
                describe={(h) => h.name + ' · ' + h.class}
                limit={24}
                add={() =>
                    update({
                        presets: [...rules.presets, { name: 'New traveler', class: choices[0], origin: emptyOrigin() }],
                    })
                }
            >
                {(h, i) => (
                    <section key={i} className="panel fields">
                        <label>
                            Name
                            <input value={h.name} maxLength={48} onChange={(e) => hero(i, { name: e.target.value })} />
                        </label>
                        <label>
                            Class
                            <select value={h.class} onChange={(e) => hero(i, { class: e.target.value })}>
                                {choices.map((c) => (
                                    <option key={c}>{c}</option>
                                ))}
                            </select>
                        </label>
                        <OriginFields rules={rules} origin={h.origin} change={(origin) => hero(i, { origin })} />
                        <button
                            className="editor-remove"
                            onClick={() => update({ presets: rules.presets.filter((_, j) => j !== i) })}
                        >
                            Remove character
                        </button>
                    </section>
                )}
            </EditorList>
        </>
    );
    const talents = (
        <>
            <p>Each talent grants +1 on checks with its skill. A prerequisite must appear earlier in the list.</p>
            <EditorList
                entries={rules.talents}
                name="talent"
                describe={(t) => t.name + ' · ' + t.skill + ' · Level ' + t.level}
                limit={24}
                add={() =>
                    update({
                        talents: [
                            ...rules.talents,
                            {
                                name: 'New talent',
                                skill: 'Insight',
                                level: 1,
                                prerequisite: null,
                                class: null,
                                cost: 1,
                            },
                        ],
                    })
                }
            >
                {(talent, i) => {
                    const edit = (patch: Partial<typeof talent>) =>
                        update({ talents: replace(rules.talents, i, patch) });
                    return (
                        <div className="panel fields" key={i}>
                            <label>
                                Talent
                                <input value={talent.name} onChange={(e) => edit({ name: e.target.value })} />
                            </label>
                            <label>
                                Skill
                                <select
                                    value={talent.skill}
                                    onChange={(e) => edit({ skill: e.target.value as typeof talent.skill })}
                                >
                                    {skills.map((skill) => (
                                        <option key={skill}>{skill}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Class restriction
                                <select
                                    value={talent.class ?? ''}
                                    onChange={(e) =>
                                        edit({ class: e.target.value === '' ? null : Number(e.target.value) })
                                    }
                                >
                                    <option value="">Any</option>
                                    {!rules.classless &&
                                        bp.classes.map((c, j) => (
                                            <option key={j} value={j}>
                                                {c}
                                            </option>
                                        ))}
                                </select>
                            </label>
                            <label>
                                Prerequisite
                                <select
                                    value={talent.prerequisite ?? ''}
                                    onChange={(e) =>
                                        edit({ prerequisite: e.target.value === '' ? null : Number(e.target.value) })
                                    }
                                >
                                    <option value="">None</option>
                                    {rules.talents.slice(0, i).map((t, j) => (
                                        <option key={j} value={j}>
                                            {t.name}
                                        </option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Minimum level
                                <input
                                    type="number"
                                    min={1}
                                    max={rules.level_cap}
                                    value={talent.level}
                                    onChange={(e) => edit({ level: Number(e.target.value) })}
                                />
                            </label>
                            <label>
                                Supply cost
                                <input
                                    type="number"
                                    min={0}
                                    value={talent.cost}
                                    onChange={(e) => edit({ cost: Number(e.target.value) })}
                                />
                            </label>
                            <button
                                className="editor-remove"
                                onClick={() =>
                                    update(
                                        {
                                            talents: rules.talents
                                                .filter((_, j) => i !== j)
                                                .map((t) => ({
                                                    ...t,
                                                    prerequisite:
                                                        t.prerequisite === null || t.prerequisite === i
                                                            ? null
                                                            : t.prerequisite > i
                                                              ? t.prerequisite - 1
                                                              : t.prerequisite,
                                                })),
                                        },
                                        i,
                                    )
                                }
                            >
                                Remove talent
                            </button>
                        </div>
                    );
                }}
            </EditorList>
        </>
    );
    const items = (
        <>
            <p>Each cache supplies an item from this list. A traveler carries up to 24 items.</p>
            <EditorList
                entries={rules.items}
                name="item"
                describe={(item) => item.name + ' · ' + item.effect}
                limit={12}
                add={() => update({ items: [...rules.items, { name: 'New item', strength: 4, effect: 'Heal' }] })}
            >
                {(item, i) => {
                    const edit = (patch: Partial<typeof item>) => update({ items: replace(rules.items, i, patch) });
                    return (
                        <div className="panel fields" key={i}>
                            <label>
                                Item
                                <input value={item.name} onChange={(e) => edit({ name: e.target.value })} />
                            </label>
                            <label>
                                Effect
                                <select
                                    value={item.effect}
                                    onChange={(e) => edit({ effect: e.target.value as typeof item.effect })}
                                >
                                    {remedies.map((r) => (
                                        <option key={r}>{r}</option>
                                    ))}
                                </select>
                            </label>
                            <label>
                                Strength
                                <input
                                    type="number"
                                    min={1}
                                    max={20}
                                    value={item.strength}
                                    onChange={(e) => edit({ strength: Number(e.target.value) })}
                                />
                            </label>
                            <button
                                className="editor-remove"
                                onClick={() => update({ items: rules.items.filter((_, j) => i !== j) }, i)}
                            >
                                Remove item
                            </button>
                        </div>
                    );
                }}
            </EditorList>
        </>
    );
    return (
        <EditorSections
            sections={[
                { name: 'Creation', icon: UserRound, content: creation },
                { name: 'Presets', icon: Users, count: rules.presets.length, content: presets },
                { name: 'Advancement', icon: Sprout, content: progress },
                { name: 'Talents', icon: Sparkles, count: rules.talents.length, content: talents },
                { name: 'Cache items', icon: Box, count: rules.items.length, content: items },
            ]}
        />
    );
}

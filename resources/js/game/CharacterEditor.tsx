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
    const update = (patch: Partial<RosterRules>) => change({ roster: { ...rules, ...patch } });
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
    return (
        <div className="stack">
            <section className="panel stack">
                <h2>Character creation</h2>
                <p>
                    Use Mechanics to enable customization and progression. Presets require at least one character.
                    Assign a character before first entry in Manage.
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
                <p>
                    Companions need simultaneous control and an available slot. Use commas to separate eligible choices.
                </p>
                <div className="fields">
                    {(['species', 'backgrounds', 'traits'] as const).map((key) => (
                        <label key={key} className="setting">
                            {key}
                            <input value={rules[key].join(',')} onChange={(e) => setOptions(key, e.target.value)} />
                        </label>
                    ))}
                    <label>
                        Transformation class
                        <input
                            value={rules.transformation}
                            onChange={(e) => update({ transformation: e.target.value })}
                        />
                    </label>
                    {numbers.map(([key, label, min, max]) => (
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
            </section>
            <h2>Starting characters</h2>
            {rules.presets.map((h, i) => (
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
                        className="outline"
                        onClick={() => update({ presets: rules.presets.filter((_, j) => j !== i) })}
                    >
                        Remove character
                    </button>
                </section>
            ))}
            <button
                className="outline"
                disabled={rules.presets.length >= 24}
                onClick={() =>
                    update({
                        presets: [...rules.presets, { name: 'New traveler', class: choices[0], origin: emptyOrigin() }],
                    })
                }
            >
                Add preset
            </button>
            <h2>Talent tree</h2>
            <p>Each talent grants +1 on checks with its skill. A prerequisite must appear earlier in the list.</p>
            {rules.talents.map((talent, i) => {
                const edit = (patch: Partial<typeof talent>) => update({ talents: replace(rules.talents, i, patch) });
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
                                onChange={(e) => edit({ class: e.target.value === '' ? null : Number(e.target.value) })}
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
                            className="outline"
                            onClick={() =>
                                update({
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
                                })
                            }
                        >
                            Remove talent
                        </button>
                    </div>
                );
            })}
            <button
                className="outline"
                disabled={rules.talents.length >= 24}
                onClick={() =>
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
                Add talent
            </button>
            <h2>Cache items</h2>
            <p>Each cache supplies an item from this list. A traveler carries up to 24 items.</p>
            {rules.items.map((item, i) => {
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
                            className="outline"
                            onClick={() => update({ items: rules.items.filter((_, j) => i !== j) })}
                        >
                            Remove item
                        </button>
                    </div>
                );
            })}
            <button
                className="outline"
                disabled={rules.items.length >= 12}
                onClick={() => update({ items: [...rules.items, { name: 'New item', strength: 4, effect: 'Heal' }] })}
            >
                Add item
            </button>
        </div>
    );
}

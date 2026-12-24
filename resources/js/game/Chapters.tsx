import { useState } from 'react';
import { type Blueprint } from './world';

export const skills = ['Force', 'Finesse', 'Insight'] as const;
export type Skill = (typeof skills)[number];
interface Choice {
    label: string;
    outcome: string;
    method: Skill;
    cost: number;
    faction_change: number;
}
export interface Chapter {
    contact: string;
    clue: string;
    faction: string;
    relic: string;
    objective: string;
    choices: Choice[];
}
const hooks = [
    [
        'The Watch',
        'Dame Mara',
        'Sunstone',
        'Light the tower',
        'Divert the caravan',
        'A thread of fire weaves between the towers. The riders reach shelter.',
        'The refugees are safe, but the valley has lost its trade.',
    ],
    [
        'Station crew',
        'Engineer Kepler',
        'Black box',
        'Broadcast coordinates',
        'Seal the relay',
        'A rescue ship answers the signal.',
        'Silence falls as the hunters pass overhead.',
    ],
    [
        'The Circuit',
        'Wire',
        'Ghost chip',
        'Erase the records',
        'Leak the ledger',
        'A stranger in the crowd is finally free.',
        'The towers go dark as the story breaks.',
    ],
    [
        'The guests',
        'The porter',
        'Brass key',
        'Light the lantern',
        'Break the mirror',
        'The house exhales and the doors open.',
        'An extra reflection follows you out.',
    ],
    [
        'The convoy',
        'Medic Ada',
        'Sealed sample',
        'Open a corridor',
        'Seal the crossing',
        'A convoy rolls through with fresh medicine.',
        'The checkpoint falls silent. A distant radio crackles.',
    ],
];
export function chapter(theme: number, objective: string, clue: string): Chapter {
    const [faction, contact, relic, first, second, kind, grim] = hooks[theme];
    return {
        faction,
        contact,
        relic,
        objective,
        clue,
        choices: [
            { label: first, method: 'Insight', cost: 0, faction_change: 3, outcome: kind },
            { label: second, method: 'Force', cost: 1, faction_change: -2, outcome: grim },
        ],
    };
}
export function Chapters({ bp, change }: { bp: Blueprint; change: (v: Partial<Blueprint>) => void }) {
    const [area, select] = useState(0);
    const chapters = bp.chapters ?? [];
    const current = chapters[area];
    const update = (draft: Partial<Chapter>) =>
        change({ chapters: chapters.map((c, i) => (i === area ? { ...c, ...draft } : c)) });
    const choice = (index: number, delta: Partial<Choice>) =>
        update({ choices: current.choices.map((c, i) => (i === index ? { ...c, ...delta } : c)) });
    return (
        <div className="panel stack">
            <p>
                Place a guide, a cache and a beacon on the map. A guide reveals a clue. A cache holds the relic. The
                first successful choice at the beacon resolves this chapter for everyone.
            </p>
            <div className="bar">
                {chapters.map((_, i) => (
                    <button key={i} className={i === area ? 'selected' : ''} onClick={() => select(i)}>
                        {bp.regions[i]?.name}
                    </button>
                ))}
                {chapters.length < bp.regions.length && (
                    <button
                        onClick={() => {
                            select(chapters.length);
                            change({ chapters: [...chapters, chapter(bp.theme, bp.objective, bp.guide)] });
                        }}
                    >
                        Add chapter
                    </button>
                )}
                {chapters.length > 0 && (
                    <button
                        onClick={() => {
                            select(0);
                            change({ chapters: chapters.slice(0, -1) });
                        }}
                    >
                        Remove last chapter
                    </button>
                )}
            </div>
            {current && (
                <>
                    <div className="fields">
                        {(['contact', 'clue', 'relic', 'objective', 'faction'] as const).map((field) => (
                            <label key={field} className="setting">
                                {field}
                                <input value={current[field]} onChange={(e) => update({ [field]: e.target.value })} />
                            </label>
                        ))}
                    </div>
                    {current.choices.map((item, i) => (
                        <div className="panel stack" key={i}>
                            <div className="fields">
                                <label>
                                    Choice
                                    <input value={item.label} onChange={(e) => choice(i, { label: e.target.value })} />
                                </label>
                                <label>
                                    Skill
                                    <select
                                        value={item.method}
                                        onChange={(e) => choice(i, { method: e.target.value as Skill })}
                                    >
                                        {skills.map((s) => (
                                            <option key={s}>{s}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Supply cost
                                    <input
                                        type="number"
                                        min={0}
                                        max={20}
                                        value={item.cost}
                                        onChange={(e) => choice(i, { cost: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Standing change
                                    <input
                                        type="number"
                                        min={-20}
                                        max={20}
                                        value={item.faction_change}
                                        onChange={(e) => choice(i, { faction_change: Number(e.target.value) })}
                                    />
                                </label>
                            </div>
                            <label>
                                Outcome
                                <textarea
                                    value={item.outcome}
                                    onChange={(e) => choice(i, { outcome: e.target.value })}
                                />
                            </label>
                            {current.choices.length > 1 && (
                                <button onClick={() => update({ choices: current.choices.filter((_, n) => i !== n) })}>
                                    Remove choice
                                </button>
                            )}
                        </div>
                    ))}
                    {current.choices.length < 4 && (
                        <button
                            className="outline"
                            onClick={() =>
                                update({
                                    choices: [...current.choices, { ...current.choices[0], label: 'New choice' }],
                                })
                            }
                        >
                            Add choice
                        </button>
                    )}
                </>
            )}
        </div>
    );
}

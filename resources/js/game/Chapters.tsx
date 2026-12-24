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
type SideStory = readonly [
    contact: string,
    relic: string,
    objective: string,
    clue: string,
    help: string,
    oppose: string,
    benefit: string,
    cost: string,
];
const journeys: readonly (readonly [SideStory, SideStory])[] = [
    [
        [
            'Ferryman Ryn',
            'Ivory seal',
            'Choose who passes the citadel gates.',
            'The old seal can overrule the warden.',
            'Admit the pilgrims',
            'Shelter deserters',
            'The bell rings once for every returning family.',
            'The deserters offer you a map. The Watch turns its back.',
        ],
        [
            'The ash keeper',
            'Acorn of glass',
            'Decide the fate of the last grove.',
            'Firelight keeps the shades away.',
            'Plant the glass acorn',
            'Cut a firebreak',
            'By dawn the dead branches bear fruit.',
            'The valley survives. Its oldest trees are gone.',
        ],
    ],
    [
        [
            'Navigator Sol',
            'Flight recorder',
            'Stabilize the spinning ring.',
            'A second rotation cancels the drift.',
            'Reverse the thrusters',
            'Jettison the ring',
            'A wrench settles gently to the deck.',
            'The station steadies as the ring goes dark.',
        ],
        [
            'Tess in pod four',
            'Crew manifest',
            'Choose a launch sequence.',
            'A tether keeps the pods together.',
            'Launch in tandem',
            'Release the lead pod',
            'Every crew member answers the roll call.',
            'One pod escapes. The others drift into darkness.',
        ],
    ],
    [
        [
            'Nix',
            'Capacitor',
            'Divert the stolen power.',
            'Follow the red cable to the clinic.',
            'Power the clinic',
            'Blind the cameras',
            'The heart monitors light up again.',
            'A whole district slips off the grid.',
        ],
        [
            'The conductor',
            'Transit pass',
            'Get the courier across the border.',
            'Only the freight line skips inspection.',
            'Reroute a train',
            'Stage a blackout',
            'The courier disappears into the freight yard.',
            'The courier escapes, but the city blames the Circuit.',
        ],
    ],
    [
        [
            'The bell ringer',
            'Silent bell',
            'Name the presence under the chapel.',
            'Read the names on the backs of the pews.',
            'Read the register',
            'Ring the bell',
            'The guests remember their names.',
            'Every door slams at once.',
        ],
        [
            'The last guest',
            'Room thirteen',
            'Decide what to do with the final room.',
            'An empty bed means another visitor.',
            'Close the door',
            'Offer a key',
            'The footsteps fade into the wallpaper.',
            'A new signature appears in the guest book.',
        ],
    ],
    [
        [
            'Scout Tam',
            'Fuel voucher',
            'Choose a refuge for the stranded.',
            'The water tower is still supplied.',
            'Open the tower',
            'Mark a detour',
            'The stranded share a clean water supply.',
            'The convoy moves on with fewer mouths to feed.',
        ],
        [
            'Driver Jo',
            'Spare radio',
            'Answer the final distress call.',
            'Someone is transmitting from the tunnel.',
            'Send a rescue truck',
            'Keep driving',
            'Three more voices join the convoy channel.',
            'The fuel lasts until morning. The radio goes quiet.',
        ],
    ],
];

export function campaign(theme: number, objective: string, clue: string): Chapter[] {
    const main = chapter(theme, objective, clue);
    return [
        main,
        ...journeys[theme].map(([contact, relic, goal, hint, first, second, benefit, cost]): Chapter => ({
            contact,
            relic,
            objective: goal,
            clue: hint,
            faction: main.faction,
            choices: [
                { label: first, method: 'Finesse', cost: 1, faction_change: 2, outcome: benefit },
                { label: second, method: 'Force', cost: 0, faction_change: -1, outcome: cost },
            ],
        })),
    ];
}

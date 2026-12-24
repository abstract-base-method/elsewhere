import { CircleAlert, Check, Map as MapIcon, Plus, Trash2 } from 'lucide-react';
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
export function Chapters({
    bp,
    change,
    openMap,
}: {
    bp: Blueprint;
    change: (v: Partial<Blueprint>) => void;
    openMap: (region: number) => void;
}) {
    const [selected, select] = useState(0);
    const chapters = bp.chapters ?? [];
    const area = Math.max(0, Math.min(selected, chapters.length - 1));
    const current = chapters[area];
    const tiles = bp.regions[area].tiles;
    const dependencies = bp.settings.living?.errands ?? [];
    const required = dependencies.some((q) => q.requires?.[0] === chapters.length - 1);
    const choiceRequired = (i: number) => dependencies.some((q) => q.requires?.[0] === area && q.requires[1] === i);
    function removeChoice(index: number) {
        const living = bp.settings.living;
        const choices = current.choices.filter((_, i) => i !== index);
        if (!living) return update({ choices });
        const errands = living.errands.map((q) =>
            q.requires && q.requires[0] === area && q.requires[1] > index
                ? { ...q, requires: [area, q.requires[1] - 1] as [number, number] }
                : q,
        );
        change({
            chapters: chapters.map((c, i) => (i === area ? { ...c, choices } : c)),
            settings: { ...bp.settings, living: { ...living, errands } },
        });
    }
    const update = (draft: Partial<Chapter>) =>
        change({ chapters: chapters.map((c, i) => (i === area ? { ...c, ...draft } : c)) });
    const choice = (index: number, delta: Partial<Choice>) =>
        update({ choices: current.choices.map((c, i) => (i === index ? { ...c, ...delta } : c)) });
    return (
        <div className="stack">
            <div className="editor-sections" role="group" aria-label="Chapters">
                {chapters.map((_, i) => (
                    <button key={i} aria-pressed={i === area} onClick={() => select(i)}>
                        <small>{i + 1}</small> {bp.regions[i]?.name}
                    </button>
                ))}
                {chapters.length < bp.regions.length && (
                    <button
                        onClick={() => {
                            select(chapters.length);
                            change({ chapters: [...chapters, chapter(bp.theme, bp.objective, bp.guide)] });
                        }}
                    >
                        <Plus aria-hidden /> Add chapter
                    </button>
                )}
            </div>
            {current ? (
                <div className="editor-sheet stack">
                    <div className="chapter-landmarks">
                        {(['Guide', 'Cache', 'Beacon'] as const).map((tile) => {
                            const Status = tiles.includes(tile) ? Check : CircleAlert;
                            return (
                                <span key={tile} data-present={tiles.includes(tile)}>
                                    <Status aria-hidden />
                                    {tile}
                                    {!tiles.includes(tile) && ' missing'}
                                </span>
                            );
                        })}
                        <button type="button" onClick={() => openMap(area)}>
                            <MapIcon aria-hidden /> Edit map
                        </button>
                    </div>
                    <p>A guide reveals the clue. A cache holds the relic. Every chapter needs a beacon.</p>
                    <div className="fields">
                        <label>
                            Chapter objective
                            <textarea
                                rows={2}
                                maxLength={300}
                                value={current.objective}
                                onChange={(e) => update({ objective: e.target.value })}
                            />
                        </label>
                        <label>
                            Guide clue
                            <textarea
                                maxLength={300}
                                rows={2}
                                value={current.clue}
                                onChange={(e) => update({ clue: e.target.value })}
                            />
                        </label>
                    </div>
                    <div className="fields">
                        {(['contact', 'relic', 'faction'] as const).map((field) => (
                            <label key={field} className="setting">
                                {field[0].toUpperCase() + field.slice(1)}
                                <input
                                    maxLength={60}
                                    value={current[field]}
                                    onChange={(e) => update({ [field]: e.target.value })}
                                />
                            </label>
                        ))}
                    </div>
                    <h3>Decisions at the beacon</h3>
                    <div className="chapter-choices">
                        {current.choices.map((item, i) => (
                            <div className="panel stack" key={i}>
                                <span className="builder-caption">
                                    Path {i + 1} · {item.method}
                                </span>
                                <div className="fields">
                                    <label>
                                        Choice
                                        <input
                                            maxLength={70}
                                            value={item.label}
                                            onChange={(e) => choice(i, { label: e.target.value })}
                                        />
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
                                        maxLength={400}
                                        value={item.outcome}
                                        onChange={(e) => choice(i, { outcome: e.target.value })}
                                    />
                                </label>
                                {current.choices.length > 1 && (
                                    <button
                                        className="editor-remove"
                                        disabled={choiceRequired(i)}
                                        onClick={() => removeChoice(i)}
                                    >
                                        Remove choice
                                    </button>
                                )}
                                {choiceRequired(i) && (
                                    <small>
                                        A quest uses this choice. Change its unlock condition in Society first.
                                    </small>
                                )}
                            </div>
                        ))}
                    </div>
                    <div className="row wrap">
                        {current.choices.length < 4 && (
                            <button
                                className="outline"
                                onClick={() =>
                                    update({
                                        choices: [...current.choices, { ...current.choices[0], label: 'New choice' }],
                                    })
                                }
                            >
                                <Plus aria-hidden /> Add choice
                            </button>
                        )}
                        <button
                            className="editor-remove"
                            disabled={required}
                            onClick={() => {
                                select(Math.max(0, chapters.length - 2));
                                change({ chapters: chapters.slice(0, -1) });
                            }}
                        >
                            <Trash2 aria-hidden /> Remove last chapter
                        </button>
                    </div>
                    {required && (
                        <small>A quest uses the last chapter. Change its unlock condition in Society first.</small>
                    )}
                </div>
            ) : (
                <p>
                    Add a chapter to start writing decisions for {bp.regions[0].name}. Leave this empty for open
                    exploration.
                </p>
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

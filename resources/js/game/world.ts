import { encounters, blankAdventure, type Adventure } from './adventure';
import { characterRules, type RosterRules } from './characters';
import { society, type Living } from './living';
import { campaign, type Chapter } from './Chapters';
export const width = 16,
    size = 192,
    start = 98;
export const tiles = [
    'Floor',
    'Wall',
    'Water',
    'Grove',
    'Camp',
    'Gate',
    'Guard',
    'Cache',
    'Guide',
    'Beacon',
    'Ruin',
    'Exit',
] as const;
export type Tile = (typeof tiles)[number];
export type Region = {
    elevation?: number[];
    name: string;
    tiles: Tile[];
    locked?: number[];
    generation?: 'Authored' | 'OnArrival' | 'Layered';
};
export const triggers = ['Discover', 'Open', 'Defeat', 'Speak', 'Rest', 'Wound', 'Finish'] as const;
export const effects = ['Heal', 'Harm', 'Supply', 'Experience', 'Infect', 'Cure', 'Renown', 'Broadcast'] as const;
export const conditions = ['Always', 'Healthy', 'Wounded', 'Infected', 'AtCamp'] as const;
export const recipients = ['Personal', 'Party', 'Region', 'Faction', 'World'] as const;
export type Rule = {
    delay_minutes?: number;
    condition?: (typeof conditions)[number];
    recipients?: (typeof recipients)[number];
    when: (typeof triggers)[number];
    chance: number;
    min_level: number;
    effect: (typeof effects)[number];
    amount: number;
    text: string;
};
export const checks = [
    'D20',
    'Advantage',
    'Disadvantage',
    'Pool',
    'Percentile',
    'Exploding',
    'Opposed',
    'Combined',
] as const;
export type DiceRules = {
    groups: { count: number; faces: number }[];
    modifier: number;
    threshold: number | null;
    critical_success: number | null;
    critical_failure: number | null;
    hide_numbers: boolean;
};
export const defaultDice: DiceRules = {
    groups: [
        { count: 2, faces: 6 },
        { count: 1, faces: 8 },
    ],
    modifier: 0,
    threshold: null,
    critical_success: null,
    critical_failure: null,
    hide_numbers: false,
};
export interface Settings {
    adventure?: Adventure;
    tactics?: import('./Tactics').Tactics;
    living?: Living;
    dice: DiceRules;
    check: (typeof checks)[number];
    difficulty: number;
    sight: number;
    hearing: number;
    shared_sight: boolean;
    pvp: boolean;
    persistence: 'Session' | 'Continuous' | 'Hybrid';
    death: 'Revive' | 'Permanent' | 'Respawn' | 'Transform';
    clock_rate: number;
    progression: boolean;
    customize: boolean;
    safe_seconds: number;
    turn_seconds: number;
    rest_seconds: number;
    weather: string;
    allow_global: boolean;
}
export type Blueprint = {
    roster?: RosterRules;
    chapters?: Chapter[];
    theme: number;
    seed: number;
    regions: Region[];
    settings: Settings;
    rules: Rule[];
    intro: string;
    enemy: string;
    guide: string;
    objective: string;
    classes: string[];
};
export type Listing = {
    id: number;
    title: string;
    visibility: 'Public' | 'Private' | 'Request' | 'Unlisted';
    capacity: number;
    theme: number;
    players: number;
    seat: string | null;
    manager: boolean;
    question: string | null;
    protected: boolean;
    allowlist: boolean;
};
export const themes = ['Fantasy', 'Sci-fi', 'Cyberpunk', 'Horror', 'Post-apocalypse'];
export const titles = ['The Sunken Reach', 'Orbital Drift', 'Neon Veil', 'Hollow House', 'The Last Crossing'];
const settings: Settings = {
    check: 'D20',
    dice: defaultDice,
    difficulty: 10,
    sight: 6,
    hearing: 5,
    shared_sight: false,
    pvp: false,
    persistence: 'Hybrid',
    death: 'Respawn',
    clock_rate: 20,
    progression: true,
    customize: true,
    safe_seconds: 30,
    turn_seconds: 30,
    rest_seconds: 15,
    weather: 'Clear',
    allow_global: true,
};
type Story = Pick<Blueprint, 'intro' | 'guide' | 'enemy' | 'objective' | 'classes'> & {
    areas: string[];
    options: Partial<Settings>;
    reward: Rule;
};
export function rule(
    when: Rule['when'] = 'Open',
    effect: Rule['effect'] = 'Broadcast',
    text = 'The gate has opened.',
): Rule {
    return { when, effect, text, amount: 2, min_level: 1, chance: 100 };
}
const stories: Story[] = [
    {
        intro: 'The old king’s watchfire has gone out. The caravan arrives at sundown.',
        guide: 'Find the tower beyond the gate, east of camp. Bring supplies.',
        enemy: 'Ash warden',
        objective: 'Rekindle the watchfire beyond the gate.',
        classes: ['Wayfinder', 'Arcanist', 'Knight'],
        areas: ['Sunfall Pass', 'High Citadel', 'Cradle Wood'],
        options: {},
        reward: rule('Defeat', 'Renown', 'The rangers honor your victory.'),
    },
    {
        intro: 'A distress beacon pulses on an abandoned orbital ring.',
        guide: 'Restore the amber relay east of the airlock.',
        enemy: 'Repair drone',
        objective: 'Restart the emergency relay.',
        classes: ['Pilot', 'Engineer', 'Medic'],
        areas: ['Landing bay', 'The ring', 'Escape pods'],
        options: { check: 'Percentile', shared_sight: true },
        reward: rule('Open', 'Supply', 'The airlock cache provides oxygen.'),
    },
    {
        intro: 'You have one night to erase the witness from the registry.',
        guide: 'Look for the glowing terminal in the east.',
        enemy: 'Corporate operative',
        objective: 'Purge the identity ledger.',
        classes: ['Courier', 'Netrunner', 'Fixer'],
        areas: ['Night market', 'Reactor', 'Transit hub'],
        options: { check: 'Pool', weather: 'Rain' },
        reward: rule('Discover', 'Renown', 'The network remembers.'),
    },
    {
        intro: 'Your room is lit. You never checked in.',
        guide: 'The lantern to the east will break the spell. Stay close.',
        enemy: 'Hollow guest',
        objective: 'Light the last lantern.',
        classes: ['Archivist', 'Medium', 'Detective'],
        areas: ['The grounds', 'Chapel', 'West wing'],
        options: { sight: 5, weather: 'Fog', check: 'Disadvantage', death: 'Revive' },
        reward: rule('Speak', 'Harm', 'That voice still haunts you.'),
    },
    {
        intro: 'The quarantine gates seal at dusk. Your brother is still outside.',
        guide: 'Try the east checkpoint. Supplies cure the infection.',
        enemy: 'Infected sentry',
        objective: 'Signal the rescue convoy at the beacon.',
        classes: ['Volunteer', 'Doctor', 'Scavenger'],
        areas: ['Refuge', 'Outskirts', 'Old highway'],
        options: { check: 'Opposed', persistence: 'Continuous' },
        reward: { ...rule('Wound', 'Infect', 'Infected! Use a supply before you weaken.'), chance: 20 },
    },
];
export function generate(seed: number, name: string, blank = false): Region {
    let state = seed >>> 0;
    const random = () => {
        state = (Math.imul(1664525, state) + 1013904223) >>> 0;
        return state / 4294967296;
    };
    const cells: Tile[] = Array.from({ length: size }, (_, i) => {
        if (blank) return 'Floor';
        const x = i % width,
            y = Math.floor(i / width);
        if (!x || x === 15 || !y || y === 11 || x === 8) return 'Wall';
        const n = random();
        return n < 0.09 ? 'Water' : n < 0.32 ? 'Grove' : 'Floor';
    });
    if (!blank) {
        for (let i = 97; i < 111; i++) cells[i] = 'Floor';
        cells[82] = 'Guide';
        cells[100] = 'Cache';
        cells[104] = 'Gate';
        cells[107] = 'Guard';
        cells[110] = 'Beacon';
        cells[114] = 'Exit';
        cells[72] = 'Ruin';
        cells[134] = 'Cache';
    }
    cells[start] = 'Camp';
    return { name, tiles: cells };
}
export function preset(theme: number, seed: number, blank = false): Blueprint {
    const { areas, options, reward, ...story } = stories[theme];
    const regions = (blank ? ['First region'] : areas).map((name, i) => generate(seed + i, name, blank));
    return {
        theme,
        seed,
        regions,
        roster: characterRules(theme, story.classes, blank),
        settings: {
            ...settings,
            living: society(blank ? undefined : theme),
            ...(blank ? {} : options),
            adventure: blank ? blankAdventure() : encounters(theme),
        },
        ...story,
        ...(blank ? { intro: '', guide: '', enemy: 'Guardian', objective: '', classes: ['Explorer'] } : {}),
        chapters: blank ? [] : campaign(theme, story.objective, story.guide),
        rules: blank
            ? []
            : [
                  reward,
                  ...(theme === 4
                      ? [
                            {
                                ...rule('Wound', 'Harm', 'The fever is rising.'),
                                delay_minutes: 30,
                                condition: 'Infected' as const,
                                amount: 3,
                            },
                        ]
                      : []),
                  rule(),
                  rule('Finish', 'Broadcast', titles[theme] + ' · A beacon flares. The region’s fate is sealed.'),
              ],
    };
}
export function neighbors(at: number) {
    return [
        at - width,
        at + width,
        ...(at % width ? [at - 1] : []),
        ...(at % width < width - 1 ? [at + 1] : []),
    ].filter((n) => n >= 0 && n < size);
}
export const blocks = (tile: Tile | null) => !tile || ['Water', 'Wall', 'Guard', 'Gate', 'Guide'].includes(tile);
export function path(cells: (Tile | null)[], from: number, to: number) {
    const queue = [from],
        seen = new Map<number, number>([[from, from]]);
    for (const at of queue) {
        if (at === to) {
            const steps: number[] = [];
            for (let i = to; i !== from; i = seen.get(i)!) steps.unshift(i);
            return steps;
        }
        for (const next of neighbors(at))
            if (!seen.has(next) && !blocks(cells[next])) {
                queue.push(next);
                seen.set(next, at);
            }
    }
    return [];
}

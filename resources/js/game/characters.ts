import type { Skill } from './Chapters';

export interface Origin {
    species: string | null;
    background: string | null;
    trait_name: string | null;
    attributes: [number, number, number];
}
export type Hero = { name: string; class: string; origin: Origin };
export type Profile =
    | { mode: 'Preset'; index: number }
    | { mode: 'Custom'; origin: Origin }
    | { mode: 'Import'; theme: number; hero: Hero };
export type Entry = { character: string; class: number; profile?: Profile };
export type Talent = {
    name: string;
    skill: Skill;
    level: number;
    cost: number;
    class: number | null;
    prerequisite: number | null;
};
export const remedies = ['Heal', 'Antidote', 'Mend', 'Provisions'] as const;
export type Item = { name: string; strength: number; effect: (typeof remedies)[number] };
export interface RosterRules {
    creation: 'Free' | 'Presets' | 'Assigned';
    slots: number;
    simultaneous: boolean;
    companions: boolean;
    sharing: boolean;
    imports: boolean;
    classless: boolean;
    species: string[];
    backgrounds: string[];
    traits: string[];
    points: number;
    presets: Hero[];
    talents: Talent[];
    items: Item[];
    xp_step: number;
    level_cap: number;
    skill_cap: number;
    uses_per_rank: number;
    chapter_xp: number;
    victory_xp: number;
    supply_loss: number;
    wounds: boolean;
    transformation: string;
}

export interface Build {
    origin: Origin;
    uses: number[];
    talents: number[];
    items: number[];
    wounds: number;
    transformed: boolean;
    companion: boolean;
    fallen: boolean;
}
export interface ActiveHero {
    id: number;
    name: string;
    mine: boolean;
    companion: boolean;
    shared: boolean;
    hp: number;
    region: number;
    at: number;
    fighting: boolean;
}
export interface RosterFrame {
    theme: number;
    classes: string[];
    focus: number;
    customize: boolean;
    roster: { heroes: ActiveHero[]; assigned: number | null; rules: RosterRules };
}
export type Directive = { kind: 'Move'; to: number } | { kind: 'Strike' | 'Defend' | 'Flee' | 'Treat' };
export type RosterOrder =
    | { task: 'Focus'; actor: number }
    | { task: 'Share'; actor: number; target: number | null }
    | ({ task: 'Recruit'; companion: boolean } & Entry)
    | { task: 'Direct'; actor: number; order: Directive };
export type CharacterAction =
    | Entry
    | { company: RosterOrder }
    | { kind: 'Learn'; talent: number }
    | { kind: 'Consume'; slot: number };

export function emptyOrigin(): Origin {
    return { species: null, background: null, trait_name: null, attributes: [0, 0, 0] };
}

const roots = [
    ['Riverfolk', 'Garrison scout', 'Torchbearer', 'Juniper salve', 'Veil walker'],
    ['Orbital', 'Flight crew', 'Low gravity', 'Pressure patch', 'Starborn'],
    ['Augmented', 'Grid runner', 'Signal sense', 'Nanite vial', 'Ghost'],
    ['Human', 'Archivist', 'Lucid dreamer', 'Salt pouch', 'Echo'],
    ['Survivor', 'Border patrol', 'Iron lungs', 'Serum', 'Carrier'],
] as const;

export function characterRules(theme: number, classes: string[], blank = false): RosterRules {
    const [species, background, trait, item, transformation] = roots[theme];
    return {
        creation: 'Free',
        slots: blank ? 1 : 3,
        simultaneous: !blank,
        companions: !blank,
        sharing: false,
        imports: false,
        classless: false,
        species: blank ? [] : [species, 'Outsider'],
        backgrounds: blank ? [] : [background, 'Wanderer'],
        traits: blank ? [] : [trait, 'Steady hand'],
        points: blank ? 0 : 3,
        presets: blank
            ? []
            : classes.map((role, i) => ({
                  name: ['Ember', 'Flint', 'Reed'][i] ?? role,
                  class: role,
                  origin: {
                      species,
                      background,
                      trait_name: trait,
                      attributes: [i === 0 ? 2 : 0, i === 1 ? 2 : 0, i === 2 ? 2 : 0],
                  },
              })),
        talents: blank
            ? []
            : [
                  { name: 'Sure footing', skill: 'Finesse', level: 1, class: null, cost: 1, prerequisite: null },
                  { name: 'Field tactics', skill: 'Force', level: 2, class: null, cost: 2, prerequisite: 0 },
                  { name: 'Second sight', skill: 'Insight', level: 3, class: null, cost: 2, prerequisite: 0 },
              ],
        items: blank
            ? []
            : [
                  { name: item, strength: 6, effect: theme === 4 ? 'Antidote' : 'Heal' },
                  { name: 'Splint', strength: 1, effect: 'Mend' },
              ],
        xp_step: 10,
        level_cap: 10,
        skill_cap: 5,
        uses_per_rank: blank ? 0 : 4,
        chapter_xp: 12,
        victory_xp: 10,
        supply_loss: 50,
        wounds: false,
        transformation,
    };
}

// Only identity and point allocation travel between games.
export function exportIdentity(theme: number, actor: { name: string; class: string; build: Build }) {
    return {
        mode: 'Import',
        theme,
        hero: { name: actor.name, class: actor.class, origin: actor.build.origin },
    } satisfies Profile;
}

import type { Skill } from './Chapters';
export const attacks = ['Strike', 'Poison', 'Plunder'] as const;
export const techniques = ['Assault', 'Drain', 'Riposte', 'Mend'] as const;
export type Enemy = {
    name: string;
    region: number;
    at: number | null;
    health: number;
    damage: number;
    attack: string;
    effect: (typeof attacks)[number];
    experience: number;
    supplies: number;
    item: number | null;
};
export type Ability = {
    name: string;
    skill: Skill;
    effect: (typeof techniques)[number];
    cost: number;
    power: number;
    level: number;
    class: number | null;
    talent: number | null;
};
export type Available = Omit<Ability, 'level' | 'class' | 'talent'> & { index: number };
export type Entrance = { region: number; at: number };
export type Passage = { name: string; from: Entrance; to: Entrance };
export type Departure = { name: string; region: number };
export type Adventure = { adversaries: Enemy[]; abilities: Ability[]; passages: Passage[] };
export const blankAdventure = (): Adventure => ({ adversaries: [], abilities: [], passages: [] });
export const enemy = (region: number): Enemy => ({
    region,
    at: null,
    name: 'Sentinel',
    attack: 'Ambush',
    effect: 'Strike',
    health: 12,
    damage: 3,
    experience: 10,
    supplies: 1,
    item: null,
});
export const ability = (): Ability => ({
    name: 'Counterstroke',
    effect: 'Riposte',
    skill: 'Finesse',
    power: 6,
    cost: 1,
    level: 1,
    class: null,
    talent: null,
});

const signature = [
    ['Thorn knight', 'Briar lash', 'Sunlit blade'],
    ['Void walker', 'Plasma lance', 'Pulse shield'],
    ['Data courier', 'Signal theft', 'Countertrace'],
    ['Night watchman', 'Chill touch', 'Candle ward'],
    ['Fever scout', 'Contagion', 'Field medicine'],
] as const;
export function encounters(theme: number): Adventure {
    const [name, attack, move] = signature[theme];
    return {
        adversaries: [
            {
                ...enemy(1),
                name,
                attack,
                health: 15,
                experience: 14,
                effect: theme === 4 ? 'Poison' : theme === 2 ? 'Plunder' : 'Strike',
            },
        ],
        abilities: [{ ...ability(), name: move, effect: theme === 4 ? 'Mend' : theme === 3 ? 'Drain' : 'Riposte' }],
        passages: [],
    };
}

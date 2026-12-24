import type { Channel } from './audiences';
import type { Available, Departure } from './adventure';
import type { CharacterAction, Build, RosterFrame } from './characters';
import type { Life, Order } from './Society';
import type { Cast } from './Dice';
import type { Skill } from './Chapters';
import type { PlayerControls, Stance, Tactic } from './Tactics';
import type { Tile } from './world';

type Character = {
    primary?: boolean;
    cover: boolean;
    id: number;
    name: string;
    hp: number;
    at: number;
    party: number | null;
};
type Actor = Omit<Character, 'id'> & {
    build: Build;
    journey: {
        inventory: string[];
        skills: number[];
        standing: Record<string, number>;
        contacts: Record<string, number>;
        clues: number[];
    };
    class: string;
    region: number;
    supplies: number;
    infected: boolean;
    xp: number;
    resting: number | null;
    stance: Stance;
    follow: number | null;
    journal: string[];
};
export type View = {
    life: Life;
    chapter: null | {
        title: string;
        faction: string;
        resolved: boolean;
        choices: { label: string; method: Skill; cost: number }[];
    };
    actor: Actor;
    level: number;
    others: Character[];
    cells: (Tile | null)[];
    heights: number[];
    tactics: PlayerControls;
    sight: boolean[];
    routes: string[];
    visited: number[];
    departures: Departure[] | null;
    combat: null | {
        at: number;
        hp: number;
        turn: boolean;
        remaining: number;
        enemy: string;
        attack: string | null;
        abilities: Available[];
    };
    time: number;
    weather: string;
    quest: string;
    completed: boolean;
    paused: boolean;
    theme: number;
    pvp: boolean;
    global: boolean;
    clock: number;
};
export type Frame = RosterFrame & {
    title: string;
    channel: string;
    epoch: number;
    manager: boolean;
    classes: string[];
    customize: boolean;
    view: View | null;
};
export type Action =
    | { kind: 'Tactic'; order: Tactic }
    | { kind: 'Ability'; index: number }
    | CharacterAction
    | { kind: 'Challenge'; resident: number }
    | { kind: 'Living'; order: Order }
    | Cast
    | { kind: 'Resolve'; choice: number }
    | { kind: 'Train'; skill: Skill }
    | { kind: 'Move'; to: number }
    | { kind: 'Travel'; region: number }
    | { kind: 'Inspect' | 'Interact'; at: number }
    | { kind: 'Strike' | 'Defend' | 'Flee' | 'Rest' | 'Treat' | 'Heartbeat' | 'Leave' }
    | { kind: 'Party' | 'Follow'; leader: number | null }
    | { kind: 'Duel' | 'Assist'; target: number }
    | { kind: 'Roll'; count: number; faces: number; share: boolean }
    | { kind: 'Speak'; channel: Channel; text: string };

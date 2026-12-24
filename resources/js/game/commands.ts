import { skills, type Skill } from './Chapters';
import type { Available, Departure } from './adventure';
import type { Life, Order } from './Society';
import type { Stance } from './Tactics';
import { blocks, neighbors, width, type Tile } from './world';

// The command language cannot send messages, grant control, consent to PvP or
// issue attacks against other players. Only expose the supported order variants.
type SafeOrder = Extract<Order, { kind: 'Talk' | 'Gift' | 'Begin' | 'Language' | 'Tune' }> | { kind: 'Disguise' };
export type Command =
    | { kind: 'Move'; to: number }
    | { kind: 'Travel'; region: number }
    | { kind: 'Inspect' | 'Interact'; at: number }
    | { kind: 'Rest' | 'Treat' | 'Strike' | 'Defend' | 'Flee' }
    | { kind: 'Party' | 'Follow'; leader: number | null }
    | { kind: 'Assist'; target: number }
    | { kind: 'Roll'; count: number; faces: number; share: boolean }
    | { kind: 'Train'; skill: Skill }
    | { kind: 'Living'; order: SafeOrder }
    | { kind: 'Challenge'; resident: number }
    | { kind: 'Ability'; index: number }
    | { kind: 'Resolve'; choice: number }
    | { kind: 'Tactic'; order: 'Search' | { Sneak: boolean } | { Formation: Stance['formation'] } };

type Plan = { enabled: boolean; cost: number };
type Resident = Pick<Life['residents'][number], 'id' | 'at' | 'name' | 'close' | 'hostile'>;
interface Scene {
    actor: { at: number; region: number; party: number | null; supplies?: number };
    others: { id: number; at: number; party: number | null; name: string; hp: number }[];
    routes: string[];
    cells: (Tile | null)[];
    sight: boolean[];
    departures?: Departure[] | null;
    life?: {
        residents: Resident[];
        craft?: Plan;
        research?: Plan;
        training?: Plan;
        travel?: Plan;
        disguise?: boolean;
        masked?: boolean;
        learned?: number[];
        languages?: string[];
        radio?: boolean;
    };
    chapter?: { resolved: boolean; choices: { label: string; cost: number }[] } | null;
    combat?: { turn: boolean; abilities: Pick<Available, 'name' | 'index' | 'cost'>[] } | null;
    tactics?: { stealth: boolean };
}
const steps = { north: -width, south: width, west: -1, east: 1 } as const;
const plain = ['Rest', 'Treat', 'Strike', 'Defend', 'Flee'] as const;
const formations = ['Trail', 'Left', 'Right', 'Rear'] as const;

function direction(at: number, word: string) {
    if (!Object.hasOwn(steps, word)) return;
    const next = at + steps[word as keyof typeof steps];
    if (neighbors(at).includes(next)) return next;
}
function visibleTile(input: string, view: Scene) {
    const pos = view.actor.at;
    const at = input === 'here' ? pos : direction(pos, input);
    if (at !== undefined) return view.sight[at] ? at : undefined;
    const coords = /^(\d{1,2}),(\d{1,2})$/.exec(input);
    if (coords) {
        const col = Number(coords[1]),
            row = Number(coords[2]);
        const index = (row - 1) * width + col - 1;
        return col >= 1 && col <= width && row >= 1 && view.sight[index] ? index : undefined;
    }
    const matches = [pos, ...neighbors(pos)].filter((i) => view.sight[i] && view.cells[i]?.toLowerCase() === input);
    if (matches.length === 1) return matches[0];
}

// Names must resolve to exactly one visible person across both lists. Never
// fall back to an array index, a raw actor ID or the first prefix match.
function person(verb: string, name: string, view: Scene): Command | null {
    if (!/\p{L}/u.test(name)) return null;
    const players = view.others.filter((p) => p.name.toLowerCase() === name && view.sight[p.at]);
    const residents = (view.life?.residents ?? []).filter((r) => r.name.toLowerCase() === name && view.sight[r.at]);
    if (players.length + residents.length !== 1) return null;
    const { at, party, supplies } = view.actor;
    const target = players[0] ?? residents[0];
    if (target.at !== at && !neighbors(at).includes(target.at)) return null;
    if (players.length) {
        const player = players[0];
        if (verb === 'revive' && player.hp === 0 && supplies !== 0) return { kind: 'Assist', target: player.id };
        if (verb === 'follow' && party === player.id) return { kind: 'Follow', leader: player.id };
        if (verb === 'party join' && party === null && player.party === player.id)
            return { kind: 'Party', leader: player.id };
        return null;
    }
    const resident = residents[0];
    if (!resident.close) return null;
    if (verb === 'challenge' && resident.hostile) return { kind: 'Challenge', resident: resident.id };
    if (verb === 'talk' || (verb === 'gift' && (supplies ?? 0) > 0))
        return { kind: 'Living', order: { kind: verb === 'talk' ? 'Talk' : 'Gift', resident: resident.id } };
    return null;
}

function option(input: string, labels: string[]) {
    if (/^[1-9]\d?$/.test(input)) return Number(input) - 1;
    const matches = labels.flatMap((label, i) => (label.toLowerCase() === input ? [i] : []));
    return matches.length === 1 ? matches[0] : -1;
}

function activity(word: string, view: Scene): Command | null {
    const { at, supplies = 0 } = view.actor;
    const life = view.life;
    if (word === 'disguise' && life?.disguise && !life.masked && supplies > 0)
        return { kind: 'Living', order: { kind: 'Disguise' } };
    if (life?.radio && /^tune [0-8]$/.test(word))
        return { kind: 'Living', order: { kind: 'Tune', frequency: Number(word.slice(5)) } };
    if (word.startsWith('language ') && life?.languages) {
        const index = option(word.slice(9), life.languages);
        if (life.learned?.includes(index)) return { kind: 'Living', order: { kind: 'Language', index } };
    }
    if (view.cells[at] !== 'Camp') return null;
    const skill = skills.find((skill) => word === 'train ' + skill.toLowerCase());
    if (skill && (!life?.training || (life.training.enabled && life.training.cost <= supplies)))
        return { kind: 'Train', skill };
    if (word === 'craft' || word === 'research') {
        const plan = life?.[word];
        if (plan?.enabled && plan.cost <= supplies)
            return { kind: 'Living', order: { kind: 'Begin', task: word === 'craft' ? 'Craft' : 'Research' } };
    }
    return null;
}

export function parseCommand(raw: string, view: Scene, self: number): Command | null {
    if (raw.length > 200 || /[\r\n;]/.test(raw)) return null;
    const word = raw.trim().replace(/^\//, '').trim().toLowerCase();
    const verb = plain.find((action) => action.toLowerCase() === word);
    if (verb) return { kind: verb };
    const { at, party, supplies = 0 } = view.actor;
    const dice = /^roll ([1-9]\d?)d([1-9]\d{0,3})$/.exec(word);
    if (dice) {
        const count = Number(dice[1]),
            faces = Number(dice[2]);
        if (count <= 20 && faces >= 2 && faces <= 1000) return { kind: 'Roll', count, faces, share: true };
    }
    if (view.combat) {
        if (!view.combat.turn || !word.startsWith('ability ')) return null;
        const moves = view.combat.abilities.filter((m) => m.name.toLowerCase() === word.slice(8));
        return moves.length === 1 && moves[0].cost <= supplies ? { kind: 'Ability', index: moves[0].index } : null;
    }
    const to = direction(at, word.replace(/^move /, ''));
    if (to !== undefined && view.sight[to] && !blocks(view.cells[to])) return { kind: 'Move', to };
    const tile = /^(inspect|interact) (.+)$/.exec(word);
    if (tile) {
        const target = visibleTile(tile[2], view);
        if (target === undefined) return null;
        if (tile[1] === 'inspect') return { kind: 'Inspect', at: target };
        return target === at || neighbors(at).includes(target) ? { kind: 'Interact', at: target } : null;
    }
    if (word.startsWith('choose ') && view.chapter && !view.chapter.resolved) {
        const choices = view.chapter.choices;
        const choice = option(
            word.slice(7),
            choices.map((c) => c.label),
        );
        return choices[choice] && choices[choice].cost <= supplies ? { kind: 'Resolve', choice } : null;
    }
    const route = /^travel (.+)$/.exec(word);
    if (route) {
        const region = option(route[1], view.routes);
        const travel = view.life?.travel;
        if (
            region >= 0 &&
            region < view.routes.length &&
            region !== view.actor.region &&
            (!view.departures || view.departures.some((p) => p.region === region)) &&
            (!travel || (travel.enabled && travel.cost <= supplies)) &&
            ['Camp', 'Exit'].includes(view.cells[at] ?? '')
        )
            return { kind: 'Travel', region };
        return null;
    }
    if (word === 'party create' && party === null) return { kind: 'Party', leader: self };
    if (word === 'party leave' && party !== null) return { kind: 'Party', leader: null };
    if (word === 'follow' && party !== null && party !== self) return { kind: 'Follow', leader: party };
    if (word === 'unfollow') return { kind: 'Follow', leader: null };
    const named = /^(party join|revive|follow|talk|gift|challenge) (.+)$/.exec(word);
    if (named) return person(named[1], named[2], view);
    const formation = formations.find((f) => word === 'formation ' + f.toLowerCase());
    if (formation) return { kind: 'Tactic', order: { Formation: formation } };
    if (view.tactics?.stealth) {
        if (word === 'search') return { kind: 'Tactic', order: 'Search' };
        if (word === 'sneak' || word === 'reveal') return { kind: 'Tactic', order: { Sneak: word === 'sneak' } };
    }
    return activity(word, view);
}

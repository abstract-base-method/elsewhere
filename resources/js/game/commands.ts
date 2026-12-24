import { skills, type Skill } from './Chapters';
import { blocks, neighbors, width, type Tile } from './world';

export type Command =
    | { kind: 'Move'; to: number }
    | { kind: 'Travel'; region: number }
    | { kind: 'Inspect' | 'Interact'; at: number }
    | { kind: 'Rest' | 'Treat' | 'Strike' | 'Defend' | 'Flee' }
    | { kind: 'Party' | 'Follow'; leader: number | null }
    | { kind: 'Assist'; target: number }
    | { kind: 'Roll'; count: number; faces: number; share: boolean }
    | { kind: 'Train'; skill: Skill };

interface Scene {
    actor: { at: number; region: number; party: number | null };
    others: { id: number; at: number; party: number | null; name: string; hp: number }[];
    routes: string[];
    cells: (Tile | null)[];
    sight: boolean[];
}
const steps = { north: -width, south: width, west: -1, east: 1 } as const;
const plain = ['Rest', 'Treat', 'Strike', 'Defend', 'Flee'] as const;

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

// Typed input and confirmed AI replies share this finite grammar. All target
// ids come from the visible scene, never from model output or chat text.
export function parseCommand(raw: string, view: Scene, self: number): Command | null {
    if (raw.length > 200 || /[\r\n]/.test(raw)) return null;
    const word = raw.trim().replace(/^\//, '').trim().toLowerCase();
    const verb = plain.find((action) => action.toLowerCase() === word);
    if (verb) return { kind: verb };
    const { at, party } = view.actor;
    const to = direction(at, word.replace(/^move /, ''));
    if (to !== undefined && view.sight[to] && !blocks(view.cells[to])) return { kind: 'Move', to };
    const tile = /^(inspect|interact) (.+)$/.exec(word);
    if (tile) {
        const target = visibleTile(tile[2], view);
        if (target === undefined) return null;
        if (tile[1] === 'inspect') return { kind: 'Inspect', at: target };
        return target === at || neighbors(at).includes(target) ? { kind: 'Interact', at: target } : null;
    }
    const route = /^travel (.+)$/.exec(word);
    if (route) {
        const name = route[1];
        const found = view.routes.flatMap((route, i) => (route.toLowerCase() === name ? [i] : []));
        const region = /^[1-9]\d?$/.test(name) ? Number(name) - 1 : found.length === 1 ? found[0] : -1;
        if (
            region >= 0 &&
            region < view.routes.length &&
            region !== view.actor.region &&
            ['Camp', 'Exit'].includes(view.cells[at] ?? '')
        )
            return { kind: 'Travel', region };
        return null;
    }
    if (word === 'party create' && party === null) return { kind: 'Party', leader: self };
    if (word === 'party leave' && party !== null) return { kind: 'Party', leader: null };
    if (word === 'follow' && party !== null && party !== self) return { kind: 'Follow', leader: party };
    if (word === 'unfollow') return { kind: 'Follow', leader: null };
    const named = /^(party join|revive) (.+)$/.exec(word);
    if (named) {
        const candidates = view.others.filter(
            (other) =>
                other.name.toLowerCase() === named[2] &&
                view.sight[other.at] &&
                (other.at === at || neighbors(at).includes(other.at)),
        );
        if (candidates.length !== 1) return null;
        const target = candidates[0];
        if (named[1] === 'revive' && target.hp === 0) return { kind: 'Assist', target: target.id };
        if (named[1] === 'party join' && party === null && target.party === target.id)
            return { kind: 'Party', leader: target.id };
        return null;
    }
    const dice = /^roll ([1-9]\d?)d([1-9]\d{0,3})$/.exec(word);
    if (dice) {
        const count = Number(dice[1]),
            faces = Number(dice[2]);
        if (count <= 20 && faces >= 2 && faces <= 1000) return { kind: 'Roll', count, faces, share: true };
    }
    const skill = skills.find((skill) => word === 'train ' + skill.toLowerCase());
    if (skill) return { kind: 'Train', skill };
    return null;
}

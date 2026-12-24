import { neighbors, path, width, type Tile } from './world';

export const actions = {
    Guard: 'Engage guard',
    Guide: 'Ask guide',
    Gate: 'Try lock',
    Ruin: 'Recover relic',
    Cache: 'Open cache',
    Beacon: 'Activate beacon',
} satisfies Partial<Record<Tile, string>>;

export function canInteract(tile: Tile | null): tile is keyof typeof actions {
    return tile !== null && Object.hasOwn(actions, tile);
}

export function route(cells: (Tile | null)[], from: number, target: number, approach: boolean) {
    if (!cells[target] || from === target) return [];
    if (!approach) return path(cells, from, target);
    // The server accepts interaction from the same cell or one orthogonal step away.
    if (neighbors(target).includes(from)) return [];
    return (
        neighbors(target)
            .map((i) => path(cells, from, i))
            .filter((r) => r.length)
            .sort((a, b) => a.length - b.length)[0] ?? []
    );
}

export function cursorStep(i: number, key: string) {
    const column = i % width;
    if (key === 'Home') return i - column;
    if (key === 'End') return i - column + width - 1;
    const step: Record<string, number> = { ArrowUp: -width, ArrowLeft: -1, ArrowRight: 1, ArrowDown: width };
    if (!Object.hasOwn(step, key)) return;
    const next = i + step[key];
    return neighbors(i).includes(next) ? next : i;
}
export const center = (index: number) => ({ x: (index % width) + 0.5, y: Math.floor(index / width) + 0.5 });
export function camera(space: number, world: number, focus: number) {
    if (space >= world) return (space - world) / 2;
    return Math.min(0, Math.max(space - world, space / 2 - focus));
}

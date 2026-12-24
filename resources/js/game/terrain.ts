import { neighbors, size, start, width, type Tile, type Region } from './world';

export type Area = { left: number; top: number; right: number; bottom: number };
export const whole: Area = { left: 1, top: 1, right: width, bottom: size / width };
const terrain = new Set<Tile>(['Floor', 'Grove', 'Water', 'Wall']);

export function withinMap({ left, top, right, bottom }: Area) {
    return (
        [left, top, right, bottom].every(Number.isInteger) &&
        1 <= left &&
        left <= right &&
        right <= width &&
        1 <= top &&
        top <= bottom &&
        bottom <= size / width
    );
}

export function mergeTerrain(region: Region, tiles: Tile[], area: Area, source: 'seed' | 'draft') {
    if (!withinMap(area) || tiles.length !== size) return region.tiles;
    const locked = new Set(region.locked);
    return region.tiles.map((current, i) => {
        const x = (i % width) + 1;
        const y = Math.floor(i / width) + 1;
        if (i === start || locked.has(i) || x < area.left || x > area.right || y < area.top || y > area.bottom)
            return current;
        if (source === 'draft' && (!terrain.has(current) || !terrain.has(tiles[i]))) return current;
        return tiles[i];
    });
}

// Gates and guards can be opened or defeated. Guides are reached from a neighboring tile.
function routes(tiles: Tile[]) {
    const reached = new Set([start]);
    for (const position of reached) {
        for (const next of neighbors(position)) {
            if (!['Wall', 'Water', 'Guide'].includes(tiles[next])) reached.add(next);
        }
    }
    return reached;
}

export function cutsRoutes(before: Tile[], after: Tile[]) {
    const old = routes(before),
        next = routes(after);
    if (next.size <= 1) return true;
    return before.some((tile, i) => {
        if (terrain.has(tile)) return false;
        if (tile === 'Guide') return neighbors(i).some((p) => old.has(p)) && !neighbors(i).some((p) => next.has(p));
        return old.has(i) && !next.has(i);
    });
}

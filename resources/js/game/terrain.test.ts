import { expect, it } from 'vite-plus/test';
import { cutsRoutes, mergeTerrain, whole, withinMap } from './terrain';
import { size, start, width, type Region, type Tile } from './world';

const fill = (tile: Tile): Tile[] => Array<Tile>(size).fill(tile);

it('preserves locked work, camp, encounter tiles and out-of-area cells', () => {
    const region: Region = { name: 'Dunes', tiles: fill('Floor'), locked: [0] };
    region.tiles[start] = 'Camp';
    region.tiles[1] = 'Guide';
    const area = { left: 1, right: 3, top: 1, bottom: 1 };
    const merged = mergeTerrain(region, fill('Grove'), area, 'draft');
    expect(merged.slice(0, 4)).toEqual(['Floor', 'Guide', 'Grove', 'Floor']);
    expect(merged[width]).toBe('Floor');
    expect(mergeTerrain(region, fill('Grove'), whole, 'draft')[start]).toBe('Camp');
    expect(mergeTerrain(region, fill('Cache'), whole, 'draft')).toEqual(region.tiles);
    expect(mergeTerrain(region, fill('Wall'), area, 'seed').slice(0, 4)).toEqual(['Floor', 'Wall', 'Wall', 'Floor']);
    expect(region.tiles[2]).toBe('Floor');
});

it('rejects invalid bounds and notices a blocked route', () => {
    expect(withinMap({ ...whole, right: 17 })).toBe(false);
    expect(withinMap({ ...whole, left: 5, right: 4 })).toBe(false);
    const before = fill('Floor');
    before[start] = 'Camp';
    before[0] = 'Beacon';
    const after = before.slice();
    after[1] = 'Wall';
    after[width] = 'Water';
    expect(cutsRoutes(before, after)).toBe(true);
    after[width] = 'Grove';
    expect(cutsRoutes(before, after)).toBe(false);
});

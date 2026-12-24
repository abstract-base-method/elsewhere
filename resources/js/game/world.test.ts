import { expect, it } from 'vite-plus/test';
import { preset, path, neighbors, themes, size, start } from './world';

it('builds five repeatable and editable worlds', () => {
    themes.forEach((_, i) => {
        const first = preset(i, 27);
        expect(first.chapters).toHaveLength(first.regions.length);
        expect(new Set(first.chapters?.map((c) => c.objective)).size).toBe(first.regions.length);
        expect(first.regions.every((r) => r.tiles.includes('Beacon'))).toBe(true);
        expect(first).toEqual(preset(i, 27));
        expect(first.regions[0].tiles).toHaveLength(size);
        expect(first.regions[0].tiles[start]).toBe('Camp');
        expect(preset(i, 28)).not.toEqual(first);
    });
});
it('never routes through hidden terrain or wraps rows', () => {
    expect(neighbors(15)).not.toContain(16);
    expect(path(['Floor', null, 'Floor'], 0, 2)).toEqual([]);
    expect(path(['Camp', 'Floor', 'Gate'], 0, 2)).toEqual([]);
    expect(path(['Camp', 'Floor', 'Floor'], 0, 2)).toEqual([1, 2]);
});

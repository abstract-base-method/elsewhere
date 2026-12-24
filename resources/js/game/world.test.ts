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
it('seeds connected residents and local stories without sharing editor state', () => {
    themes.forEach((_, i) => {
        const first = preset(i, 1),
            second = preset(i, 1);
        const living = first.settings.living!;
        expect(living.residents.length).toBeGreaterThan(1);
        expect(living.residents[0].faction).toBe(living.residents[1].faction);
        expect(living.errands.some((e) => e.shared)).toBe(true);
        expect(living.errands.some((e) => !e.shared)).toBe(true);
        expect(living.calendar[0].repeat).toBe('Weekly');
        const dependency = living.errands.find((e) => e.loss)?.loss;
        expect(living.residents[dependency!.resident].hostile).toBe(true);
        living.residents.pop();
        expect(living.residents).not.toEqual(second.settings.living?.residents);
        expect(preset(i, 1, true).settings.living?.residents).toEqual([]);
    });
});

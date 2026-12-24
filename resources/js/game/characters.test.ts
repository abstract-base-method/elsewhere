import { expect, it } from 'vite-plus/test';
import { emptyOrigin, exportIdentity } from './characters';
import { preset, themes } from './world';

it('keeps each setting’s sample characters within their class and point limits', () => {
    themes.forEach((_, index) => {
        const { roster, classes } = preset(index, 1);
        expect(roster?.presets.map((h) => h.class)).toEqual(classes);
        for (const hero of roster!.presets) {
            expect(hero.origin.attributes.reduce((a, b) => a + b)).toBeLessThanOrEqual(roster!.points);
            expect(roster!.species).toContain(hero.origin.species);
        }
        expect(roster).toMatchObject({ sharing: false, imports: false });
        expect(preset(index, 1, true).roster).toMatchObject({ slots: 1, presets: [], items: [], talents: [] });
    });
});

it('exports only identity and point choices', () => {
    const origin = emptyOrigin();
    const hero = {
        name: 'Compass',
        class: 'Guide',
        journal: ['Private'],
        xp: 100,
        build: {
            origin,
            uses: [3, 0, 0],
            talents: [1],
            items: [0],
            wounds: 1,
            transformed: false,
            companion: true,
            fallen: false,
        },
    };
    expect(exportIdentity(2, hero)).toEqual({
        mode: 'Import',
        theme: 2,
        hero: { name: 'Compass', class: 'Guide', origin },
    });
});

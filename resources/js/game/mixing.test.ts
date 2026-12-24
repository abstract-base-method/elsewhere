import { expect, it } from 'vite-plus/test';
import { combine, parts, readBlueprint } from './mixing';
import { preset } from './world';
import { figures, miniatures, matches, position } from './builtins';

it('mixes only selected sections and keeps editable copies independent', () => {
    const current = preset(0, 20);
    const source = preset(3, 41);
    const result = combine(current, source, new Set(['maps', 'story', 'characters']));
    expect(result.regions).toEqual(source.regions);
    expect(result.seed).toBe(source.seed);
    expect(result.objective).toBe(source.objective);
    expect(result.classes).toEqual(source.classes);
    expect(result.roster?.presets).toEqual(source.roster?.presets);
    expect(result.roster?.items).toEqual(current.roster?.items);
    expect(result.theme).toBe(current.theme);
    expect(result.chapters).toEqual(current.chapters);
    expect(result.settings).toEqual(current.settings);
    result.regions[0].name = 'Changed';
    expect(source.regions[0].name).not.toBe('Changed');
    expect(current.regions[0].name).not.toBe('Changed');
});

it('can mix items alone, and nested mechanics stay independent', () => {
    const current = preset(0, 1);
    const source = preset(4, 17);
    Object.assign(current.settings, { example: { enabled: true } });
    Object.assign(source.settings, { example: { enabled: false } });
    expect(parts(source).some((p) => p.key === 'settings.example')).toBe(true);
    const result = combine(current, source, new Set(['items', 'mechanics']));
    expect(result.roster?.items).toEqual(source.roster?.items);
    expect(result.roster?.presets).toEqual(current.roster?.presets);
    expect(result.settings).toMatchObject({ example: { enabled: true } });
    const nested = combine(current, source, new Set(['settings.example']));
    expect(nested.settings).toMatchObject({ example: { enabled: false } });
    expect(nested.settings.death).toBe(current.settings.death);
});

it('uses the server-normalized file and rejects oversize or malformed files', async () => {
    const normalized = preset(1, 42);
    const valid = async () => normalized;
    const file = (text: string) => new File([text], 'world.json');
    expect(await readBlueprint(file('{"extra":"not in result"}'), valid)).toBe(normalized);
    await expect(readBlueprint(file('bad'), valid)).rejects.toThrow('JSON');
    await expect(readBlueprint(file(' '.repeat(150001)), valid)).rejects.toThrow('150 KB');
    await expect(
        readBlueprint(file('{}'), async () => {
            throw Error('Missing regions');
        }),
    ).rejects.toThrow('Missing regions');
});

it('finds the same twelve atlas entries that Grid renders', () => {
    expect(new Set(figures).size).toBe(12);
    expect(position(0)).toBe('0% 0%');
    expect(position(11)).toBe('100% 100%');
    expect(miniatures.filter((icon) => matches(icon, 'PLAYER character')).map((icon) => icon.slot)).toEqual(['Hero']);
    expect(miniatures.filter((icon) => matches(icon, 'ally'))).toHaveLength(1);
});

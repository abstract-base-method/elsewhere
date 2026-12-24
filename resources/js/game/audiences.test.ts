import { expect, it } from 'vite-plus/test';
import { audiences } from './audiences';
const friend = { id: 4, name: 'Moss' };
const scene = {
    actor: { party: 2, region: 0 },
    others: [friend],
    global: true,
    life: {
        allow_local: true,
        allow_party: true,
        radio: true,
        frequency: 30,
        telepathy: true,
        ooc: true,
        letters: true,
        addresses: [friend],
        allow_direct: true,
    },
};

it('keeps letters and direct messages distinct and removes unavailable targets', () => {
    const before = audiences(scene);
    expect(before.get('@4')?.channel).toEqual({ Direct: 4 });
    expect(before.get('!4')?.channel).toEqual({ Letter: 4 });
    const after = audiences({ ...scene, others: [] });
    expect(after.has('@4')).toBe(false);
    expect(after.get('!4')?.channel).toEqual({ Letter: 4 });
});
it('requires a new selection when the local, party or radio audience changes', () => {
    const after = audiences({ ...scene, actor: { party: 3, region: 1 }, life: { ...scene.life, frequency: 7 } });
    for (const key of ['Local-0', 'Whisper-0', 'Shout-0', 'Party-2', 'Telepathy-2', 'Radio-30']) {
        expect(audiences(scene).has(key)).toBe(true);
        expect(after.has(key)).toBe(false);
    }
    expect(after.get('Radio-7')?.channel).toBe('Radio');
    expect(after.get('Global')?.channel).toBe('Global');
});

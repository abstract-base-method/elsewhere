import { expect, it } from 'vite-plus/test';
import { camera, cursorStep, route } from './navigation';
import { size, type Tile } from './world';

it('previews the nearest usable edge without stepping on a target or routing through fog', () => {
    const cells = Array<Tile | null>(size).fill(null);
    for (const i of [98, 99, 100, 116, 117]) cells[i] = 'Floor';
    cells[101] = 'Guard';
    expect(route(cells, 98, 101, true)).toEqual([99, 100]);
    expect(route(cells, 100, 101, true)).toEqual([]);
    expect(route(cells, 98, 116, false)).toEqual([99, 100, 116]);
    cells[100] = 'Water';
    expect(route(cells, 98, 101, true)).toEqual([]);
    expect(route(cells, 98, 83, true)).toEqual([]);
});
it('preserves row boundaries and keys used for moving instead of looking', () => {
    expect(cursorStep(15, 'ArrowRight')).toBe(15);
    expect(cursorStep(16, 'ArrowLeft')).toBe(16);
    expect(cursorStep(0, 'ArrowUp')).toBe(0);
    expect(cursorStep(190, 'ArrowDown')).toBe(190);
    expect(cursorStep(19, 'Home')).toBe(16);
    expect(cursorStep(19, 'End')).toBe(31);
    expect(cursorStep(19, 'w')).toBeUndefined();
});
it('keeps camera edges in frame and centers smaller maps', () => {
    expect(camera(400, 900, 40)).toBe(0);
    expect(camera(400, 900, 780)).toBe(-500);
    expect(camera(400, 900, 400)).toBe(-200);
    expect(camera(900, 400, 200)).toBe(250);
});

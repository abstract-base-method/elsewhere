import { expect, it } from 'vite-plus/test';
import { parseCommand } from './commands';
import { size, start, width, type Tile } from './world';

function scene() {
    const cells = Array<Tile | null>(size).fill('Floor');
    cells[start] = 'Camp';
    cells[start + 1] = 'Cache';
    cells[start - 1] = 'Wall';
    return {
        actor: { at: start, region: 0, party: null as number | null },
        routes: ['Camp', 'North Pass'],
        others: [{ id: 8, name: 'Ash Green', at: start + 1, party: 8, hp: 20 }],
        cells,
        sight: Array<boolean>(size).fill(true),
    };
}

it('uses one grammar for typed and interpreted actions', () => {
    const frame = scene();
    for (const input of ['north', '/North', 'move north'])
        expect(parseCommand(input, frame, 1)).toEqual({ kind: 'Move', to: start - width });
    expect(parseCommand('interact east', frame, 1)).toEqual({ kind: 'Interact', at: start + 1 });
    expect(parseCommand('/inspect 3,7', frame, 1)).toEqual({ kind: 'Inspect', at: start });
    expect(parseCommand('/train finesse', frame, 1)).toEqual({ kind: 'Train', skill: 'Finesse' });
    expect(parseCommand('/roll 2d6', frame, 1)).toEqual({ kind: 'Roll', count: 2, faces: 6, share: true });
    expect(parseCommand('/treat', frame, 1)).toEqual({ kind: 'Treat' });
    expect(parseCommand('/defend', frame, 1)).toEqual({ kind: 'Defend' });
});

it('resolves a unique route only from a departure tile', () => {
    const frame = scene();
    for (const input of ['travel 2', '/travel north pass'])
        expect(parseCommand(input, frame, 1)).toEqual({ kind: 'Travel', region: 1 });
    frame.routes.push('North Pass');
    expect(parseCommand('travel north pass', frame, 1)).toBeNull();
    frame.actor.at = start + width;
    expect(parseCommand('/travel 2', frame, 1)).toBeNull();
});

it('resolves names to nearby characters, rejects ambiguous and hidden targets', () => {
    const frame = scene();
    expect(parseCommand('party create', frame, 1)).toEqual({ kind: 'Party', leader: 1 });
    expect(parseCommand('/party join ash green', frame, 1)).toEqual({ kind: 'Party', leader: 8 });
    frame.actor.party = 8;
    expect(parseCommand('follow', frame, 1)).toEqual({ kind: 'Follow', leader: 8 });
    expect(parseCommand('/party leave', frame, 1)).toEqual({ kind: 'Party', leader: null });
    frame.actor.party = null;
    frame.others[0].hp = 0;
    expect(parseCommand('revive Ash Green', frame, 1)).toEqual({ kind: 'Assist', target: 8 });
    frame.others.push({ ...frame.others[0], id: 9 });
    expect(parseCommand('/party join Ash Green', frame, 1)).toBeNull();
    frame.others.pop();
    frame.sight[start + 1] = false;
    expect(parseCommand('revive Ash Green', frame, 1)).toBeNull();
    expect(parseCommand('interact east', frame, 1)).toBeNull();
});

it('rejects out-of-range, compound or unsupported input', () => {
    const frame = scene();
    for (const input of [
        '/roll 21d6',
        '/roll 2d1001',
        '/roll 1d1',
        '/travel 0',
        '/travel 90',
        'interact 8,8',
        'inspect 17,1',
        'west',
        '__proto__',
        'move toString',
        '/party join 8',
        'speak local hello',
        'north\nrest',
        '/strike; flee',
        '/restore',
        '/duel 8',
        '{"kind":"Strike"}',
    ])
        expect(parseCommand(input, frame, 1)).toBeNull();
    frame.actor.at = width - 1;
    expect(parseCommand('east', frame, 1)).toBeNull();
});

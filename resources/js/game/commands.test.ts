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

function meeting() {
    const context = scene();
    return {
        ...context,
        actor: { ...context.actor, supplies: 2 },
        life: {
            residents: [{ id: 17, name: 'Old Reed', at: start + 1, hostile: true, close: true }],
            craft: { enabled: true, cost: 1 },
            research: { enabled: true, cost: 2 },
            training: { enabled: true, cost: 1 },
            disguise: true,
            masked: false,
            radio: true,
            languages: ['Harbor speech', 'Runic'],
            learned: [1],
        },
    };
}

it('only targets a uniquely named adjacent resident of the right kind', () => {
    const view = meeting();
    expect(parseCommand('/talk Old Reed', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Talk', resident: 17 } });
    expect(parseCommand('gift old reed', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Gift', resident: 17 } });
    expect(parseCommand('challenge Old Reed', view, 1)).toEqual({ kind: 'Challenge', resident: 17 });
    for (const input of ['talk 17', 'talk Reed', 'challenge Ash Green', 'revive Old Reed', 'party join Old Reed']) {
        expect(parseCommand(input, view, 1)).toBeNull();
    }
    view.actor.supplies = 0;
    expect(parseCommand('gift Old Reed', view, 1)).toBeNull();
    const resident = view.life.residents[0];
    resident.hostile = false;
    expect(parseCommand('challenge Old Reed', view, 1)).toBeNull();
    resident.close = false;
    expect(parseCommand('talk Old Reed', view, 1)).toBeNull();
    resident.close = true;
    resident.name = 'Ash Green';
    expect(parseCommand('talk Ash Green', view, 1)).toBeNull();
    expect(parseCommand('party join Ash Green', view, 1)).toBeNull();
    resident.name = 'Old Reed';
    view.sight[resident.at] = false;
    expect(parseCommand('talk Old Reed', view, 1)).toBeNull();
});

it('uses the server-projected ability index only on an affordable turn', () => {
    const combat = { turn: true, abilities: [{ index: 6, name: 'Sunlit blade', cost: 2 }] };
    const view = { ...meeting(), combat };
    expect(parseCommand('ability Sunlit Blade', view, 1)).toEqual({ kind: 'Ability', index: 6 });
    expect(parseCommand('ability 6', view, 1)).toBeNull();
    expect(parseCommand('ability Sunlit Blade', meeting(), 1)).toBeNull();
    combat.turn = false;
    expect(parseCommand('ability Sunlit Blade', view, 1)).toBeNull();
    combat.turn = true;
    view.actor.supplies = 1;
    expect(parseCommand('ability Sunlit Blade', view, 1)).toBeNull();
    view.actor.supplies = 3;
    combat.abilities.push({ ...combat.abilities[0], index: 8 });
    expect(parseCommand('ability Sunlit Blade', view, 1)).toBeNull();
});

it('resolves only available chapter choices and connected routes', () => {
    const chapter = {
        resolved: false,
        choices: [
            { label: 'Cross the lake', cost: 3 },
            { label: 'Stay here', cost: 1 },
        ],
    };
    const view = { ...meeting(), chapter, departures: [{ name: 'Bridge', region: 1 }] };
    expect(parseCommand('choose 2', view, 1)).toEqual({ kind: 'Resolve', choice: 1 });
    expect(parseCommand('choose stay here', view, 1)).toEqual({ kind: 'Resolve', choice: 1 });
    for (const input of ['choose 0', 'choose 3', 'choose Cross the lake', 'choose here'])
        expect(parseCommand(input, view, 1)).toBeNull();
    chapter.resolved = true;
    expect(parseCommand('choose 2', view, 1)).toBeNull();
    expect(parseCommand('travel 2', view, 1)).toEqual({ kind: 'Travel', region: 1 });
    view.departures.pop();
    expect(parseCommand('travel 2', view, 1)).toBeNull();
});

it('checks activity permissions, language knowledge and costs', () => {
    const view = meeting();
    expect(parseCommand('craft', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Begin', task: 'Craft' } });
    expect(parseCommand('research', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Begin', task: 'Research' } });
    expect(parseCommand('disguise', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Disguise' } });
    expect(parseCommand('tune 0', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Tune', frequency: 0 } });
    expect(parseCommand('language Runic', view, 1)).toEqual({ kind: 'Living', order: { kind: 'Language', index: 1 } });
    view.life.craft.enabled = false;
    view.life.masked = true;
    view.actor.supplies = 1;
    for (const input of ['craft', 'research', 'disguise', 'tune 9', 'language Harbor speech'])
        expect(parseCommand(input, view, 1)).toBeNull();
    view.actor.at = start + width;
    expect(parseCommand('train Force', view, 1)).toBeNull();
});

it('limits named following to the current party leader and excludes unsafe orders', () => {
    const view = { ...meeting(), tactics: { stealth: true } };
    expect(parseCommand('follow Ash Green', view, 1)).toBeNull();
    view.actor.party = 8;
    expect(parseCommand('follow Ash Green', view, 1)).toEqual({ kind: 'Follow', leader: 8 });
    expect(parseCommand('formation left', view, 1)).toEqual({ kind: 'Tactic', order: { Formation: 'Left' } });
    expect(parseCommand('sneak', view, 1)).toEqual({ kind: 'Tactic', order: { Sneak: true } });
    expect(parseCommand('search', view, 1)).toEqual({ kind: 'Tactic', order: 'Search' });
    view.tactics.stealth = false;
    for (const input of [
        'search',
        'sneak',
        'reveal',
        'vote',
        'delegate Ash Green',
        'consent',
        'steal Ash Green',
        'loot Ash Green',
        'sabotage Ash Green',
        'speak hi',
        'gift Old Reed; flee',
        'talk Old Reed\nstrike',
        'party join 8',
    ]) {
        expect(parseCommand(input, view, 1)).toBeNull();
    }
});

import type { Rule } from './world';

export type Resident = {
    name: string;
    faction: string;
    greeting: string;
    region: number;
    home: number;
    work: number;
    routine: 'Patrol' | 'Forage' | 'Day' | 'Night';
    important: boolean;
    dialogue?: boolean;
    hostile?: boolean;
    sight: number;
};
export type Errand = {
    title: string;
    region: number;
    shared: boolean;
    first: Rule['when'];
    final_step: Rule['when'];
    ending: string;
    reward: number;
    requires: [number, number] | null;
    loss?: { resident: number; outcome: string; alternative: Rule['when'] | null } | null;
};
export const repeats = ['Once', 'Daily', 'Weekly', 'Seasonal', 'Yearly'] as const;
export const benefits = ['Notice', 'Supply', 'Heal', 'Cure'] as const;
export type CalendarEvent = {
    day: number;
    hour: number;
    repeat: (typeof repeats)[number];
    benefit: (typeof benefits)[number];
    amount: number;
    region: number | null;
    message: string;
};
export function calendarEvent(): CalendarEvent {
    return {
        day: 1,
        hour: 12,
        repeat: 'Once',
        benefit: 'Notice',
        amount: 1,
        region: null,
        message: 'The midday bell rings.',
    };
}
export type Activity = { minutes: number; cost: number; enabled: boolean; offline: boolean; interrupt: boolean };
function plan(minutes: number, cost: number, offline: boolean): Activity {
    return { minutes, cost, offline, enabled: true, interrupt: true };
}
const hooks = [
    [
        'The Watch',
        'Pip',
        'Smoke means someone is still tending the tower.',
        'The last courier',
        'A ribbon from the caravan flutters above camp.',
    ],
    [
        'Station crew',
        'Unit 12',
        'Emergency power is reserved for the relay.',
        'The missing shift',
        'Your recorder picks up a second heartbeat.',
    ],
    [
        'The Circuit',
        'Echo',
        'I sold the registry a hundred false names.',
        'Ghost account',
        'Your alias is already in circulation.',
    ],
    [
        'The guests',
        'Violet',
        'The porter says I arrived tomorrow.',
        'Late checkout',
        'A room key slips into your pocket. It feels warm.',
    ],
    [
        'The convoy',
        'Rue',
        'The children kept the radio dry.',
        'Family frequency',
        'Someone whistles the tune you taught your brother.',
    ],
];
export function resident(): Resident {
    return {
        name: 'Courier',
        faction: 'The travelers',
        greeting: 'Safe travels.',
        region: 0,
        home: 99,
        work: 103,
        routine: 'Patrol',
        important: false,
        dialogue: true,
        hostile: false,
        sight: 6,
    };
}
export function errand(): Errand {
    return {
        title: 'The first lead',
        region: 0,
        shared: false,
        first: 'Speak',
        final_step: 'Rest',
        ending: 'An old memory returns.',
        reward: 3,
        requires: null,
    };
}
export function society(theme?: number) {
    const residents: Resident[] = [],
        errands: Errand[] = [];
    if (theme !== undefined) {
        const [faction, name, greeting, title, ending] = hooks[theme];
        residents.push(
            { ...resident(), faction, name, greeting, important: true },
            {
                ...resident(),
                faction,
                region: 1,
                name: 'Scout',
                routine: 'Forage',
                greeting: 'Hungry work, keeping a lookout.',
            },
        );
        errands.push(
            { ...errand(), title, ending },
            {
                ...errand(),
                title: 'Secure the route',
                shared: true,
                first: 'Open',
                final_step: 'Defeat',
                ending: 'The way is clear for the next travelers.',
            },
        );
    }
    const calendar: CalendarEvent[] = [];
    if (theme !== undefined) {
        const name = ['The Regent', 'The Overseer', 'The Auditor', 'The Landlord', 'The Marshal'][theme];
        residents.push({
            ...resident(),
            region: 2,
            hostile: true,
            name,
            faction: 'Custodians',
            routine: 'Night',
            greeting: 'My word keeps the peace here.',
        });
        errands.push({
            ...errand(),
            region: 2,
            title: 'An uneasy truce',
            shared: true,
            first: 'Speak',
            final_step: 'Finish',
            ending: 'A fragile peace takes hold.',
            loss: {
                resident: 2,
                alternative: 'Rest',
                outcome: 'The last custodian has fallen. The survivors gather at camp.',
            },
        });
        const message = [
            'A bell tolls across the pass.',
            'A signal pulses along the ring.',
            'The market screens flicker to life.',
            'All the clocks strike thirteen.',
            'A convoy checks in on the emergency band.',
        ][theme];
        calendar.push({ ...calendarEvent(), repeat: 'Weekly', message });
    }
    return {
        calendar,
        seasons: ['Spring', 'Summer', 'Autumn', 'Winter'],
        season_days: 30,
        start_hour: 8,
        dawn: 6,
        dusk: 20,
        forecast: [] as string[],
        priorities: [] as number[],
        residents,
        errands,
        languages: [] as string[],
        rumors: true,
        minimum_trust: 0,
        max_fear: 2,
        faction_weight: true,
        allow_local: true,
        allow_direct: true,
        allow_party: true,
        rumor_hours: 3,
        forgiveness_days: 7,
        disguise: theme === 2,
        ooc: false,
        letters: theme !== undefined,
        radio: theme === 1 || theme === 2 || theme === 4,
        telepathy: theme === 0 || theme === 3,
        letter_minutes: 60,
        whisper: 1,
        shout: 0,
        craft: plan(10, 0, true),
        research: plan(15, 1, true),
        training: plan(0, 1, false),
        travel: plan(0, 0, false),
        rest_cost: 0,
        rest_offline: true,
        slots: 1,
        expedition_skip: false,
    };
}
export type Living = ReturnType<typeof society>;

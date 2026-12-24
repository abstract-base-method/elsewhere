import { characterRules } from './characters';
import { themes, type Blueprint } from './world';

const sections = {
    theme: 'Visual setting',
    story: 'Opening, guide and objective',
    maps: 'All regions and generation seed',
    chapters: 'Chapters, factions and relics',
    enemy: 'Enemy',
    characters: 'Classes, characters and advancement',
    items: 'Cache items',
    rules: 'Event rules',
    mechanics: 'Core mechanics',
} as const;
export type Section = keyof typeof sections | `settings.${string}`;
export interface Part {
    key: Section;
    label: string;
    summary: string;
}

export function parts(source: Blueprint): Part[] {
    const details: Record<keyof typeof sections, string> = {
        theme: themes[source.theme],
        story: source.objective || source.intro || 'Blank',
        maps: source.regions.map((r) => r.name).join(' · '),
        chapters: source.chapters?.map((c) => c.faction).join(' · ') || 'No chapters',
        enemy: source.enemy || 'Unnamed',
        characters: source.roster?.classless ? 'Classless' : source.classes.join(' · '),
        items: source.roster?.items.map((i) => i.name).join(' · ') || 'No items',
        rules: source.rules.length + ' rules',
        mechanics: [source.settings.check, source.settings.death, source.settings.persistence].join(' · '),
    };
    const parts: Part[] = (Object.keys(sections) as (keyof typeof sections)[]).map((key) => ({
        key,
        label: sections[key],
        summary: details[key],
    }));
    // Nested settings are independent modules supplied by the installed engine.
    for (const [name, value] of Object.entries(source.settings)) {
        if (value !== null && typeof value === 'object') {
            parts.push({ key: `settings.${name}`, label: name.replaceAll('_', ' '), summary: 'Module settings' });
        }
    }
    return parts;
}

export function combine(current: Blueprint, source: Blueprint, selected: ReadonlySet<Section>): Blueprint {
    const candidate = structuredClone(current);
    if (selected.has('theme')) candidate.theme = source.theme;
    if (selected.has('story'))
        Object.assign(candidate, { intro: source.intro, guide: source.guide, objective: source.objective });
    if (selected.has('maps')) Object.assign(candidate, { regions: structuredClone(source.regions), seed: source.seed });
    if (selected.has('chapters')) candidate.chapters = structuredClone(source.chapters ?? []);
    if (selected.has('enemy')) candidate.enemy = source.enemy;
    if (selected.has('rules')) candidate.rules = structuredClone(source.rules);
    if (selected.has('characters') || selected.has('items')) {
        const roster = selected.has('characters') ? source.roster : current.roster;
        const items = selected.has('items') ? source.roster?.items : current.roster?.items;
        if (selected.has('characters')) candidate.classes = [...source.classes];
        candidate.roster = structuredClone({
            ...(roster ?? characterRules(candidate.theme, candidate.classes, true)),
            items: items ?? [],
        });
    }
    for (const [name, value] of Object.entries(source.settings)) {
        const section: Section = value !== null && typeof value === 'object' ? `settings.${name}` : 'mechanics';
        if (selected.has(section)) candidate.settings = { ...candidate.settings, [name]: structuredClone(value) };
    }
    return candidate;
}

export async function readBlueprint(file: File, validate: (input: unknown) => Promise<Blueprint>) {
    if (file.size > 150_000) throw Error('Choose a file up to 150 KB.');
    let input: unknown;
    try {
        input = JSON.parse(await file.text());
    } catch {
        throw Error('Choose a JSON world file.');
    }
    return validate(input);
}

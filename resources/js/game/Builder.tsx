import { Link, useForm } from '@inertiajs/react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    BookOpen,
    Brush,
    Check,
    ChevronLeft,
    ChevronRight,
    Compass,
    Dices,
    DoorClosed,
    Download,
    Eye,
    Globe,
    House,
    Landmark,
    Layers,
    Lock,
    Map as MapIcon,
    MessageCircle,
    Mountain,
    PackageOpen,
    Plus,
    Redo2,
    Scroll,
    Send,
    Shield,
    Shuffle,
    Signpost,
    Skull,
    SlidersHorizontal,
    Sparkles,
    Square,
    Sun,
    Swords,
    Tent,
    Trash2,
    Trees,
    Undo2,
    Upload,
    Users,
    BrickWall,
    Waves,
    type LucideIcon,
} from 'lucide-react';
import { request } from '../connection';
import { MixPanel } from './MixPanel';
import { readBlueprint } from './mixing';
import { TerrainTools } from './Drafts';
import { AdventureEditor } from './AdventureEditor';
import { CharacterEditor } from './CharacterEditor';
import { LivingEditor } from './LivingEditor';
import { EditorList, EditorSections } from './EditorSections';
import { DiceFields } from './Dice';
import { Chapters } from './Chapters';
import { Prompt } from './Story';
import { TacticsEditor } from './Tactics';
import { Grid } from './Grid';
import {
    checks,
    conditions,
    recipients,
    effects,
    generate,
    preset,
    rule,
    start,
    themes,
    tiles,
    titles,
    triggers,
    width,
    type Blueprint,
    type Settings,
    type Rule,
    type Tile,
    type Region,
} from './world';
import '../../css/builder.css';

const seed = () => crypto.getRandomValues(new Uint32Array(1))[0];
export function download(blueprint: Blueprint) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(blueprint, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'elsewhere-world.json';
    link.click();
    URL.revokeObjectURL(url);
}

const pages = {
    Setting: {
        icon: Globe,
        heading: 'Choose a setting',
        hint: 'Each setting is ready to play. Pick one to customize or start with a blank map.',
    },
    Map: {
        icon: MapIcon,
        heading: 'Draw the map',
        hint: 'Paint a region, adjust its terrain or generate a new layout from a seed.',
    },
    Chapters: {
        icon: BookOpen,
        heading: 'Write the campaign',
        hint: 'Give each region a story. The first successful choice at its beacon decides the outcome for everyone.',
    },
    Encounters: {
        icon: Swords,
        heading: 'Encounters and travel',
        hint: 'Place enemies, design combat abilities and connect distant regions.',
    },
    Characters: {
        icon: Users,
        heading: 'Character creation',
        hint: 'Choose how players enter the world and how their characters grow.',
    },
    Society: {
        icon: House,
        heading: 'A living world',
        hint: 'Set the calendar, introduce residents and shape what travelers can do between encounters.',
    },
    Mechanics: {
        icon: Dices,
        heading: 'Game mechanics',
        hint: 'Set the pace of play and decide what happens when a check fails or a traveler falls.',
    },
    Rules: {
        icon: Scroll,
        heading: 'Event rules',
        hint: 'Pair a trigger with a consequence. Conditions are checked when each effect comes due.',
    },
    Mix: {
        icon: Layers,
        heading: 'Mix worlds',
        hint: 'Copy selected sections from another world without changing the rest of your draft.',
    },
    Publish: {
        icon: Send,
        heading: 'Publish your world',
        hint: 'Choose who can enter. All players need an invited server account.',
    },
} as const;
type Page = keyof typeof pages;
const navigation = Object.keys(pages) as Page[];
type Draft = { bp: Blueprint; title: string };
type History = { past: Draft[]; current: Draft; future: Draft[] };
type Change = (value: Partial<Blueprint>) => void;

function useDraft(initial?: Blueprint) {
    const [history, set] = useState<History>(() => ({
        past: [],
        future: [],
        current: { bp: initial ?? preset(0, seed()), title: initial ? 'New expedition' : titles[0] },
    }));
    function write(patch: Partial<Draft>) {
        set(({ past, current }) => ({
            past: [...past.slice(-39), current],
            current: { ...current, ...patch },
            future: [],
        }));
    }
    const undo = () =>
        set(({ past, current, future }) =>
            past.length
                ? {
                      past: past.slice(0, -1),
                      current: past[past.length - 1],
                      future: [current, ...future],
                  }
                : { past, current, future },
        );
    const redo = () =>
        set(({ past, current, future }) =>
            future.length
                ? {
                      past: [...past, current],
                      current: future[0],
                      future: future.slice(1),
                  }
                : { past, current, future },
        );
    return { ...history.current, write, undo, redo, canUndo: !!history.past.length, canRedo: !!history.future.length };
}

export function Builder({ initial }: { initial?: Blueprint }) {
    const { bp, title, write, undo, redo, canUndo, canRedo } = useDraft(initial);
    const [page, selectPage] = useState<Page>('Setting');
    const [area, select] = useState(0);
    const [error, fail] = useState('');
    const [busy, wait] = useState(false);
    const [passcode, setPasscode] = useState('');
    const region = Math.min(area, bp.regions.length - 1);
    const header = useRef<HTMLDivElement>(null);
    const heading = useRef<HTMLHeadingElement>(null);
    const access = useForm({ visibility: 'Private', capacity: '0', question: '', allowlist: false });
    const change: Change = (value) => write({ bp: { ...bp, ...value } });
    const option = (settings: Partial<Settings>) => change({ settings: { ...bp.settings, ...settings } });
    const go = (next: Page) => {
        fail('');
        selectPage(next);
        if ((header.current?.getBoundingClientRect().top ?? 0) < 0) header.current?.scrollIntoView({ block: 'start' });
        heading.current?.focus({ preventScroll: true });
    };
    function load(world: Blueprint, name = title) {
        write({ bp: world, title: name });
        select(0);
        fail('');
    }
    async function publish(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (busy) return;
        wait(true);
        fail('');
        try {
            const id = await request<number>('/games', {
                ...access.data,
                title: title.trim(),
                capacity: Number(access.data.capacity),
                passcode: passcode || null,
                question: access.data.question.trim() || null,
                blueprint: bp,
            });
            location.assign('/atlas?game=' + id);
        } catch (err) {
            fail(String(err));
            wait(false);
        }
    }
    const sections = navigation.slice(0, -1);
    const steps: Page[] = navigation.filter((section) => section !== 'Mix');
    const index = steps.indexOf(page);
    const next = steps[index + 1];
    const counts: Partial<Record<Page, number>> = {
        Map: bp.regions.length,
        Chapters: bp.chapters?.length,
        Characters: bp.roster?.presets.length,
        Rules: bp.rules.length,
    };
    const nameField = (
        <label>
            World name
            <input
                value={title}
                placeholder="Name your world"
                maxLength={80}
                required
                onChange={(e) => write({ title: e.target.value })}
            />
        </label>
    );
    const preview = <WorldPreview bp={bp} region={region} select={select} edit={() => go('Map')} />;
    return (
        <div className="builder" aria-busy={busy}>
            <div className="builder-top" ref={header}>
                <div>
                    <Link href="/atlas" className="builder-back">
                        <ArrowLeft aria-hidden /> Return to atlas
                    </Link>
                    <h1>World builder</h1>
                </div>
                <div className="builder-tools">
                    <button
                        type="button"
                        title="Undo the last edit"
                        aria-label="Undo"
                        disabled={!canUndo || busy}
                        onClick={undo}
                    >
                        <Undo2 aria-hidden />
                    </button>
                    <button
                        type="button"
                        title="Redo the last edit"
                        aria-label="Redo"
                        disabled={!canRedo || busy}
                        onClick={redo}
                    >
                        <Redo2 aria-hidden />
                    </button>
                    <button type="button" className="outline" onClick={() => download(bp)}>
                        <Download aria-hidden /> Export
                    </button>
                    {page !== 'Publish' && (
                        <button type="button" className="primary" disabled={busy} onClick={() => go('Publish')}>
                            <Send aria-hidden /> Publish
                        </button>
                    )}
                </div>
            </div>
            <div className="builder-layout">
                <aside className="builder-rail">
                    <div className="builder-spine">
                        <span className="builder-caption">
                            <Compass aria-hidden /> {themes[bp.theme]} · Draft
                        </span>
                        <strong>{title.trim() || 'Untitled expedition'}</strong>
                    </div>
                    <div role="navigation" aria-label="World builder">
                        {sections.map((key) => {
                            const Icon = pages[key].icon;
                            return (
                                <button
                                    key={key}
                                    type="button"
                                    aria-current={page === key ? 'page' : undefined}
                                    disabled={busy}
                                    onClick={() => go(key)}
                                >
                                    <Icon aria-hidden /> {key}
                                    {counts[key] !== undefined && <small>{counts[key]}</small>}
                                </button>
                            );
                        })}
                    </div>
                    <p>
                        <Download aria-hidden /> Export a copy to keep your draft before leaving.
                    </p>
                </aside>
                <label className="builder-jump">
                    <Compass aria-hidden />
                    <select
                        aria-label="Builder section"
                        value={page}
                        disabled={busy}
                        onChange={(e) => go(e.target.value as Page)}
                    >
                        {navigation.map((key) => (
                            <option key={key}>{key}</option>
                        ))}
                    </select>
                </label>
                <div className="builder-main">
                    <div className="builder-heading">
                        <h2 ref={heading} tabIndex={-1}>
                            {pages[page].heading}
                        </h2>
                        <p>{pages[page].hint}</p>
                    </div>
                    <div className="builder-stage stack" key={page}>
                        {page === 'Setting' && (
                            <>
                                <Worlds bp={bp} load={load} mix={() => go('Mix')} />
                                <div className="builder-split">
                                    <div className="editor-sheet stack">
                                        <h3>
                                            <BookOpen aria-hidden /> First impressions
                                        </h3>
                                        {nameField}
                                        <label>
                                            Opening journal entry
                                            <textarea
                                                rows={3}
                                                maxLength={900}
                                                value={bp.intro}
                                                onChange={(e) => change({ intro: e.target.value })}
                                            />
                                        </label>
                                        <Prompt purpose="Builder" accept={(intro) => change({ intro })} />
                                        <label>
                                            World objective
                                            <textarea
                                                rows={2}
                                                maxLength={500}
                                                value={bp.objective}
                                                onChange={(e) => change({ objective: e.target.value })}
                                            />
                                        </label>
                                    </div>
                                    {preview}
                                </div>
                                <div className="editor-sheet stack">
                                    <h3>
                                        <MessageCircle aria-hidden /> Default encounters
                                    </h3>
                                    <p>
                                        Chapters and regional enemies can replace the guide’s lines and the opponent
                                        below.
                                    </p>
                                    <div className="fields">
                                        <label>
                                            Guide dialogue
                                            <textarea
                                                rows={2}
                                                maxLength={400}
                                                value={bp.guide}
                                                onChange={(e) => change({ guide: e.target.value })}
                                            />
                                        </label>
                                        <label>
                                            Enemy name
                                            <input
                                                maxLength={65}
                                                value={bp.enemy}
                                                onChange={(e) => change({ enemy: e.target.value })}
                                            />
                                        </label>
                                    </div>
                                </div>
                            </>
                        )}
                        {page === 'Mix' && <MixPanel current={bp} apply={load} />}
                        {page === 'Characters' && <CharacterEditor bp={bp} change={change} />}
                        {page === 'Map' && <Cartography bp={bp} area={region} select={select} change={change} />}
                        {page === 'Encounters' && (
                            <AdventureEditor bp={bp} change={(adventure) => option({ adventure })} />
                        )}
                        {page === 'Chapters' && (
                            <Chapters
                                bp={bp}
                                change={change}
                                openMap={(i) => {
                                    select(i);
                                    go('Map');
                                }}
                            />
                        )}
                        {page === 'Society' && <LivingEditor bp={bp} change={(living) => option({ living })} />}
                        {page === 'Mechanics' && <Mechanics settings={bp.settings} option={option} />}
                        {page === 'Rules' && <EventRules bp={bp} change={change} />}
                        {page === 'Publish' && (
                            <div className="builder-split">
                                <form onSubmit={publish} className="editor-sheet stack">
                                    {nameField}
                                    <div className="fields">
                                        <label>
                                            Access
                                            <select
                                                name="visibility"
                                                value={access.data.visibility}
                                                onChange={(e) => access.setData('visibility', e.target.value)}
                                            >
                                                {Object.entries(visibility).map(([key, mode]) => (
                                                    <option key={key} value={key}>
                                                        {mode.label}
                                                    </option>
                                                ))}
                                            </select>
                                        </label>
                                        <label>
                                            Player limit
                                            <input
                                                type="number"
                                                name="capacity"
                                                required
                                                min={0}
                                                max={2147483647}
                                                value={access.data.capacity}
                                                onChange={(e) => access.setData('capacity', e.target.value)}
                                            />
                                        </label>
                                    </div>
                                    <p className="builder-hint">
                                        <Shield aria-hidden />
                                        <span>
                                            {access.data.allowlist
                                                ? visibility.Private.description
                                                : visibility[access.data.visibility].description}{' '}
                                            Set the player limit to zero for unlimited seats, subject to server limits.
                                        </span>
                                    </p>
                                    <label>
                                        <input
                                            type="checkbox"
                                            name="allowlist"
                                            checked={access.data.allowlist}
                                            onChange={(e) => access.setData('allowlist', e.target.checked)}
                                        />{' '}
                                        Require a game invitation even for listed worlds
                                    </label>
                                    <label>
                                        Optional password
                                        <input
                                            type="password"
                                            name="passcode"
                                            autoComplete="new-password"
                                            value={passcode}
                                            onChange={(e) => setPasscode(e.target.value)}
                                        />
                                    </label>
                                    <label>
                                        Admission questions
                                        <textarea
                                            rows={3}
                                            maxLength={180}
                                            name="question"
                                            placeholder="Up to five questions, one per line"
                                            value={access.data.question}
                                            onChange={(e) => access.setData('question', e.target.value)}
                                        />
                                        <small>Invited players skip the password and questions.</small>
                                    </label>
                                    {error && <p role="alert">{error}</p>}
                                    <button type="submit" className="primary" disabled={busy || !title.trim()}>
                                        <Send aria-hidden />
                                        {busy ? 'Creating…' : 'Create world'}
                                    </button>
                                </form>
                                {preview}
                            </div>
                        )}
                    </div>
                    <div className="builder-bottom">
                        {index > 0 && (
                            <button disabled={busy} onClick={() => go(steps[index - 1])}>
                                <ArrowLeft aria-hidden /> {steps[index - 1]}
                            </button>
                        )}
                        {next && (
                            <button className="outline" disabled={busy} onClick={() => go(next)}>
                                Next · {next === 'Publish' ? 'Review access' : next} <ArrowRight aria-hidden />
                            </button>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
const visibility: Record<string, { label: string; description: string }> = {
    Private: { label: 'Private', description: 'Only players you invite can enter.' },
    Public: { label: 'Public', description: 'Server members can discover and join this world.' },
    Unlisted: { label: 'Unlisted', description: 'Server members need the world link or an invitation.' },
    Request: {
        label: 'Request approval',
        description: 'Players request entry from the atlas. You review each request.',
    },
};

function Worlds({
    bp,
    load,
    mix,
}: {
    bp: Blueprint;
    load: (world: Blueprint, title?: string) => void;
    mix: () => void;
}) {
    const [error, fail] = useState('');
    const [pending, wait] = useState(false);
    const input = useRef<HTMLInputElement>(null);
    async function read(file: File) {
        wait(true);
        fail('');
        try {
            const world = await readBlueprint(file, (blueprint) => request<Blueprint>('/blueprints', { blueprint }));
            if (input.current) load(world, titles[world.theme]);
        } catch (err) {
            fail(String(err));
        } finally {
            wait(false);
        }
    }
    return (
        <>
            <div className="builder-themes">
                {themes.map((name, i) => (
                    <button
                        type="button"
                        key={name}
                        aria-pressed={bp.theme === i}
                        disabled={pending}
                        onClick={() => load(preset(i, seed()), titles[i])}
                    >
                        <span className={'art art' + i} aria-hidden />
                        {bp.theme === i && <Check aria-hidden />}
                        <strong>{name}</strong>
                    </button>
                ))}
            </div>
            <div className="builder-sources">
                <button
                    type="button"
                    disabled={pending}
                    onClick={() => load(preset(bp.theme, seed(), true), 'Untitled expedition')}
                >
                    <Plus aria-hidden /> Start blank
                </button>
                <button type="button" disabled={pending} onClick={() => input.current?.click()}>
                    <Upload aria-hidden />
                    {pending ? 'Checking file…' : 'Import a world file'}
                </button>
                <input
                    ref={input}
                    type="file"
                    hidden
                    aria-label="World file"
                    accept=".json,application/json"
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void read(file);
                    }}
                />
                <button type="button" disabled={pending} onClick={mix}>
                    <Layers aria-hidden /> Mix worlds
                </button>
            </div>
            {error && <p role="alert">{error}</p>}
        </>
    );
}

function total(count: number, noun: string) {
    return count + ' ' + noun + (count === 1 ? '' : 's');
}

type MapProps = { bp: Blueprint; select: (area: number) => void };
function WorldPreview({ bp, region, select, edit }: MapProps & { region: number; edit: () => void }) {
    const r = bp.regions[region];
    const count = bp.regions.length;
    const residents =
        bp.settings.living?.residents.flatMap((npc, id) =>
            npc.region === region ? [{ id, name: npc.name, at: npc.home }] : [],
        ) ?? [];
    return (
        <div className="editor-sheet builder-preview stack">
            <div className="builder-preview-top">
                <span className="builder-caption">
                    <Compass aria-hidden /> Region {region + 1} of {count}
                </span>
                {count > 1 && (
                    <div>
                        <button
                            type="button"
                            aria-label="Previous region"
                            onClick={() => select((region + count - 1) % count)}
                        >
                            <ChevronLeft aria-hidden />
                        </button>
                        <button type="button" aria-label="Next region" onClick={() => select((region + 1) % count)}>
                            <ChevronRight aria-hidden />
                        </button>
                    </div>
                )}
            </div>
            <h3>{r.name || 'Untitled region'}</h3>
            <div className="builder-preview-frame">
                <div inert key={region}>
                    <Grid
                        theme={bp.theme}
                        cells={r.tiles}
                        heights={r.elevation}
                        residents={residents}
                        weather={bp.settings.weather}
                        select={() => {}}
                    />
                </div>
                <button type="button" onClick={edit} aria-label={'Edit map of ' + r.name}>
                    <Brush aria-hidden /> Edit map
                </button>
            </div>
            {r.generation && r.generation !== 'Authored' && <small>Preview before generation on arrival.</small>}
            <div className="builder-stats">
                <span>
                    <BookOpen aria-hidden />
                    {total(bp.chapters?.length ?? 0, 'chapter')}
                </span>
                <span>
                    <Users aria-hidden />
                    {total(bp.settings.living?.residents.length ?? 0, 'resident')}
                </span>
                <span>
                    <Scroll aria-hidden />
                    {total(bp.rules.length, 'rule')}
                </span>
            </div>
            <p>{bp.chapters?.[region]?.objective || bp.objective || 'Open exploration'}</p>
        </div>
    );
}

const tools = {
    Paint: Brush,
    Height: Mountain,
    Lock,
    Inspect: Eye,
} as const;
type Tool = keyof typeof tools;
const palette: Record<Tile, [LucideIcon, string]> = {
    Floor: [Square, 'Clear a tile to create an open path.'],
    Wall: [BrickWall, 'Stop movement and block sight.'],
    Water: [Waves, 'Block passage while keeping sight lines open.'],
    Grove: [Trees, 'Slow movement and hide what lies beyond.'],
    Camp: [Tent, 'A safe place to rest, train and travel.'],
    Gate: [DoorClosed, 'Test Finesse or fight a sentry to pass.'],
    Guard: [Skull, 'Start a local combat encounter.'],
    Cache: [PackageOpen, 'Hide supplies and a possible relic.'],
    Guide: [MessageCircle, 'Offer dialogue and reveal a clue.'],
    Beacon: [Sun, 'Resolve a chapter or finish the objective.'],
    Ruin: [Landmark, 'Offer a relic to discover.'],
    Exit: [Signpost, 'Give travelers a route between regions.'],
};
const modes: Record<Tool, string> = {
    Paint: 'Painted tiles stay locked during generation.',
    Height: 'Choose a height and select tiles to raise or lower.',
    Lock: 'Select any tile to toggle its generation lock.',
    Inspect: 'Select a tile to read its position and height.',
};
function moveCursor(e: KeyboardEvent<HTMLDivElement>) {
    const keys: Record<string, number> = { ArrowUp: -width, ArrowDown: width, ArrowLeft: -1, ArrowRight: 1 };
    if (!(e.target instanceof HTMLButtonElement) || !Object.hasOwn(keys, e.key)) return;
    const buttons = e.currentTarget.querySelectorAll<HTMLButtonElement>('.square');
    const index = Array.from(buttons).indexOf(e.target);
    e.preventDefault();
    if (
        index < 0 ||
        (e.key === 'ArrowLeft' && index % width === 0) ||
        (e.key === 'ArrowRight' && index % width === width - 1)
    )
        return;
    buttons[index + keys[e.key]]?.focus();
}
function Cartography({ bp, area, select, change }: MapProps & { area: number; change: Change }) {
    const [tool, pick] = useState<Tool>('Paint');
    const [height, level] = useState(1);
    const [brush, paint] = useState<Tile>('Grove');
    const [tile, inspect] = useState(start);
    const [zoom, resize] = useState(false);
    const viewport = useRef<HTMLDivElement>(null);
    // A single tab stop keeps the full palette reachable from a 192-tile map.
    useEffect(() => {
        viewport.current?.querySelectorAll<HTMLButtonElement>('.square').forEach((button, i) => {
            button.tabIndex = i === start ? 0 : -1;
        });
    }, [area]);
    const region = bp.regions[area];
    const locks = region.locked ?? [];
    const update = (patch: Partial<Region>) =>
        change({ regions: bp.regions.map((r, i) => (i === area ? { ...r, ...patch } : r)) });
    function apply(i: number) {
        inspect(i);
        if (tool === 'Inspect') return;
        if (tool === 'Height') {
            update({ elevation: region.tiles.map((_, j) => (i === j ? height : (region.elevation?.[j] ?? 0))) });
            return;
        }
        if (i === start) return;
        if (tool === 'Lock') {
            update({ locked: locks.includes(i) ? locks.filter((n) => n !== i) : [...locks, i] });
            return;
        }
        if (region.tiles[i] === brush && locks.includes(i)) return;
        update({ tiles: region.tiles.map((t, j) => (i === j ? brush : t)), locked: [...new Set([...locks, i])] });
    }
    return (
        <>
            <div className="builder-regions">
                <label>
                    Region
                    <select value={area} onChange={(e) => select(+e.target.value)}>
                        {bp.regions.map((r, i) => (
                            <option key={i} value={i}>
                                {i + 1} · {r.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    Name
                    <input value={region.name} maxLength={90} onChange={(e) => update({ name: e.target.value })} />
                </label>
                <button
                    type="button"
                    className="outline"
                    disabled={bp.regions.length >= 8}
                    onClick={() => {
                        change({ regions: [...bp.regions, generate(bp.seed + bp.regions.length, 'New region')] });
                        select(bp.regions.length);
                    }}
                >
                    <Plus aria-hidden /> Add region
                </button>
            </div>
            <div className="builder-workbench">
                <div className="builder-canvas">
                    <div className="builder-readout">
                        <span>
                            {region.tiles[tile]} · Tile {tile} · {(tile % width) + 1}, {Math.floor(tile / width) + 1}
                        </span>
                        <span>
                            <Mountain aria-hidden /> {region.elevation?.[tile] ?? 0}
                        </span>
                        {tile === start ? (
                            <span>Fixed camp</span>
                        ) : (
                            locks.includes(tile) && (
                                <span>
                                    <Lock aria-hidden /> Locked
                                </span>
                            )
                        )}
                        <button type="button" onClick={() => resize(!zoom)} aria-pressed={zoom}>
                            {zoom ? 'Fit map' : 'Zoom in'}
                        </button>
                    </div>
                    <div
                        ref={viewport}
                        className="builder-viewport"
                        data-zoom={zoom}
                        onKeyDown={moveCursor}
                        onFocus={(e) => {
                            if (!(e.target instanceof HTMLButtonElement)) return;
                            const active = e.currentTarget.querySelector<HTMLButtonElement>('.square[tabindex="0"]');
                            if (active) active.tabIndex = -1;
                            e.target.tabIndex = 0;
                            const index = Array.from(e.currentTarget.querySelectorAll('.square')).indexOf(e.target);
                            if (index >= 0) inspect(index);
                        }}
                    >
                        <Grid
                            theme={bp.theme}
                            cells={region.tiles}
                            heights={region.elevation}
                            marked={tool === 'Inspect' ? [tile] : locks}
                            select={apply}
                            hover={
                                tool === 'Inspect'
                                    ? undefined
                                    : (i) => {
                                          if (i >= 0) inspect(i);
                                      }
                            }
                        />
                    </div>
                    <div className="builder-stats">
                        <span>
                            <Lock aria-hidden /> {locks.length} locked
                        </span>
                        <span>
                            <Sun aria-hidden />
                            {total(region.tiles.filter((t) => t === 'Beacon').length, 'beacon')}
                        </span>
                        <span>
                            <Signpost aria-hidden />
                            {total(region.tiles.filter((t) => t === 'Exit').length, 'exit')}
                        </span>
                    </div>
                </div>
                <div className="editor-sheet builder-palette stack">
                    <div className="builder-modes">
                        {(Object.keys(tools) as Tool[]).map((name) => {
                            const Icon = tools[name];
                            return (
                                <button key={name} aria-pressed={name === tool} onClick={() => pick(name)}>
                                    <Icon aria-hidden />
                                    {name}
                                </button>
                            );
                        })}
                    </div>
                    {tool === 'Paint' && (
                        <>
                            <div className="builder-brushes">
                                {tiles.map((name) => {
                                    const [Icon, text] = palette[name];
                                    return (
                                        <button
                                            key={name}
                                            title={text}
                                            aria-pressed={name === brush}
                                            onClick={() => paint(name)}
                                        >
                                            <Icon aria-hidden />
                                            {name}
                                        </button>
                                    );
                                })}
                            </div>
                            <p>
                                <strong>{brush}</strong> · {palette[brush][1]}
                            </p>
                        </>
                    )}
                    {tool === 'Height' && (
                        <label>
                            Height brush
                            <select value={height} onChange={(e) => level(+e.target.value)}>
                                {[0, 1, 2, 3, 4].map((n) => (
                                    <option key={n} value={n}>
                                        Level {n}
                                    </option>
                                ))}
                            </select>
                        </label>
                    )}
                    {tool === 'Inspect' && (
                        <p>
                            <strong>{region.tiles[tile]}</strong> · {palette[region.tiles[tile]][1]}
                        </p>
                    )}
                    <small>{modes[tool]} The starting camp is fixed.</small>
                    <small className="builder-shortcuts">Arrow keys to move · Enter to apply</small>
                </div>
            </div>
            <div className="editor-sheet stack">
                <h3>
                    <Sparkles aria-hidden /> Terrain generation
                </h3>
                <div className="fields">
                    <label>
                        When the region opens
                        <select
                            value={region.generation ?? 'Authored'}
                            onChange={(e) => update({ generation: e.target.value as Region['generation'] })}
                        >
                            <option value="Authored">Use the painted map</option>
                            <option value="OnArrival">Generate unlocked tiles</option>
                            <option value="Layered">Add detail to floors</option>
                        </select>
                    </label>
                    <label>
                        World seed
                        <div className="builder-seed">
                            <input
                                type="number"
                                min={0}
                                max={4294967295}
                                value={bp.seed}
                                onChange={(e) => change({ seed: Number(e.target.value) >>> 0 })}
                            />
                            <button
                                type="button"
                                title="Pick a random seed"
                                aria-label="Pick a random seed"
                                onClick={() => change({ seed: seed() })}
                            >
                                <Shuffle aria-hidden />
                            </button>
                        </div>
                    </label>
                </div>
                <TerrainTools key={area} theme={bp.theme} region={region} seed={bp.seed + area} update={update} />
            </div>
        </>
    );
}

function EventRules({ bp, change }: { bp: Blueprint; change: Change }) {
    const updateRule = (i: number, value: Partial<Rule>) =>
        change({ rules: bp.rules.map((r, n) => (i === n ? { ...r, ...value } : r)) });
    return (
        <div className="editor-sheet stack">
            <EditorList
                entries={bp.rules}
                name="rule"
                limit={48}
                describe={(r) => r.when + ' → ' + r.effect + ' · ' + r.text}
                add={() => change({ rules: [...bp.rules, rule()] })}
            >
                {(r, i) => (
                    <>
                        <div className="builder-rule">
                            <span>{r.when}</span>
                            <ArrowRight aria-hidden />
                            <strong>{r.effect}</strong>
                            <small>
                                {r.chance}% · {r.delay_minutes ? 'After ' + r.delay_minutes + ' min' : 'Immediate'}
                            </small>
                        </div>
                        <div className="panel stack" key={i}>
                            <div className="fields">
                                <label>
                                    When
                                    <select
                                        value={r.when}
                                        onChange={(e) => updateRule(i, { when: e.target.value as Rule['when'] })}
                                    >
                                        {triggers.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Minimum level
                                    <input
                                        type="number"
                                        min={1}
                                        max={bp.roster?.level_cap ?? 10}
                                        value={r.min_level}
                                        onChange={(e) => updateRule(i, { min_level: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Chance %
                                    <input
                                        type="number"
                                        min={0}
                                        max={100}
                                        value={r.chance}
                                        onChange={(e) => updateRule(i, { chance: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Then
                                    <select
                                        value={r.effect}
                                        onChange={(e) => updateRule(i, { effect: e.target.value as Rule['effect'] })}
                                    >
                                        {effects.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                <label>
                                    Amount
                                    <input
                                        type="number"
                                        min={0}
                                        max={255}
                                        value={r.amount}
                                        onChange={(e) => updateRule(i, { amount: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Delay in minutes
                                    <input
                                        type="number"
                                        min={0}
                                        max={10080}
                                        value={r.delay_minutes ?? 0}
                                        onChange={(e) => updateRule(i, { delay_minutes: Number(e.target.value) })}
                                    />
                                </label>
                                <label>
                                    Condition
                                    <select
                                        value={r.condition ?? 'Always'}
                                        onChange={(e) =>
                                            updateRule(i, { condition: e.target.value as Rule['condition'] })
                                        }
                                    >
                                        {conditions.map((t) => (
                                            <option key={t}>{t}</option>
                                        ))}
                                    </select>
                                </label>
                                {r.effect === 'Broadcast' && (
                                    <label>
                                        Journal recipients
                                        <select
                                            value={r.recipients ?? 'World'}
                                            onChange={(e) =>
                                                updateRule(i, { recipients: e.target.value as Rule['recipients'] })
                                            }
                                        >
                                            {recipients.map((t) => (
                                                <option key={t}>{t}</option>
                                            ))}
                                        </select>
                                    </label>
                                )}
                                <button
                                    className="editor-remove"
                                    aria-label="Delete rule"
                                    onClick={() => change({ rules: bp.rules.filter((_, j) => i !== j) })}
                                >
                                    <Trash2 aria-hidden /> Delete rule
                                </button>
                            </div>
                            <label>
                                Journal text
                                <input
                                    maxLength={300}
                                    value={r.text}
                                    onChange={(e) => updateRule(i, { text: e.target.value })}
                                />
                            </label>
                        </div>
                    </>
                )}
            </EditorList>
            <p>Set a delay in world minutes or use zero for an immediate effect.</p>
        </div>
    );
}
function Mechanics({ settings, option }: { settings: Settings; option: (patch: Partial<Settings>) => void }) {
    const options: Partial<Record<keyof Settings, readonly string[]>> = {
        persistence: ['Session', 'Continuous', 'Hybrid'],
        death: ['Revive', 'Permanent', 'Respawn', 'Transform'],
        weather: ['Clear', 'Fog', 'Rain'],
        check: checks,
    };
    function field(key: keyof Settings, name: string, min = 0, max = 65535) {
        const value = settings[key];
        if (typeof value === 'object' || value === undefined) return null;
        const choices = options[key];
        const update = (next: string | number | boolean) => option({ [key]: next });
        return (
            <label>
                {name}
                {choices ? (
                    <select value={String(value)} onChange={(e) => update(e.target.value)}>
                        {choices.map((v) => (
                            <option key={v}>{v}</option>
                        ))}
                    </select>
                ) : typeof value === 'boolean' ? (
                    <input type="checkbox" checked={value} onChange={(e) => update(e.target.checked)} />
                ) : (
                    <input type="number" value={value} min={min} max={max} onChange={(e) => update(+e.target.value)} />
                )}
            </label>
        );
    }
    const pace = {
        Session: 'The world pauses when everyone leaves.',
        Continuous: 'The world keeps moving even when nobody is playing.',
        Hybrid: 'Background activity continues while key events wait for players.',
    };
    return (
        <EditorSections
            sections={[
                {
                    name: 'World',
                    icon: SlidersHorizontal,
                    content: (
                        <>
                            <h3>Time and survival</h3>
                            <p>{pace[settings.persistence]}</p>
                            <div className="fields">
                                {field('persistence', 'Persistence')}
                                {field('clock_rate', 'World seconds per second', 0, 3600)}
                                {field('weather', 'Weather')}
                                {field('death', 'On defeat')}
                                {field('rest_seconds', 'Rest duration (seconds)')}
                                {field('safe_seconds', 'Logout timer (seconds)')}
                            </div>
                            <h3>Player options</h3>
                            <div className="fields">
                                {field('customize', 'Character customization')}
                                {field('progression', 'Character progression')}
                                {field('allow_global', 'Global chat')}
                            </div>
                        </>
                    ),
                },
                {
                    name: 'Dice and checks',
                    icon: Dices,
                    content: (
                        <>
                            <div className="fields">
                                {field('check', 'Check method')}
                                {field('difficulty', 'Difficulty', 1, 20)}
                            </div>
                            <DiceFields
                                check={settings.check}
                                rules={settings.dice}
                                change={(dice) => option({ dice })}
                            />
                        </>
                    ),
                },
                {
                    name: 'Tactics',
                    icon: Shield,
                    content: (
                        <>
                            <div className="fields">
                                {field('turn_seconds', 'Combat turn (seconds)', 5)}
                                {field('sight', 'Sight (tiles)', 1, 24)}
                                {field('hearing', 'Hearing (tiles)', 0, 32)}
                                {field('shared_sight', 'Share sight with party')}
                                {field('pvp', 'Player vs player combat')}
                            </div>
                            <TacticsEditor value={settings.tactics} update={(tactics) => option({ tactics })} />
                        </>
                    ),
                },
            ]}
        />
    );
}

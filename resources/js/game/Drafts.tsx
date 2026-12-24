import { LockOpen, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { request } from '../connection';
import { Grid } from './Grid';
import { generate, type Region, type Tile } from './world';
import { cutsRoutes, mergeTerrain, whole, withinMap } from './terrain';

type Request = { purpose: 'MapDraft' } | { purpose: 'SpriteDraft'; game: number; slot: string };
type Terrain = { tiles: Tile[] };
type Sprite = { pixels: string };

function DraftPrompt({ input, preview }: { input: Request; preview: (result: Terrain | Sprite) => void }) {
    const [prompt, describe] = useState(''),
        [pending, wait] = useState(false),
        [error, note] = useState('');
    const sprite = input.purpose === 'SpriteDraft';
    async function ask() {
        wait(true);
        note('');
        try {
            const body = sprite
                ? { purpose: input.purpose, game: input.game, prompt: input.slot + ' · ' + prompt }
                : { purpose: input.purpose, prompt };
            preview(await request<Terrain | Sprite>('/story/prompt', body));
        } catch (e) {
            note(String(e) + ' Your work is unchanged.');
        } finally {
            wait(false);
        }
    }
    return (
        <>
            <label>
                {sprite ? 'Describe an original 16 × 16 sprite' : 'Describe the terrain'}
                <textarea
                    value={prompt}
                    maxLength={720}
                    onChange={(e) => describe(e.target.value)}
                    placeholder={
                        sprite ? 'A brass lantern framed in teal' : 'A winding river with two forest crossings'
                    }
                />
            </label>
            <p>Uses your AI connection and daily allowance. Share only details intended for your provider.</p>
            <button className="outline" type="button" disabled={pending || !prompt.trim()} onClick={() => void ask()}>
                {pending ? 'Drafting…' : 'Generate preview'}
            </button>
            {error && <p role="alert">{error}</p>}
        </>
    );
}

export function TerrainTools({
    theme,
    region,
    seed,
    update,
}: {
    theme: number;
    region: Region;
    seed: number;
    update: (patch: Partial<Region>) => void;
}) {
    const [area, choose] = useState(whole);
    const [draft, preview] = useState<Tile[]>();
    const valid = withinMap(area);
    const regenerated = mergeTerrain(region, generate(seed, region.name).tiles, area, 'seed');
    const total = regenerated.filter((value, i) => value !== region.tiles[i]).length;
    const proposed = draft && mergeTerrain(region, draft, area, 'draft');
    const changed = proposed?.flatMap((tile, i) => (tile === region.tiles[i] ? [] : [i])) ?? [];
    const disconnected = proposed && cutsRoutes(region.tiles, proposed);
    function accept() {
        if (!valid || !proposed || disconnected || !changed.length) return;
        const locked =
            region.generation && region.generation !== 'Authored'
                ? [...new Set([...(region.locked ?? []), ...changed])]
                : region.locked;
        update({ tiles: proposed, locked });
        preview(undefined);
    }
    return (
        <>
            <details className="panel">
                <summary>
                    Generation area · ({area.left}, {area.top}) to ({area.right}, {area.bottom})
                </summary>
                <div className="builder-generation">
                    {(['left', 'top', 'right', 'bottom'] as const).map((key) => (
                        <label key={key} className="setting">
                            {key}
                            <input
                                type="number"
                                min={1}
                                max={key === 'left' || key === 'right' ? whole.right : whole.bottom}
                                value={area[key]}
                                onChange={(e) => choose({ ...area, [key]: Number(e.target.value) })}
                            />
                        </label>
                    ))}
                </div>
                <button className="outline" type="button" onClick={() => choose(whole)}>
                    Whole region
                </button>
            </details>
            {!valid && <p role="alert">Choose valid columns and rows in ascending order.</p>}
            {valid && (
                <p>
                    {total
                        ? 'Regenerating this area will change ' +
                          total +
                          ' tiles. Locked tiles and the starting camp stay in place.'
                        : 'The seed matches this area. Change the seed for a different layout.'}
                </p>
            )}
            <div className="row">
                <button
                    type="button"
                    className="outline"
                    disabled={!valid || !total}
                    onClick={() => update({ tiles: regenerated })}
                >
                    <RefreshCw aria-hidden /> Regenerate
                </button>
                <button
                    className="outline"
                    type="button"
                    disabled={!region.locked?.length}
                    onClick={() => update({ locked: [] })}
                >
                    <LockOpen aria-hidden /> Unlock all
                </button>
            </div>
            <details className="panel">
                <summary>Optional AI terrain</summary>
                <div className="stack">
                    <p>Only unlocked terrain inside the generation area changes. Camp and encounters stay in place.</p>
                    <DraftPrompt
                        input={{ purpose: 'MapDraft' }}
                        preview={(result) => {
                            if ('tiles' in result) preview(result.tiles);
                        }}
                    />
                    {proposed && (
                        <>
                            <div className="terrain-preview">
                                <Grid
                                    theme={theme}
                                    cells={proposed}
                                    marked={changed}
                                    select={(index) => {
                                        if (changed.includes(index)) {
                                            preview(draft?.map((tile, i) => (index === i ? region.tiles[i] : tile)));
                                        }
                                    }}
                                />
                            </div>
                            <p>
                                {changed.length} changed cells. Select a marked cell to keep the original. Regions
                                generated on arrival will keep applied changes locked.
                            </p>
                            {disconnected && (
                                <p role="alert">These changes block a route. Narrow the area or try another draft.</p>
                            )}
                            <div className="bar">
                                <button
                                    className="primary"
                                    type="button"
                                    disabled={!valid || disconnected || !changed.length}
                                    onClick={accept}
                                >
                                    Apply terrain
                                </button>
                                <button type="button" onClick={() => preview(undefined)}>
                                    Discard
                                </button>
                            </div>
                        </>
                    )}
                </div>
            </details>
        </>
    );
}

export function SpriteDraft({
    game,
    slot,
    shared,
    save,
}: {
    game: number;
    slot: string;
    shared: boolean;
    save: (pixels: string) => Promise<void>;
}) {
    const [sprite, show] = useState<string>(),
        [busy, wait] = useState(false);
    async function publish(pixels: string) {
        wait(true);
        try {
            await save(pixels);
        } finally {
            wait(false);
        }
    }
    return (
        <details>
            <summary>Optional AI sprite</summary>
            <div className="stack">
                <DraftPrompt
                    input={{ purpose: 'SpriteDraft', game, slot }}
                    preview={(draft) => {
                        if ('pixels' in draft) show(draft.pixels);
                    }}
                />
                {sprite && (
                    <>
                        <img
                            alt={slot + ' preview'}
                            width="128"
                            height="128"
                            style={{ imageRendering: 'pixelated' }}
                            src={'data:image/png;base64,' + sprite}
                        />
                        <div className="bar">
                            <button
                                disabled={busy}
                                type="button"
                                className="primary"
                                onClick={() => void publish(sprite)}
                            >
                                Publish {slot} {shared ? 'server-wide' : 'in this world'}
                            </button>
                            <button disabled={busy} type="button" onClick={() => show(undefined)}>
                                Discard
                            </button>
                        </div>
                    </>
                )}
            </div>
        </details>
    );
}

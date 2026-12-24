import { Download, History, ImagePlus, Palette, Upload } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { BuiltinGallery } from './BuiltinGallery';
import { SpriteDraft } from './Drafts';
import { request } from '../connection';
import { tiles } from './world';

export type Art = { slot: string; tag: string; pixels: string; id: number; shared: boolean };
type Pack = { active: Art[]; versions: Art[] };
export function useArt(id: number) {
    const [pack, set] = useState<Pack>({ active: [], versions: [] });
    const [error, fail] = useState('');
    async function refresh(signal?: AbortSignal) {
        fail('');
        try {
            const result = await request<Pack>('/games/' + id + '/art', undefined, signal);
            if (!signal?.aborted) set(result);
        } catch (e) {
            if (!signal?.aborted) fail(String(e));
        }
    }
    useEffect(() => {
        const abort = new AbortController();
        void refresh(abort.signal);
        return () => abort.abort();
    }, [id]);
    return { pack, refresh, error };
}

const sources = ['Miniatures', 'Import', 'Versions'] as const;
export function ArtLibrary({ id, admin, ai }: { id: number; admin: boolean; ai: boolean }) {
    const { pack, refresh, error: loadError } = useArt(id);
    const [slot, choose] = useState('Hero');
    const [spriteTag, label] = useState('');
    const [source, open] = useState<(typeof sources)[number]>('Miniatures');
    const [status, note] = useState('');
    const [error, fail] = useState('');
    const [busy, wait] = useState(false);
    const [shared, share] = useState(false);
    const [filter, search] = useState('');
    async function save(items: unknown) {
        if (busy) return;
        wait(true);
        note('');
        fail('');
        try {
            await request('/games/' + id + '/art', { pack: items, shared });
            note('Version published. Reopen the world to load the new art.');
            await refresh();
        } catch (e) {
            fail(String(e));
        } finally {
            wait(false);
        }
    }
    function download() {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(pack.active)], { type: 'application/json' }));
        link.download = 'art-pack.json';
        link.click();
        URL.revokeObjectURL(link.href);
    }
    const active = pack.active.find((item) => item.slot === slot);
    const versions = pack.versions.filter((v) =>
        (v.tag + ' ' + v.slot).toLowerCase().includes(filter.trim().toLowerCase()),
    );
    return (
        <fieldset disabled={busy} className="st-split">
            <section className="st-card st-flow">
                <h2>
                    <Palette />
                    Artwork &amp; packs
                </h2>
                <label>
                    Destination slot
                    <select
                        value={slot}
                        onChange={(e) => {
                            choose(e.target.value);
                            label('');
                            note('');
                            fail('');
                        }}
                    >
                        {['Hero', 'Friend', ...tiles].map((v) => (
                            <option key={v}>{v}</option>
                        ))}
                    </select>
                </label>
                <div className="st-line st-inset">
                    {active ? (
                        <img width="58" height="58" src={'data:image/png;base64,' + active.pixels} alt="" />
                    ) : (
                        <ImagePlus />
                    )}
                    <div>
                        <strong>{active?.tag ?? 'Default artwork'}</strong>
                        <small>
                            {slot} · {active ? (active.shared ? 'Server-wide' : 'This world') : 'Built-in'}
                        </small>
                    </div>
                </div>
                {admin && (
                    <label className="st-check">
                        <input type="checkbox" checked={shared} onChange={(e) => share(e.target.checked)} />
                        Publish server-wide
                    </label>
                )}
                {shared && <p className="st-warn">Changes affect all worlds without a local override for this slot.</p>}
                {loadError && <p role="alert">{loadError}</p>}
                <button type="button" className="st-button" disabled={!pack.active.length} onClick={download}>
                    <Download />
                    Export active custom art
                </button>
                {ai && (
                    <>
                        <SpriteDraft
                            key={slot}
                            game={id}
                            slot={slot}
                            shared={shared}
                            save={(pixels) => save([{ slot, tag: spriteTag.trim() || slot, pixels }])}
                        />
                        <label className="st-sprite-tag">
                            Sprite tag
                            <input
                                value={spriteTag}
                                maxLength={60}
                                placeholder={slot}
                                onChange={(e) => label(e.target.value)}
                            />
                        </label>
                    </>
                )}
                {error && <p role="alert">{error}</p>}
                {(status || busy) && (
                    <p role="status" className="st-good">
                        {busy ? 'Publishing…' : status}
                    </p>
                )}
            </section>
            <section className="st-card st-flow">
                <div className="st-switch">
                    {sources.map((s) => (
                        <button type="button" key={s} aria-pressed={source === s} onClick={() => open(s)}>
                            {s}
                        </button>
                    ))}
                </div>
                {source === 'Miniatures' && <BuiltinGallery key={slot} slot={slot} shared={shared} save={save} />}
                {source === 'Import' && <UploadForm key={slot} slot={slot} shared={shared} save={save} />}
                {source === 'Versions' && (
                    <>
                        <h2>
                            <History />
                            Recent versions
                        </h2>
                        <input
                            type="search"
                            aria-label="Search published versions"
                            value={filter}
                            onChange={(e) => search(e.target.value)}
                            placeholder="Tag or slot"
                        />
                        {!versions.length && (
                            <p>{pack.versions.length ? 'No versions match this filter.' : 'No custom versions yet.'}</p>
                        )}
                        <div className="st-rows">
                            {versions.map((v) => (
                                <Version key={v.id} art={v} shared={shared} save={save} />
                            ))}
                        </div>
                    </>
                )}
            </section>
        </fieldset>
    );
}

async function readArt(file: File, slot: string, tag: string): Promise<unknown> {
    if (file.size > 2000000) throw Error('Select a file under 2 MB.');
    if (file.name.toLowerCase().endsWith('.json')) {
        const items: unknown = JSON.parse(await file.text());
        if (!Array.isArray(items) || !items.length || items.length > 14)
            throw Error('Select an art pack with 1–14 items.');
        return items;
    }
    if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type))
        throw Error('Select a PNG, JPEG, WebP or JSON pack.');
    const image = await createImageBitmap(file, { resizeWidth: 128, resizeHeight: 128 });
    try {
        const canvas = document.createElement('canvas');
        canvas.width = 128;
        canvas.height = 128;
        const context = canvas.getContext('2d');
        if (!context) throw Error('Could not prepare an image.');
        context.drawImage(image, 0, 0, 128, 128);
        return [{ slot, tag: tag.trim() || slot, pixels: canvas.toDataURL('image/png').split(',')[1] }];
    } finally {
        image.close();
    }
}
type SaveProps = { shared: boolean; save: (items: unknown) => Promise<void> };
function UploadForm({ slot, shared, save }: SaveProps & { slot: string }) {
    const [file, select] = useState<File>();
    const [error, fail] = useState('');
    const [busy, wait] = useState(false);
    const pack = file?.name.toLowerCase().endsWith('.json');
    async function publish(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        if (!file) return;
        const form = new FormData(e.currentTarget);
        wait(true);
        fail('');
        try {
            const tag = form.get('tag');
            await save(await readArt(file, slot, typeof tag === 'string' ? tag : ''));
        } catch (e) {
            fail(e instanceof SyntaxError ? 'Select a valid JSON art pack.' : String(e));
        } finally {
            wait(false);
        }
    }
    return (
        <form className="st-flow" onSubmit={publish}>
            <h2>
                <Upload />
                Import artwork
            </h2>
            <p>Use a square PNG, JPEG or WebP, or a JSON art pack. Maximum file size is 2 MB.</p>
            <label>
                Choose file
                <input
                    disabled={busy}
                    required
                    type="file"
                    accept=".png,.webp,.jpg,.jpeg,.json"
                    onChange={(e) => {
                        select(e.target.files?.[0]);
                        fail('');
                    }}
                />
            </label>
            {pack ? (
                <p className="st-warn">A pack replaces art in every slot it contains.</p>
            ) : (
                <label>
                    Image tag
                    <input name="tag" maxLength={60} placeholder={slot} />
                </label>
            )}
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={!file || busy}>
                Publish {pack ? 'pack' : slot} {shared ? 'server-wide' : 'in this world'}
            </button>
        </form>
    );
}
function Version({ art, shared, save }: SaveProps & { art: Art }) {
    const [tag, label] = useState(art.tag);
    return (
        <details className="st-version">
            <summary>
                <img width="46" height="46" src={'data:image/png;base64,' + art.pixels} alt="" />
                <span>
                    {art.tag}
                    <small>
                        {art.slot} · #{art.id} · {art.shared ? 'Shared' : 'Local'}
                    </small>
                </span>
            </summary>
            <div className="st-flow">
                <label>
                    Tag for new version
                    <input value={tag} maxLength={60} onChange={(e) => label(e.target.value)} />
                </label>
                <button
                    className="st-button"
                    type="button"
                    disabled={!tag.trim()}
                    onClick={() => void save([{ slot: art.slot, tag: tag.trim(), pixels: art.pixels }])}
                >
                    Republish {art.slot} {shared ? 'server-wide' : 'in this world'}
                </button>
            </div>
        </details>
    );
}

import { BuiltinGallery } from './BuiltinGallery';
import { SpriteDraft } from './Drafts';
import { useEffect, useState } from 'react';
import { request } from '../connection';
import { tiles } from './world';
export type Art = { slot: string; tag: string; pixels: string; id: number; shared: boolean };
type Pack = { active: Art[]; versions: Art[] };
export function useArt(id: number) {
    const [pack, set] = useState<Pack>({ active: [], versions: [] });
    const refresh = () => request<Pack>('/games/' + id + '/art').then(set);
    useEffect(() => {
        void refresh().catch(() => set({ active: [], versions: [] }));
    }, [id]);
    return { pack, refresh };
}
export function ArtLibrary({ id, admin }: { id: number; admin: boolean }) {
    const { pack, refresh } = useArt(id);
    const [slot, choose] = useState('Hero'),
        [tag, label] = useState(''),
        [status, note] = useState(''),
        [shared, share] = useState(false);
    const [filter, search] = useState('');
    async function save(items: unknown) {
        try {
            await request('/games/' + id + '/art', { pack: items, shared });
            await refresh();
            note('Version published. Reopen the world to load the new art.');
        } catch (e) {
            note(String(e));
        }
    }
    async function upload(file: File) {
        if (file.size > 2000000) {
            note('Select a file under 2 MB.');
            return;
        }
        try {
            if (file.name.endsWith('.json')) {
                await save(JSON.parse(await file.text()));
                return;
            }
            if (!['image/png', 'image/webp', 'image/jpeg'].includes(file.type)) throw Error();
            const image = await createImageBitmap(file, { resizeWidth: 128, resizeHeight: 128 });
            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 128;
            canvas.getContext('2d')?.drawImage(image, 0, 0, 128, 128);
            image.close();
            await save([{ slot, tag: tag || slot, pixels: canvas.toDataURL('image/png').split(',')[1] }]);
        } catch {
            note('Select a valid image or art pack.');
        }
    }
    function download() {
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([JSON.stringify(pack.active)]));
        link.download = 'art-pack.json';
        link.click();
        URL.revokeObjectURL(link.href);
    }
    return (
        <details className="panel">
            <summary>Artwork &amp; packs</summary>
            <div className="stack">
                <p>
                    Choose a slot and upload a square image, or import a JSON art pack. Previous versions remain
                    available.
                </p>
                <div className="fields">
                    <label>
                        Slot
                        <select value={slot} onChange={(e) => choose(e.target.value)}>
                            {[...tiles, 'Hero', 'Friend'].map((v) => (
                                <option key={v}>{v}</option>
                            ))}
                        </select>
                    </label>
                    <label>
                        Tag and filter
                        <input maxLength={60} value={tag} onChange={(e) => label(e.target.value)} />
                    </label>
                    {admin && (
                        <label>
                            Publish server-wide
                            <input type="checkbox" checked={shared} onChange={(e) => share(e.target.checked)} />
                        </label>
                    )}
                    <label>
                        Publish artwork
                        <input
                            type="file"
                            accept=".png,.webp,.jpg,.json"
                            onChange={(e) => {
                                const f = e.target.files?.[0];
                                if (f) void upload(f);
                                e.target.value = '';
                            }}
                        />
                    </label>
                </div>
                <BuiltinGallery shared={shared} slot={slot} save={save} />
                <SpriteDraft
                    key={slot}
                    game={id}
                    slot={slot}
                    shared={shared}
                    save={(pixels) => save([{ slot, tag: tag || slot, pixels }])}
                />
                <p role="status">{status}</p>
                {pack.versions.length > 0 && (
                    <label>
                        Search published versions
                        <input
                            type="search"
                            value={filter}
                            onChange={(e) => search(e.target.value)}
                            placeholder="Tag or slot"
                        />
                    </label>
                )}
                <div className="fields">
                    {pack.versions
                        .filter((v) => [v.tag, v.slot].join(' ').toLowerCase().includes(filter.trim().toLowerCase()))
                        .map((v) => (
                            <Version key={v.id} art={v} shared={shared} save={save} />
                        ))}
                </div>
                <button className="outline" disabled={!pack.active.length} onClick={download}>
                    Export active custom art
                </button>
            </div>
        </details>
    );
}

function Version({ art, shared, save }: { art: Art; shared: boolean; save: (items: unknown) => Promise<void> }) {
    const [tag, label] = useState(art.tag);
    const [busy, wait] = useState(false);
    async function publish() {
        wait(true);
        try {
            await save([{ slot: art.slot, tag: tag.trim(), pixels: art.pixels }]);
        } finally {
            wait(false);
        }
    }
    return (
        <details>
            <summary>
                <img width="48" src={'data:image/png;base64,' + art.pixels} alt={art.tag} />
                {art.tag} · {art.slot} #{art.id} · {art.shared ? 'Shared' : 'Local'}
            </summary>
            <div className="stack">
                <label>
                    Tag for new version
                    <input value={tag} maxLength={60} onChange={(e) => label(e.target.value)} />
                </label>
                <button type="button" disabled={busy || !tag.trim()} onClick={() => void publish()}>
                    Republish {shared ? 'server-wide' : 'in this world'}
                </button>
            </div>
        </details>
    );
}

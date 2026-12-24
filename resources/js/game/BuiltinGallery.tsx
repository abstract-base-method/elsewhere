import { useState } from 'react';
import { matches, miniatures, position, rasterize } from './builtins';

type Entry = { slot: string; pixels: string; tag: string };
export function BuiltinGallery({
    shared,
    slot,
    save,
}: {
    shared: boolean;
    slot: string;
    save: (items: Entry[]) => Promise<void>;
}) {
    const [filter, search] = useState(''),
        [active, select] = useState(0),
        [tag, label] = useState('');
    const [busy, wait] = useState(false),
        [error, note] = useState('');
    const art = miniatures[active];
    async function publish() {
        wait(true);
        note('');
        try {
            await save([{ slot, pixels: await rasterize(active), tag: tag.trim() || art.name }]);
        } catch {
            note('Could not copy the built-in miniature.');
        } finally {
            wait(false);
        }
    }
    return (
        <details>
            <summary>Built-in miniatures</summary>
            <div className="stack">
                <p>Choose a miniature and tag a copy for this slot. Published versions join the active pack.</p>
                <label>
                    Search by name, slot or tags
                    <input
                        type="search"
                        value={filter}
                        onChange={(e) => search(e.target.value)}
                        placeholder="Stone, character, travel…"
                    />
                </label>
                <div className="fields">
                    {miniatures.map(
                        (icon, index) =>
                            matches(icon, filter) && (
                                <button
                                    key={icon.slot}
                                    type="button"
                                    className={active === index ? 'selected' : 'outline'}
                                    aria-pressed={active === index}
                                    disabled={busy}
                                    onClick={() => {
                                        select(index);
                                        label('');
                                    }}
                                >
                                    <span className="stack">
                                        <span aria-hidden className="relative mx-auto block h-14 w-14">
                                            <i className="figure" style={{ backgroundPosition: position(index) }} />
                                        </span>
                                        {icon.name}
                                        <small>
                                            {icon.slot} · {icon.tags}
                                        </small>
                                    </span>
                                </button>
                            ),
                    )}
                </div>
                {!miniatures.some((icon) => matches(icon, filter)) && <p>No matching miniatures.</p>}
                <label>
                    Tag this copy
                    <input maxLength={60} value={tag} onChange={(e) => label(e.target.value)} placeholder={art.name} />
                </label>
                <button
                    type="button"
                    className="primary"
                    disabled={busy || !matches(art, filter)}
                    onClick={() => void publish()}
                >
                    Publish {art.name} as {slot} {shared ? 'server-wide' : 'in this world'}
                </button>
                {error && <p role="alert">{error}</p>}
            </div>
        </details>
    );
}

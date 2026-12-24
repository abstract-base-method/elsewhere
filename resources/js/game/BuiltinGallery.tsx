import { useState } from 'react';
import { Check, Search } from 'lucide-react';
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
    const [filter, search] = useState('');
    const [active, select] = useState(() =>
        Math.max(
            0,
            miniatures.findIndex((icon) => icon.slot === slot),
        ),
    );
    const [tag, label] = useState('');
    const [busy, wait] = useState(false);
    const [error, note] = useState('');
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
        <div className="st-flow">
            <label className="st-query">
                <Search />
                <input
                    aria-label="Search built-in miniatures"
                    type="search"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                    placeholder="Name, slot or tag"
                />
            </label>
            <div className="st-miniatures">
                {miniatures.map(
                    (icon, i) =>
                        matches(icon, filter) && (
                            <button
                                key={icon.slot}
                                type="button"
                                title={icon.slot + ' · ' + icon.tags}
                                aria-pressed={active === i}
                                disabled={busy}
                                onClick={() => {
                                    select(i);
                                    label('');
                                }}
                            >
                                <span aria-hidden style={{ backgroundPosition: position(i) }} />
                                {icon.name}
                                {active === i && <Check />}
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
    );
}

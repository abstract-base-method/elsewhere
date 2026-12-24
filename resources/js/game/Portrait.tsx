import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useState } from 'react';
export function atlasPosition(i: number) {
    return ((i % 4) * 100) / 3 + '% ' + (Math.floor(i / 4) * 100) / 3 + '%';
}
export function Portrait({ id }: { id: number }) {
    return <span aria-hidden className="portrait" style={{ backgroundPosition: atlasPosition(id) }} />;
}

export function usePortrait(game: number, viewer: number, theme?: number) {
    const key = 'portrait-' + game + '-' + viewer;
    const [pick, choose] = useState<number | null>(() => {
        try {
            const stored = localStorage.getItem(key);
            if (stored !== null && /^(?:[0-9]|1[0-5])$/.test(stored)) return Number(stored);
        } catch {
            /* Storage is optional. */
        }
        return null;
    });
    const id = pick ?? [0, 4, 8, 12, 14][theme ?? 0] ?? 0;
    function shift(direction: number) {
        const next = (id + 16 + direction) % 16;
        choose(next);
        try {
            localStorage.setItem(key, String(next));
        } catch {
            /* Session choice still works. */
        }
    }
    return { id, shift };
}

export function PortraitPicker({ id, shift }: ReturnType<typeof usePortrait>) {
    return (
        <div className="portraitPicker">
            <button className="icon" type="button" onClick={() => shift(-1)} aria-label="Previous portrait">
                <ChevronLeft />
            </button>
            <Portrait id={id} />
            <button className="icon" type="button" onClick={() => shift(1)} aria-label="Next portrait">
                <ChevronRight />
            </button>
            <small aria-live="polite">Portrait {id + 1} of 16 · This device</small>
        </div>
    );
}

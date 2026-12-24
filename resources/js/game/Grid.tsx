import {
    Trees,
    Flame,
    DoorClosed,
    Skull,
    PackageOpen,
    MessageCircle,
    Sun,
    Landmark,
    Signpost,
    UserRound,
} from 'lucide-react';
import { type Tile, width } from './world';
const icons = {
    Grove: Trees,
    Camp: Flame,
    Gate: DoorClosed,
    Guard: Skull,
    Cache: PackageOpen,
    Guide: MessageCircle,
    Beacon: Sun,
    Ruin: Landmark,
    Exit: Signpost,
    Floor: null,
    Wall: null,
    Water: null,
};
import type { Art } from './Art';
const figures = [
    'Wall',
    'Grove',
    'Camp',
    'Gate',
    'Guard',
    'Cache',
    'Guide',
    'Beacon',
    'Ruin',
    'Exit',
    'Hero',
    'Friend',
];
function sprite(index: number) {
    return (
        <i
            className="figure"
            style={{ backgroundPosition: ((index % 4) * 100) / 3 + '% ' + Math.floor(index / 4) * 50 + '%' }}
        />
    );
}
interface GridProps {
    art?: Art[];
    theme: number;
    cells: (Tile | null)[];
    sight?: boolean[];
    heights?: number[];
    weather?: string;
    night?: boolean;
    at?: number;
    others?: number[];
    residents?: { at: number; id: number; name: string }[];
    marked?: number[];
    select: (i: number) => void;
    hover?: (i: number) => void;
}
const position = (i: number) => ({ left: (i % width) * 6.25 + '%', top: (Math.floor(i / width) * 100) / 12 + '%' });
export function Grid({
    heights = [],
    weather,
    night,
    art = [],
    theme,
    cells,
    sight,
    at,
    others = [],
    residents = [],
    marked = [],
    select,
    hover,
}: GridProps) {
    const custom = (slot: string) => {
        const item = art.find((v) => v.slot === slot);
        return item ? <img className="figure" alt="" src={'data:image/png;base64,' + item.pixels} /> : null;
    };
    return (
        <div
            className={'board biome' + theme}
            data-weather={weather}
            data-night={night}
            onMouseLeave={() => hover?.(-1)}
        >
            {cells.map((tile, i) => {
                const Icon = tile && icons[tile];
                return (
                    <button
                        type="button"
                        key={i}
                        data-height={heights[i] || undefined}
                        style={
                            heights[i]
                                ? {
                                      boxShadow: 'inset 0 -' + heights[i] * 2 + 'px 0 #0006',
                                      backgroundImage: 'linear-gradient(#f5dba1' + heights[i] * 10 + ', transparent)',
                                  }
                                : undefined
                        }
                        aria-label={(tile ?? 'Unknown') + ' ' + i}
                        title={
                            (tile ?? 'Unseen') +
                            ' · ' +
                            ((i % 16) + 1) +
                            ', ' +
                            (Math.floor(i / 16) + 1) +
                            ' · Height ' +
                            (heights[i] ?? 0)
                        }
                        className={[
                            'square',
                            tile ?? 'dark',
                            sight && !sight[i] ? 'memory' : '',
                            marked.includes(i) ? 'marked' : '',
                        ].join(' ')}
                        onMouseEnter={() => hover?.(i)}
                        onClick={() => select(i)}
                    >
                        {tile &&
                            (custom(tile) ??
                                (theme === 0 && figures.includes(tile)
                                    ? sprite(figures.indexOf(tile))
                                    : Icon && <Icon />))}
                    </button>
                );
            })}
            {residents.map((r) => (
                <span key={'npc' + r.id} className="token friend" style={position(r.at)} aria-label={r.name}>
                    <MessageCircle />
                </span>
            ))}
            {[...new Set(others)].map((i, n) => (
                <span key={n} className="token friend" style={position(i)}>
                    {custom('Friend') ?? (theme === 0 ? sprite(11) : <UserRound />)}
                </span>
            ))}
            {at !== undefined && (
                <span className="token" style={position(at)}>
                    {custom('Hero') ?? (theme === 0 ? sprite(10) : <UserRound />)}
                </span>
            )}
        </div>
    );
}

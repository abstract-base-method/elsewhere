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
interface GridProps {
    theme: number;
    cells: (Tile | null)[];
    sight?: boolean[];
    at?: number;
    others?: number[];
    marked?: number[];
    select: (i: number) => void;
    hover?: (i: number) => void;
}
const position = (i: number) => ({ left: (i % width) * 6.25 + '%', top: (Math.floor(i / width) * 100) / 12 + '%' });
export function Grid({ theme, cells, sight, at, others = [], marked = [], select, hover }: GridProps) {
    return (
        <div className={'board biome' + theme} onMouseLeave={() => hover?.(-1)}>
            {cells.map((tile, i) => {
                const Icon = tile && icons[tile];
                return (
                    <button
                        type="button"
                        key={i}
                        aria-label={(tile ?? 'Unknown') + ' ' + i}
                        title={(tile ?? 'Unseen') + ' · ' + ((i % 16) + 1) + ', ' + (Math.floor(i / 16) + 1)}
                        className={[
                            'square',
                            tile ?? 'dark',
                            sight && !sight[i] ? 'memory' : '',
                            marked.includes(i) ? 'marked' : '',
                        ].join(' ')}
                        onMouseEnter={() => hover?.(i)}
                        onClick={() => select(i)}
                    >
                        {Icon && <Icon />}
                    </button>
                );
            })}
            {others.map((i, n) => (
                <span key={n} className="token friend" style={position(i)}>
                    <UserRound />
                </span>
            ))}
            {at !== undefined && (
                <span className="token" style={position(at)}>
                    <UserRound />
                </span>
            )}
        </div>
    );
}

import { MessageCircle } from 'lucide-react';
import { useRef, useState, type KeyboardEvent } from 'react';
import { figures, position as spritePosition } from './builtins';
import { type Tile, width } from './world';
import { atlasPosition, Portrait } from './Portrait';
import { cursorStep, canInteract } from './navigation';
import type { Art } from './Art';

function miniature(theme: number, slot: string) {
    const index = figures.indexOf(slot);
    if (index < 0) return null;
    const alternate = theme !== 0 && index < 8;
    return alternate ? (
        <i className="figure prop" style={{ backgroundPosition: atlasPosition(index + (theme >= 3 ? 8 : 0)) }} />
    ) : (
        <i className="figure" style={{ backgroundPosition: spritePosition(index) }} />
    );
}

export interface GridProps {
    art?: Art[];
    theme: number;
    cells: (Tile | null)[];
    sight?: boolean[];
    heights?: number[];
    weather?: string;
    night?: boolean;
    at?: number;
    startAt?: number;
    others?: number[];
    residents?: { at: number; id: number; name: string }[];
    marked?: number[];
    select: (i: number) => void;
    hover?: (i: number) => void;
    look?: (i: number) => void;
    selection?: number;
    portrait?: number;
}
const position = (i: number) => ({ left: (i % width) * 6.25 + '%', top: (Math.floor(i / width) * 100) / 12 + '%' });
function ground(i: number, theme: number) {
    const east = theme === 1 || theme === 2 || theme === 4;
    return (
        (((i % width) + (east ? width : 0)) * 100) / 31 +
        '% ' +
        ((Math.floor(i / width) + (theme >= 3 ? 12 : 0)) * 100) / 23 +
        '%'
    );
}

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
    look,
    selection,
    portrait,
    startAt,
}: GridProps) {
    const root = useRef<HTMLDivElement>(null);
    const [cursor, point] = useState(startAt ?? at ?? 0);
    const sprites = new Map(art.map((item) => [item.slot, item.pixels]));
    function custom(slot: string) {
        const src = sprites.get(slot);
        return src ? <img className="figure" alt="" draggable={false} src={'data:image/png;base64,' + src} /> : null;
    }
    function arrow(e: KeyboardEvent<HTMLButtonElement>, i: number) {
        const next = cursorStep(i, e.key);
        if (next === undefined || e.altKey || e.ctrlKey || e.metaKey) return;
        e.preventDefault();
        e.stopPropagation();
        root.current?.querySelectorAll<HTMLButtonElement>('.square')[next]?.focus({ preventScroll: at !== undefined });
    }
    const groups = new Map<number, number>();
    for (const i of others) groups.set(i, (groups.get(i) ?? 0) + 1);
    return (
        <div
            ref={root}
            className={'board biome' + theme}
            data-weather={weather}
            data-night={night}
            role="group"
            aria-label="Region map · Arrow keys to browse, Enter to select"
            onMouseLeave={() => hover?.(-1)}
        >
            {cells.map((tile, i) => {
                const person = residents.find((r) => r.at === i);
                const edge =
                    tile && sight
                        ? {
                              borderTopLeftRadius: i % width && !cells[i - 1] && !cells[i - width] ? '35%' : undefined,
                              borderTopRightRadius:
                                  i % width !== width - 1 && !cells[i + 1] && !cells[i - width] ? '35%' : undefined,
                              borderBottomLeftRadius:
                                  i % width && !cells[i - 1] && !cells[i + width] ? '35%' : undefined,
                              borderBottomRightRadius:
                                  i % width !== width - 1 && !cells[i + 1] && !cells[i + width] ? '35%' : undefined,
                          }
                        : {};
                const label = [
                    tile ?? 'Unknown',
                    (i % width) + 1 + ', ' + (Math.floor(i / width) + 1),
                    tile && sight && !sight[i] ? 'Remembered' : '',
                    heights[i] ? 'Height ' + heights[i] : '',
                    at === i ? 'You' : '',
                    person?.name,
                    groups.has(i) ? 'Travelers ' + groups.get(i) : '',
                ]
                    .filter(Boolean)
                    .join(' · ');
                const notable = canInteract(tile) || tile === 'Camp' || tile === 'Exit';
                return (
                    <button
                        key={i}
                        type="button"
                        tabIndex={cursor === i ? 0 : -1}
                        data-height={heights[i] || undefined}
                        style={
                            tile
                                ? {
                                      ...edge,
                                      backgroundPosition:
                                          tile === 'Water'
                                              ? ((i % 4) * 100) / 3 + '% ' + (Math.floor(i / width) % 3) * 50 + '%'
                                              : ground(i, theme),
                                      borderBottomWidth: heights[i] ? heights[i] * 2 : undefined,
                                  }
                                : undefined
                        }
                        aria-label={label}
                        title={label}
                        className={[
                            'square',
                            tile ?? 'dark',
                            tile && sight && !sight[i] ? 'memory' : '',
                            marked.includes(i) ? 'marked' : '',
                            selection === i ? 'target' : '',
                            at === i ? 'occupied' : '',
                        ].join(' ')}
                        onFocus={(e) => {
                            point(i);
                            if (e.currentTarget.matches(':focus-visible')) {
                                look?.(i);
                                hover?.(i);
                            }
                        }}
                        onBlur={() => hover?.(-1)}
                        onKeyDown={(e) => arrow(e, i)}
                        onMouseEnter={() => hover?.(i)}
                        onClick={() => select(i)}
                    >
                        {tile && (custom(tile) ?? miniature(theme, tile))}
                        {at !== undefined && at !== i && sight?.[i] && (person || notable) && (
                            <span className="tileName">{notable ? tile : person?.name}</span>
                        )}
                    </button>
                );
            })}
            {residents.map((r) => {
                const shared = r.at === at || groups.has(r.at) || cells[r.at] !== 'Floor';
                const index = [2, 6, 10, 13, 15][theme];
                return (
                    <span
                        key={'npc' + r.id}
                        className={'token resident' + (shared ? ' coLocated' : '')}
                        style={position(r.at)}
                    >
                        {!shared && <Portrait id={index === portrait ? index - 1 : index} />}
                        <MessageCircle />
                    </span>
                );
            })}
            {[...groups].map(([i, n]) => (
                <span key={i} className={'token friend' + (i === at ? ' shared' : '')} style={position(i)}>
                    {i !== at && (custom('Friend') ?? miniature(theme, 'Friend'))}
                    {(n > 1 || i === at) && <b>+{n}</b>}
                </span>
            ))}
            {at !== undefined && (
                <span className="token self" style={position(at)}>
                    {custom('Hero') ?? (portrait !== undefined ? <Portrait id={portrait} /> : miniature(theme, 'Hero'))}
                </span>
            )}
        </div>
    );
}

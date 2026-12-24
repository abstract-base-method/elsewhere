import { useLayoutEffect, useRef, useState, type PointerEvent } from 'react';
import { Focus, Minus, Plus, Maximize, Gamepad2, ArrowUp, ArrowLeft, ArrowDown, ArrowRight } from 'lucide-react';
import { Grid, type GridProps } from './Grid';
import { center, camera } from './navigation';
import { width, size } from './world';

type Drag = { id: number; x: number; y: number; left: number; top: number; moving: boolean };
type MapProps = GridProps & { at: number; step?: (to: number) => void };

export function MapStage({ step, ...props }: MapProps) {
    const root = useRef<HTMLDivElement>(null);
    const drag = useRef<Drag | null>(null);
    const [box, resize] = useState({ w: 0, h: 0 });
    const [pad, toggle] = useState(false);
    const [level, zoom] = useState(1);
    const [pin, pan] = useState<{ x: number; y: number; at: number }>();
    useLayoutEffect(() => {
        if (!root.current) return;
        const observer = new ResizeObserver(([entry]) =>
            resize({ w: entry.contentRect.width, h: entry.contentRect.height }),
        );
        observer.observe(root.current);
        return () => observer.disconnect();
    }, []);
    const { w, h } = box,
        rows = size / width;
    const cell =
        level === 0 ? Math.max(26, Math.min(w / width, h / rows)) : Math.max(38, Math.min(w / 8, h / 6.8)) * level;
    const focus = pin?.at === props.at ? pin : center(props.at);
    const left = camera(w, cell * width, cell * focus.x),
        top = camera(h, cell * rows, cell * focus.y);
    function move(e: PointerEvent<HTMLDivElement>) {
        const previous = drag.current;
        if (!previous || previous.id !== e.pointerId || !e.buttons) return;
        const dx = e.clientX - previous.x,
            dy = e.clientY - previous.y;
        if (!previous.moving && Math.hypot(dx, dy) < 7) return;
        if (!previous.moving) {
            previous.moving = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            props.hover?.(-1);
        }
        pan({ x: (w / 2 - previous.left - dx) / cell, y: (h / 2 - previous.top - dy) / cell, at: props.at });
    }
    return (
        <div className="mapStage" ref={root}>
            <div
                className="mapWindow"
                onPointerDown={(e) => {
                    if (e.isPrimary && e.button === 0)
                        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, left, top, moving: false };
                }}
                onPointerMove={move}
                onPointerCancel={() => {
                    drag.current = null;
                }}
                onClickCapture={(e) => {
                    if (e.detail && drag.current?.moving) e.stopPropagation();
                    drag.current = null;
                }}
            >
                <div
                    className="mapPlane"
                    style={{
                        width: width * cell,
                        height: rows * cell,
                        transform: 'translate3d(' + left + 'px,' + top + 'px,0)',
                        transition: drag.current?.moving ? 'none' : undefined,
                    }}
                >
                    <Grid {...props} look={(i) => pan({ ...center(i), at: props.at })} />
                </div>
            </div>
            {step && pad && (
                <div className="mapPad" aria-label="Move one square" role="group">
                    {[ArrowUp, ArrowLeft, ArrowDown, ArrowRight].map((Arrow, i) => (
                        <button
                            key={i}
                            aria-label={'Move ' + ['north', 'west', 'south', 'east'][i]}
                            onClick={() => step(props.at + [-width, -1, width, 1][i])}
                        >
                            <Arrow />
                        </button>
                    ))}
                </div>
            )}
            <div className="mapZoom">
                {step && (
                    <button
                        title="Direction buttons"
                        aria-label="Direction buttons"
                        aria-pressed={pad}
                        onClick={() => toggle(!pad)}
                    >
                        <Gamepad2 />
                    </button>
                )}
                <button
                    title="Zoom in"
                    aria-label="Zoom in"
                    disabled={level >= 1.75}
                    onClick={() => zoom(level === 0 ? 1 : level + 0.25)}
                >
                    <Plus />
                </button>
                <button
                    title="Zoom out"
                    aria-label="Zoom out"
                    disabled={level === 0}
                    onClick={() => zoom(level <= 0.75 ? 0 : level - 0.25)}
                >
                    <Minus />
                </button>
                <button
                    title="Show region"
                    aria-label="Show region"
                    onClick={() => {
                        pan(undefined);
                        zoom(0);
                    }}
                >
                    <Maximize />
                </button>
                <button
                    title="Find my character"
                    aria-label="Find my character"
                    onClick={() => {
                        pan(undefined);
                        zoom(1);
                    }}
                >
                    <Focus />
                </button>
            </div>
        </div>
    );
}

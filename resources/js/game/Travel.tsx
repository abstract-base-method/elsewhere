import type { Departure } from './adventure';
import { Compass, Footprints } from 'lucide-react';

interface Routes {
    departures: Departure[] | null;
    regions: string[];
    origin: number;
    visited: number[];
    theme: number;
    travel: (index: number) => void;
}
const pins = [
    [17, 66],
    [48, 28],
    [82, 53],
    [47, 78],
    [79, 19],
    [20, 23],
    [79, 84],
    [50, 52],
] as const;

export function Travel({ regions, origin, visited, theme, travel, departures }: Routes) {
    const available = (region: number) => departures === null || departures.some((d) => d.region === region);
    const [x, y] = pins[origin];
    return (
        <>
            <div className={'regionMap art art' + theme}>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    {regions.map((_, index) => {
                        if (!available(index)) return null;
                        const [a, b] = pins[index];
                        return <path key={index} d={`M${x} ${y} Q${(x + a) / 2} ${(y + b) / 2 - 13} ${a} ${b}`} />;
                    })}
                </svg>
                {regions.map((name, index) => (
                    <button
                        type="button"
                        disabled={!available(index)}
                        key={index}
                        style={{ left: pins[index][0] + '%', top: pins[index][1] + '%' }}
                        className={index === origin ? 'currentPin' : ''}
                        title={name}
                        aria-label={'Travel to ' + name}
                        onClick={() => travel(index)}
                    >
                        {index + 1}
                    </button>
                ))}
            </div>
            <p>
                {departures === null
                    ? 'Travel from a camp or signpost.'
                    : departures.length
                      ? 'Passages available here'
                      : 'Find a linked camp or exit to travel.'}
            </p>
            {regions.map((name, index) => (
                <button key={index} className="outline" disabled={!available(index)} onClick={() => travel(index)}>
                    {index + 1} · {name}
                    {departures
                        ?.filter((d) => d.region === index)
                        .map((d) => (
                            <span key={d.name}> via {d.name}</span>
                        ))}
                    {origin === index ? (
                        <Compass aria-label="You are here" />
                    ) : visited.includes(index) ? (
                        <Footprints aria-label="Visited" />
                    ) : null}
                </button>
            ))}
        </>
    );
}

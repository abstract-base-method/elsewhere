import { Compass, Footprints } from 'lucide-react';

interface Routes {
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

export function Travel({ regions, origin, visited, theme, travel }: Routes) {
    const [x, y] = pins[origin];
    return (
        <>
            <div className={'regionMap art art' + theme}>
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                    {regions.map((_, index) => {
                        const [a, b] = pins[index];
                        return <path key={index} d={`M${x} ${y} Q${(x + a) / 2} ${(y + b) / 2 - 13} ${a} ${b}`} />;
                    })}
                </svg>
                {regions.map((name, index) => (
                    <button
                        type="button"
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
            <p>Travel from a camp or signpost.</p>
            {regions.map((name, index) => (
                <button key={index} className="outline" onClick={() => travel(index)}>
                    {index + 1} · {name}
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

const timeouts = ['Skip', 'Brace', 'Retreat', 'Survive', 'Delegate'] as const;
const ranks = ['Trail', 'Left', 'Right', 'Rear'] as const;
export const defaults = {
    timeout: 'Brace' as (typeof timeouts)[number],
    grace: 0,
    hold_logout: true,
    consent: true,
    theft: false,
    sabotage: false,
    looting: false,
    safe_camps: true,
    protect_allies: true,
    friendly_fire: false,
    infamy: 1,
    stealth: true,
    memory: true,
    darkvision: false,
    night_penalty: 1,
    fog_penalty: 2,
};
export type Tactics = typeof defaults;
export type PlayerControls = Pick<Tactics, 'timeout' | 'consent' | 'theft' | 'looting' | 'sabotage' | 'stealth'>;
export type Stance = { consent: boolean; hidden: boolean; formation: (typeof ranks)[number]; delegate: number | null };
export type Tactic =
    | { Consent: boolean }
    | { Sneak: boolean }
    | 'Search'
    | { Formation: Stance['formation'] }
    | { Delegate: number | null }
    | { Cover: number }
    | { Steal: number }
    | { Sabotage: number }
    | { Loot: number };
export function TacticsEditor({ value = defaults, update }: { value?: Tactics; update: (next: Tactics) => void }) {
    return (
        <fieldset className="fields">
            <legend>Encounters and perception</legend>
            {Object.entries(value).map(([key, item]) => {
                const set = (next: string | number | boolean) => update({ ...value, [key]: next });
                return (
                    <label key={key} className="setting">
                        {key.replaceAll('_', ' ')}
                        {typeof item === 'boolean' ? (
                            <input type="checkbox" checked={item} onChange={(e) => set(e.target.checked)} />
                        ) : typeof item === 'number' ? (
                            <input
                                type="number"
                                value={item}
                                min={0}
                                max={key === 'grace' ? 65535 : 255}
                                onChange={(e) => set(Number(e.target.value))}
                            />
                        ) : (
                            <select value={item} onChange={(e) => set(e.target.value)}>
                                {timeouts.map((t) => (
                                    <option key={t}>{t}</option>
                                ))}
                            </select>
                        )}
                    </label>
                );
            })}
        </fieldset>
    );
}
type Props = { rules: PlayerControls; stance: Stance; act: (order: Tactic) => void };
export function Posture({ rules, stance, act }: Props) {
    return (
        <div className="stack">
            <div className="bar">
                {rules.consent && (
                    <button aria-pressed={stance.consent} onClick={() => act({ Consent: !stance.consent })}>
                        {stance.consent ? 'Withdraw PvP consent' : 'Opt into PvP'}
                    </button>
                )}
                {rules.stealth && (
                    <>
                        <button onClick={() => act({ Sneak: !stance.hidden })}>
                            {stance.hidden ? 'Reveal yourself' : 'Sneak'}
                        </button>
                        <button onClick={() => act('Search')}>Search for travelers</button>
                    </>
                )}
                {stance.delegate !== null && <button onClick={() => act({ Delegate: null })}>Revoke delegation</button>}
            </div>
            <label>
                Position when following
                <select
                    value={stance.formation}
                    onChange={(e) => act({ Formation: e.target.value as Stance['formation'] })}
                >
                    {ranks.map((f) => (
                        <option key={f}>{f}</option>
                    ))}
                </select>
            </label>
        </div>
    );
}
export function TargetActions({
    rules,
    act,
    target,
    cover,
    ally,
    down,
}: Omit<Props, 'stance'> & { target: number; cover: boolean; ally: boolean; down: boolean }) {
    return (
        <>
            {rules.timeout === 'Delegate' && ally && (
                <button onClick={() => act({ Delegate: target })}>Delegate defense</button>
            )}
            {cover && <button onClick={() => act({ Cover: target })}>Defend ally</button>}
            {rules.theft && !down && <button onClick={() => act({ Steal: target })}>Steal</button>}
            {rules.sabotage && !down && <button onClick={() => act({ Sabotage: target })}>Sabotage</button>}
            {rules.looting && down && <button onClick={() => act({ Loot: target })}>Loot</button>}
        </>
    );
}

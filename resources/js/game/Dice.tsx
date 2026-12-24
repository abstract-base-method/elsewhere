import { useState } from 'react';
import { Dices, Plus, Trash2 } from 'lucide-react';
import { checks, defaultDice, type DiceRules, type Settings } from './world';
import '../../css/dice.css';

type Method = Settings['check'];
type Group = DiceRules['groups'][number];
type Fields = {
    check: Method;
    rules: DiceRules;
    change: (value: DiceRules) => void;
};
const labels = {
    threshold: 'Success threshold',
    critical_success: 'Critical success at or above',
    critical_failure: 'Critical failure at or below',
} as const;
export function DiceFields({ check, rules, change }: Fields) {
    const update = (patch: Partial<DiceRules>) => change({ ...rules, ...patch });
    function edit(index: number, patch: Partial<Group>) {
        update({ groups: rules.groups.map((group, i) => (i === index ? { ...group, ...patch } : group)) });
    }
    return (
        <section className="diceFields stack">
            {check === 'Combined' && (
                <>
                    <strong>{rules.groups.map(({ count, faces }) => count + 'd' + faces).join(' + ')}</strong>
                    {rules.groups.map((g, index) => (
                        <div className="diceRow" key={index}>
                            <label>
                                Dice
                                <input
                                    type="number"
                                    required
                                    min={1}
                                    max={20}
                                    value={g.count}
                                    onChange={(e) => edit(index, { count: Number(e.target.value) })}
                                />
                            </label>
                            <label>
                                Faces
                                <input
                                    type="number"
                                    required
                                    min={2}
                                    max={1000}
                                    value={g.faces}
                                    onChange={(e) => edit(index, { faces: Number(e.target.value) })}
                                />
                            </label>
                            <button
                                type="button"
                                aria-label="Remove group"
                                disabled={rules.groups.length === 1}
                                onClick={() => update({ groups: rules.groups.filter((_, i) => i !== index) })}
                            >
                                <Trash2 />
                            </button>
                        </div>
                    ))}
                    <button
                        type="button"
                        className="outline"
                        disabled={rules.groups.length >= 6}
                        onClick={() => update({ groups: [...rules.groups, { count: 1, faces: 6 }] })}
                    >
                        <Plus /> Add group
                    </button>
                    <small>Up to 20 dice across six groups.</small>
                </>
            )}
            <div className="fields">
                <label>
                    Modifier
                    <input
                        type="number"
                        min={-1000}
                        max={1000}
                        required
                        value={rules.modifier}
                        onChange={(e) => update({ modifier: Number(e.target.value) })}
                    />
                </label>
                {(Object.keys(labels) as (keyof typeof labels)[]).map((key) =>
                    key === 'threshold' && check === 'Opposed' ? null : (
                        <label key={key}>
                            {labels[key]}
                            <input
                                type="number"
                                min={0}
                                max={20000}
                                value={rules[key] ?? ''}
                                placeholder={key === 'threshold' ? 'Default' : 'Off'}
                                onChange={(e) =>
                                    update({ [key]: e.target.value === '' ? null : Number(e.target.value) })
                                }
                            />
                        </label>
                    ),
                )}
            </div>
            <small>
                Critical outcomes use the roll before modifiers. Leave both critical fields empty to disable them.
            </small>
            <label className="bar">
                <input
                    type="checkbox"
                    checked={rules.hide_numbers}
                    onChange={(e) => update({ hide_numbers: e.target.checked })}
                />
                Show outcome only
            </label>
        </section>
    );
}

export type Cast = { kind: 'Cast'; check: Method; dice: DiceRules; share: boolean };
export function DiceTray({ cast }: { cast: (action: Cast) => Promise<string | undefined> }) {
    const [check, method] = useState<Method>('D20');
    const [rules, change] = useState(defaultDice);
    const [share, publish] = useState(false);
    const [pending, wait] = useState(false);
    const [result, show] = useState<string>();
    async function submit() {
        wait(true);
        show(undefined);
        try {
            show(await cast({ kind: 'Cast', check, dice: rules, share }));
        } finally {
            wait(false);
        }
    }
    return (
        <form
            className="stack"
            onSubmit={(event) => {
                event.preventDefault();
                void submit();
            }}
        >
            <p>Practice rolls go into your journal. They do not change encounters.</p>
            <div className="diceResult" role="status" aria-live="polite">
                <Dices className={pending ? 'rolling' : ''} />
                {pending ? 'Rolling…' : result || 'Ready to roll'}
            </div>
            <label>
                Method
                <select value={check} onChange={(e) => method(e.target.value as Method)}>
                    {checks.map((kind) => (
                        <option key={kind}>{kind}</option>
                    ))}
                </select>
            </label>
            <DiceFields check={check} rules={rules} change={change} />
            <label className="bar">
                <input type="checkbox" checked={share} onChange={(e) => publish(e.target.checked)} />
                Share with party
            </label>
            <button className="primary" disabled={pending}>
                Roll
            </button>
        </form>
    );
}

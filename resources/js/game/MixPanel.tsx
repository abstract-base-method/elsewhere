import { Check, CircleCheck, Layers, Undo2 } from 'lucide-react';
import { useState } from 'react';
import { request } from '../connection';
import { combine, parts, readBlueprint, type Section } from './mixing';
import { preset, themes, type Blueprint } from './world';

const validate = (blueprint: unknown) => request<Blueprint>('/blueprints', { blueprint });

type Preview = { base: Blueprint; result: Blueprint };
export function MixPanel({ current, apply }: { current: Blueprint; apply: (bp: Blueprint) => void }) {
    const [source, choose] = useState<Blueprint>();
    const [title, label] = useState('');
    const [selected, select] = useState(new Set<Section>());
    const [preview, show] = useState<Preview>();
    const [busy, wait] = useState(false);
    const [error, note] = useState('');
    const [previous, remember] = useState<Preview>();
    async function read(name: string, get: () => Promise<Blueprint>) {
        wait(true);
        note('');
        show(undefined);
        choose(undefined);
        select(new Set());
        try {
            choose(await get());
            label(name);
        } catch (e) {
            note(String(e));
        } finally {
            wait(false);
        }
    }
    function toggle(section: Section) {
        const next = new Set(selected);
        if (next.has(section)) next.delete(section);
        else next.add(section);
        select(next);
        show(undefined);
        note('');
    }
    async function check() {
        if (!source || !selected.size) return;
        wait(true);
        note('');
        show(undefined);
        try {
            const result = await validate(combine(current, source, selected));
            show({ base: current, result });
        } catch (e) {
            note(String(e) + ' Check dependencies between regions, chapters and rules. Your draft is unchanged.');
        } finally {
            wait(false);
        }
    }
    const ready = preview?.base === current;
    return (
        <section className="editor-sheet stack">
            <h3>
                <Layers aria-hidden />
                Choose a source
            </h3>
            <div className="builder-themes">
                {themes.map((name, i) => (
                    <button
                        key={name}
                        type="button"
                        aria-pressed={title === name && !!source}
                        disabled={busy}
                        onClick={() => void read(name, () => validate(preset(i, current.seed)))}
                    >
                        <span className={'art art' + i} aria-hidden />
                        {title === name && source && <Check aria-hidden />}
                        <strong>{name}</strong>
                    </button>
                ))}
            </div>
            <label>
                Or import an exported world (JSON, up to 150 KB)
                <input
                    type="file"
                    accept=".json,application/json"
                    disabled={busy}
                    onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        if (file) void read(file.name, () => readBlueprint(file, validate));
                    }}
                />
            </label>
            {source && (
                <>
                    <h3>From {title}</h3>
                    <p>
                        Selected sections replace the matching parts of your draft, including any locked maps you
                        choose. The title stays the same.
                    </p>
                    <div className="fields builder-mix-source">
                        {parts(source).map((part) => (
                            <label key={part.key}>
                                <span className="setting">
                                    <input
                                        type="checkbox"
                                        disabled={busy}
                                        checked={selected.has(part.key)}
                                        onChange={() => toggle(part.key)}
                                    />{' '}
                                    {part.label}
                                </span>
                                <small>{part.summary}</small>
                            </label>
                        ))}
                    </div>
                    <button
                        type="button"
                        className="outline"
                        disabled={busy || !selected.size}
                        onClick={() => void check()}
                    >
                        Check compatibility
                    </button>
                </>
            )}
            {ready && preview && (
                <>
                    <div role="status">
                        <h3>
                            <CircleCheck aria-hidden />
                            Ready to apply
                        </h3>
                        {parts(preview.result)
                            .filter((part) => selected.has(part.key))
                            .map((part) => (
                                <p key={part.key}>
                                    {part.label} · {part.summary}
                                </p>
                            ))}
                    </div>
                    <button
                        type="button"
                        className="primary"
                        onClick={() => {
                            remember(preview);
                            apply(preview.result);
                            show(undefined);
                            select(new Set());
                        }}
                    >
                        Apply {selected.size} selected sections
                    </button>
                </>
            )}
            {previous?.result === current && (
                <button
                    className="outline"
                    type="button"
                    onClick={() => {
                        apply(previous.base);
                        remember(undefined);
                        show(undefined);
                    }}
                >
                    <Undo2 aria-hidden /> Undo import
                </button>
            )}
            {busy && <p role="status">Validating world…</p>}
            {error && <p role="alert">{error}</p>}
        </section>
    );
}

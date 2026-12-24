import { useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Plus, type LucideIcon } from 'lucide-react';

type Section = {
    name: string;
    icon: LucideIcon;
    count?: number;
    content: ReactNode;
};

export function EditorSections({ sections }: { sections: Section[] }) {
    const [current, select] = useState(0);
    return (
        <div className="stack">
            <div className="editor-sections" role="group" aria-label="Editor sections">
                {sections.map(({ name, icon: Icon, count }, index) => (
                    <button type="button" key={name} aria-pressed={current === index} onClick={() => select(index)}>
                        <Icon aria-hidden /> {name} {count !== undefined && <small>{count}</small>}
                    </button>
                ))}
            </div>
            <div className="editor-sheet stack" key={current}>
                {sections[current].content}
            </div>
        </div>
    );
}

type Collection<T> = {
    entries: T[];
    name: string;
    describe: (entry: T, index: number) => string;
    add: () => void;
    limit: number;
    disabled?: boolean;
    children: (entry: T, index: number) => ReactNode;
};

export function EditorList<T>({ entries, name, describe, add, limit, disabled, children }: Collection<T>) {
    const [cursor, select] = useState(0);
    const index = Math.min(cursor, entries.length - 1);
    const active = entries[index];
    return (
        <div className="editor-list stack">
            <div className="editor-list-head">
                {active ? (
                    <>
                        <button
                            type="button"
                            aria-label={'Previous ' + name}
                            disabled={index <= 0}
                            onClick={() => select(index - 1)}
                        >
                            <ChevronLeft aria-hidden />
                        </button>
                        <select aria-label={'Choose ' + name} value={index} onChange={(e) => select(+e.target.value)}>
                            {entries.map((entry, i) => (
                                <option key={i} value={i}>
                                    {i + 1} / {entries.length} · {describe(entry, i)}
                                </option>
                            ))}
                        </select>
                        <button
                            type="button"
                            aria-label={'Next ' + name}
                            disabled={index === entries.length - 1}
                            onClick={() => select(index + 1)}
                        >
                            <ChevronRight aria-hidden />
                        </button>
                    </>
                ) : (
                    <span>None added yet</span>
                )}
                <button
                    type="button"
                    className="outline"
                    disabled={disabled || entries.length >= limit}
                    onClick={() => {
                        select(entries.length);
                        add();
                    }}
                >
                    <Plus aria-hidden /> Add {name}
                </button>
            </div>
            {active && children(active, index)}
        </div>
    );
}

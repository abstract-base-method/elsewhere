import { audiences, type Channel } from './audiences';
import { useRef, useState, type FormEvent } from 'react';
import { Send, SquareSlash, Flag, BookOpen, ArrowUp } from 'lucide-react';
import type { View } from './session';
import type { Tool } from './PlayTools';

export function Journal({
    view,
    speak,
    open,
}: {
    view: View;
    speak: (event: FormEvent<HTMLFormElement>, channel: Channel | undefined) => Promise<void>;
    open: (tool: Tool) => void;
}) {
    const log = useRef<HTMLDivElement>(null);
    const [reading, scroll] = useState(false);
    const { actor } = view;
    const [dest, address] = useState('Local-' + actor.region);
    const choices = audiences(view);
    const channel = choices.get(dest)?.channel;
    return (
        <section id="journal" className="journal">
            <div className="row">
                <h3>
                    <BookOpen />
                    Journal
                </h3>
                {reading ? (
                    <button onClick={() => log.current?.scrollTo(0, 0)}>
                        <ArrowUp />
                        Latest
                    </button>
                ) : (
                    <small>Newest first</small>
                )}
            </div>
            <div
                tabIndex={0}
                ref={log}
                aria-label="Recent events"
                className="log"
                onScroll={(e) => scroll(e.currentTarget.scrollTop > 40)}
            >
                {actor.journal.map((entry, i) => (
                    <p aria-live={i === 0 ? 'polite' : undefined} key={i}>
                        {i === 0 ? <span key={entry}>{entry}</span> : entry}
                    </p>
                ))}
                {!actor.journal.length && <p>Your discoveries and messages will appear here.</p>}
            </div>
            <form className="composer" onSubmit={(e) => void speak(e, channel)}>
                <div className="row">
                    <select
                        name="audience"
                        aria-label="Audience"
                        value={channel ? dest : ''}
                        onChange={(e) => address(e.target.value)}
                    >
                        {!channel && (
                            <option disabled value="">
                                Choose an audience
                            </option>
                        )}
                        {[...choices].map(([id, choice]) => (
                            <option key={id} value={id}>
                                {choice.label}
                            </option>
                        ))}
                    </select>
                    <button
                        type="button"
                        onClick={() => open('Help')}
                        aria-label="Journal commands"
                        title="Journal commands"
                    >
                        <SquareSlash />
                    </button>
                    <button
                        type="button"
                        onClick={() => open('Report')}
                        aria-label="Report a problem"
                        title="Report a problem"
                    >
                        <Flag />
                    </button>
                </div>
                <div className="row">
                    <input
                        name="say"
                        aria-label="Message or command"
                        autoComplete="off"
                        placeholder="Speak or /roll 2d6"
                        required
                        maxLength={500}
                    />
                    <button aria-label="Send">
                        <Send />
                    </button>
                </div>
            </form>
        </section>
    );
}

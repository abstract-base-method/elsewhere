import { useRef, useState, type FormEvent } from 'react';
import { Send, SquareSlash, Flag, BookOpen, ArrowUp } from 'lucide-react';
import type { View } from './session';
import type { Tool } from './PlayTools';

export function Journal({
    view,
    focus,
    dest,
    address,
    speak,
    open,
}: {
    view: View;
    focus: number;
    dest: string;
    address: (channel: string) => void;
    speak: (event: FormEvent<HTMLFormElement>) => Promise<void>;
    open: (tool: Tool) => void;
}) {
    const log = useRef<HTMLDivElement>(null);
    const [reading, scroll] = useState(false);
    const { actor } = view;
    const channels = [
        ...(view.life.allow_local ? ['Local', 'Whisper', 'Shout'] : []),
        ...(view.life.allow_party ? ['Party'] : []),
        ...(view.global ? ['Global'] : []),
    ];
    const visibleIds = new Set(view.others.map((o) => o.id));
    const contacts = [...view.others, ...view.life.addresses.filter((person) => !visibleIds.has(person.id))];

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
            <form key={focus} className="composer" onSubmit={(e) => void speak(e)}>
                <div className="row">
                    <select
                        name="audience"
                        aria-label="Audience"
                        value={dest}
                        onChange={(e) => address(e.target.value)}
                    >
                        {!view.life.allow_local && (
                            <option disabled value="Local">
                                Choose a channel
                            </option>
                        )}
                        {channels.map((c) => (
                            <option key={c}>{c}</option>
                        ))}
                        {view.life.radio && view.life.frequency > 0 && (
                            <option value="Radio">Radio {view.life.frequency}</option>
                        )}
                        {view.life.telepathy && actor.party && <option>Telepathy</option>}
                        {view.life.ooc && <option value="OutOfCharacter">Out of character</option>}
                        {view.life.letters &&
                            contacts.map((o) => (
                                <option key={'letter' + o.id} value={'!' + o.id}>
                                    Letter · {o.name}
                                </option>
                            ))}
                        {view.life.allow_direct &&
                            view.others.map((o) => (
                                <option value={'@' + o.id} key={o.id}>
                                    {o.name}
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

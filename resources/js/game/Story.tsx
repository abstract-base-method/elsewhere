import type { Command } from './commands';
import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../connection';

type Mode = 'Off' | 'Managed' | 'Personal';
interface Profile {
    mode: Mode;
    endpoint: string | null;
    model: string | null;
    tokens: number;
    allowed: string[];
    managed: boolean;
}
export function Connection() {
    const [profile, set] = useState<Profile>(),
        [mode, choose] = useState<Mode>('Off'),
        [status, note] = useState('');
    useEffect(() => {
        request<Profile>('/story')
            .then((p) => {
                set(p);
                choose(p.mode);
            })
            .catch((e) => note(String(e)));
    }, []);
    async function save(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = Object.fromEntries(new FormData(e.currentTarget));
        try {
            await request('/story', { ...form, mode });
            location.assign('/atlas?story');
        } catch (e) {
            note(String(e));
        }
    }
    return (
        <div className="stack">
            <div className="eyebrow">Account settings</div>
            <h1>Storyteller</h1>
            <p>
                Personal prompts use your connection. Shared narration uses the world owner’s connection. Changing modes
                removes stored credentials. All gameplay works with narration off.
            </p>
            {profile && (
                <form className="stack panel" onSubmit={save}>
                    <h2>{profile.tokens.toLocaleString()} tokens used</h2>
                    <label>
                        Connection
                        <select value={mode} onChange={(e) => choose(e.target.value as Mode)}>
                            <option value="Off">Disabled</option>
                            {profile.managed && <option value="Managed">App managed · metered</option>}
                            <option value="Personal">My OpenResponses provider</option>
                        </select>
                    </label>
                    {mode === 'Personal' && (
                        <>
                            <label>
                                Approved endpoint
                                <select name="endpoint" defaultValue={profile.endpoint ?? ''} required>
                                    <option disabled value="">
                                        Choose an approved server
                                    </option>
                                    {profile.allowed.map((url) => (
                                        <option key={url}>{url}</option>
                                    ))}
                                </select>
                            </label>
                            {!profile.allowed.length && <p>Ask your server admin to allow a provider URL.</p>}
                            <label>
                                Model
                                <input name="model" required defaultValue={profile.model ?? ''} />
                            </label>
                            <label>
                                API key
                                <input type="password" name="key" autoComplete="off" required />
                            </label>
                        </>
                    )}
                    <button className="primary">Save connection</button>
                </form>
            )}
            {status && <p role="alert">{status}</p>}
        </div>
    );
}
export type Duty = 'Home' | 'Work' | 'Resume';
type Purpose = 'Dialogue' | 'Enrich' | 'Event' | 'Discovery' | 'Interpret' | 'Builder' | 'World' | 'Personal';
const labels = {
    Dialogue: 'Speak in character',
    Enrich: 'Suggest a routine and greeting',
    Event: 'Narrate current events',
    Discovery: 'Describe selected tile',
    Interpret: 'Describe an action',
    Builder: 'Draft a journal opening',
    World: 'Narrate to everyone',
    Personal: 'Ask for a personal story',
};
export function Prompt({
    purpose,
    game,
    accept,
    draft,
    subject,
    suggest,
    resolveCommand,
}: {
    purpose: Purpose;
    game?: number;
    draft?: string;
    subject?: number;
    suggest?: (duty: Duty, line: string) => void;
    accept?: (text: string) => void;
    resolveCommand?: (text: string) => Command | null;
}) {
    const [text, set] = useState(''),
        [proposed, remember] = useState<Command | null>(null),
        [duty, setDuty] = useState<Duty>(),
        [pending, wait] = useState(false),
        [error, fail] = useState('');
    async function ask(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        wait(true);
        fail('');
        set('');
        try {
            const reply = await request<{ text: string; duty?: Duty }>('/story/prompt', {
                prompt: new FormData(e.currentTarget).get('prompt'),
                game,
                purpose,
                subject,
            });
            // Resolve against the scene at submission. A later character with
            // the same display name cannot inherit this suggestion.
            remember(resolveCommand?.(reply.text) ?? null);
            setDuty(reply.duty);
            set(reply.text);
        } catch (err) {
            fail(String(err));
        } finally {
            wait(false);
        }
    }
    return (
        <details className="panel">
            <summary>{labels[purpose]} · AI</summary>
            <form className="stack" onSubmit={ask}>
                <p>
                    {purpose === 'World' || purpose === 'Event'
                        ? 'Uses the owner’s connection and publishes the result to all players.'
                        : purpose === 'Enrich'
                          ? 'Uses the owner’s connection to draft a suggestion from the chosen resident, duty, routine and weather. Review it before applying.'
                          : purpose === 'Dialogue'
                            ? 'Your connection receives your message, resident name, faction, hunger and relationship. The response is private and changes no game state.'
                            : purpose === 'Discovery'
                              ? 'Your connection receives the selected terrain, region, weather and time of day.'
                              : 'Uses your personal connection.'}
                </p>
                <textarea
                    name="prompt"
                    defaultValue={draft}
                    placeholder={
                        purpose === 'Interpret' ? 'Move north, take cover or use supplies…' : 'Describe the moment…'
                    }
                    required
                    maxLength={800}
                />
                <button className="outline" disabled={pending}>
                    {pending ? 'Thinking…' : labels[purpose]}
                </button>
                {error && <p role="alert">{error}</p>}
                {text && (
                    <>
                        <p>
                            {duty && <strong>{duty} · </strong>}
                            {text}
                        </p>
                        {suggest && duty && (
                            <button
                                type="button"
                                className="primary"
                                onClick={() => {
                                    suggest(duty, text);
                                    set('');
                                }}
                            >
                                Copy into direction
                            </button>
                        )}
                        {resolveCommand &&
                        (!proposed || JSON.stringify(proposed) !== JSON.stringify(resolveCommand(text))) ? (
                            <p role="status">No valid action for your current position.</p>
                        ) : (
                            accept && (
                                <button
                                    type="button"
                                    className="primary"
                                    onClick={() => {
                                        accept(text);
                                        set('');
                                    }}
                                >
                                    Use suggestion
                                </button>
                            )
                        )}
                    </>
                )}
            </form>
        </details>
    );
}

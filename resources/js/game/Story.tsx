import type { Command } from './commands';
import { useEffect, useState, type FormEvent } from 'react';
import { request, type Viewer } from '../connection';
import { usePage } from '@inertiajs/react';
import { Check, CircleOff, Cloud, KeyRound, LockKeyhole, Sparkles } from 'lucide-react';

type Mode = 'Off' | 'Managed' | 'Personal';
interface Profile {
    mode: Mode;
    endpoint: string | null;
    model: string | null;
    tokens: number;
    allowed: string[];
    managed: boolean;
}
const modes = {
    Off: { title: 'Disabled', description: 'Explore without AI narration.', icon: CircleOff },
    Managed: { title: 'App managed', description: 'Metered through this server.', icon: Cloud },
    Personal: { title: 'My OpenResponses provider', description: 'Use your own model and API key.', icon: KeyRound },
} as const;
export function Connection() {
    const allowed = usePage<Viewer>().props.permissions.ai;
    const [profile, set] = useState<Profile>();
    const [mode, choose] = useState<Mode>('Off');
    const [busy, wait] = useState(false);
    const [error, fail] = useState('');
    const [saved, notify] = useState(false);
    useEffect(() => {
        const abort = new AbortController();
        request<Profile>('/story', undefined, abort.signal)
            .then((p) => {
                set(p);
                choose(p.mode);
            })
            .catch((e) => {
                if (!abort.signal.aborted) fail(String(e));
            });
        return () => abort.abort();
    }, []);
    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        if (!profile || busy) return;
        const form = event.currentTarget;
        const fields = new FormData(form);
        const endpoint = fields.get('endpoint');
        const model = fields.get('model');
        wait(true);
        fail('');
        notify(false);
        try {
            await request('/story', { ...Object.fromEntries(fields), mode });
            set({
                ...profile,
                mode,
                endpoint: typeof endpoint === 'string' ? endpoint : null,
                model: typeof model === 'string' ? model : null,
            });
            const key = form.elements.namedItem('key');
            if (key instanceof HTMLInputElement) key.value = '';
            notify(true);
        } catch (e) {
            fail(String(e));
        } finally {
            wait(false);
        }
    }
    const available =
        profile &&
        allowed &&
        (mode === 'Managed' ? profile.managed : mode === 'Personal' && profile.allowed.length > 0);
    return (
        <div className="steward">
            <div className="st-mast">
                <span className="st-seal">
                    <Sparkles />
                </span>
                <div className="st-grow">
                    <span className="st-kicker">Account settings</span>
                    <h1>Storyteller</h1>
                </div>
                {profile && <span className="st-badge">{profile.tokens.toLocaleString()} tokens used</span>}
            </div>
            {profile ? (
                <form
                    className="st-split"
                    onSubmit={save}
                    onChange={() => {
                        notify(false);
                        fail('');
                    }}
                >
                    <fieldset disabled={busy} className="st-card st-flow" aria-label="Connection">
                        <h2>Connection</h2>
                        {(Object.keys(modes) as Mode[]).map((value) => {
                            const { title, icon: Icon, description } = modes[value];
                            const disabled =
                                value !== 'Off' &&
                                (!allowed || (value === 'Managed' ? !profile.managed : !profile.allowed.length));
                            return (
                                <label key={value} className="st-mode">
                                    <Icon />
                                    <span className="st-grow">
                                        <strong>{title}</strong>
                                        <small>{disabled ? 'Unavailable on this server' : description}</small>
                                    </span>
                                    <input
                                        name="mode"
                                        type="radio"
                                        value={value}
                                        checked={mode === value}
                                        disabled={disabled}
                                        onChange={() => choose(value)}
                                    />
                                </label>
                            );
                        })}
                        {!allowed && <p>Your account does not have AI access.</p>}
                        {allowed && !profile.allowed.length && (
                            <p>Ask a server administrator to approve a provider URL for personal connections.</p>
                        )}
                    </fieldset>
                    <section className="st-card st-flow">
                        <div className="st-between">
                            <h2>{modes[mode].title}</h2>
                            <span className="st-badge">Saved · {modes[profile.mode].title}</span>
                        </div>
                        {mode === 'Personal' && available && (
                            <fieldset className="st-flow" disabled={busy} key={profile.endpoint + ' ' + profile.model}>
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
                                <label>
                                    Model
                                    <input name="model" required maxLength={100} defaultValue={profile.model ?? ''} />
                                </label>
                                <label>
                                    API key
                                    <input
                                        type="password"
                                        name="key"
                                        maxLength={4096}
                                        autoComplete="off"
                                        required
                                        placeholder={
                                            profile.mode === 'Personal' ? 'Enter a key to update settings' : ''
                                        }
                                    />
                                </label>
                                <p className="st-line">
                                    <LockKeyhole />
                                    Your key is encrypted on the server.
                                </p>
                            </fieldset>
                        )}
                        {mode === 'Off' && <p>Every game works with narration off.</p>}
                        <p className="st-inset">
                            Personal prompts use your connection. Shared narration uses the world owner’s connection.
                        </p>
                        {mode !== profile.mode && profile.mode === 'Personal' && (
                            <p className="st-warn">Saving this mode removes your stored credentials.</p>
                        )}
                        <div className="st-line">
                            <button
                                className="primary"
                                disabled={
                                    busy ||
                                    (mode !== 'Off' && !available) ||
                                    (mode !== 'Personal' && profile.mode === mode)
                                }
                            >
                                <Check />
                                {busy ? 'Saving…' : 'Save connection'}
                            </button>
                        </div>
                        {saved && (
                            <p className="st-good" role="status">
                                Connection saved.
                            </p>
                        )}
                        {error && <p role="alert">{error}</p>}
                    </section>
                </form>
            ) : error ? (
                <p role="alert">{error}</p>
            ) : (
                <p role="status">Checking connection…</p>
            )}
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

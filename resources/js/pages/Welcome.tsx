import { Head } from '@inertiajs/react';
import { ArrowRight, Castle, Orbit, Cpu, Skull, Sprout, Sparkle, KeyRound, Ticket, Compass } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { request } from '../connection';
import { Brand, Modal } from '../ui';
import '../../css/welcome.css';
const symbols = [Castle, Orbit, Cpu, Skull, Sprout];
const chapters = [
    ['Fantasy', 'The Sunken Reach', 'Beyond the old bridge, a silent city waits for the return of its last king.'],
    ['Sci-fi', 'Orbital Drift', 'A damaged station is sending a distress call from a planet that has no name.'],
    ['Cyberpunk', 'Neon Veil', 'Somewhere in the neon district, a witness holds a memory worth killing for.'],
    ['Horror', 'Hollow House', 'A light appears in the shuttered manor each night. This time it’s your room.'],
    [
        'Post-apocalypse',
        'The Last Crossing',
        'The gates shut at dusk. Someone on the other side still knows your name.',
    ],
];
type Mode = 'login' | 'redeem' | 'about';
function Entry({ mode, swap }: { mode: Exclude<Mode, 'about'>; swap: () => void }) {
    const [error, setError] = useState(''),
        [busy, setBusy] = useState(false);
    const join = mode === 'redeem';
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            await request('/' + mode, Object.fromEntries(new FormData(e.currentTarget)));
            window.location.assign('/atlas');
        } catch (err) {
            setError(String(err instanceof Error ? err.message : err));
            setBusy(false);
        }
    }
    return (
        <form onSubmit={submit} className="stack">
            {join && (
                <>
                    <label>
                        Invitation code
                        <input name="code" required autoComplete="one-time-code" />
                    </label>
                    <label>
                        Display name
                        <input name="name" maxLength={48} required />
                    </label>
                </>
            )}
            <label>
                Email address
                <input name="email" autoComplete="email" type="email" required />
            </label>
            <label>
                Password
                <input
                    name="password"
                    autoComplete={join ? 'new-password' : 'current-password'}
                    type="password"
                    minLength={join ? 12 : 1}
                    placeholder={join ? 'At least 12 characters' : ''}
                    required
                />
            </label>
            {error && <p role="alert">{error}</p>}
            <button className="primary" disabled={busy}>
                {join ? 'Accept invitation' : 'Sign in'}
                <ArrowRight />
            </button>
            <button type="button" className="textBtn" onClick={swap}>
                {join ? 'Already a member? Sign in' : 'Have an invitation code?'}
            </button>
        </form>
    );
}
export default function Welcome({ signedIn }: { signedIn: boolean }) {
    const [slide, setSlide] = useState(0),
        [mode, setMode] = useState<Mode>();
    const [genre, place, story] = chapters[slide];
    const enter = () => (signedIn ? window.location.assign('/atlas') : setMode('login'));
    return (
        <div className="landing">
            <Head title="Elsewhere · A living world of tabletop adventure" />
            <div key={genre} className={'panorama art art' + slide} />
            <div className="fireflies" aria-hidden="true" />
            <header>
                <Brand />
                <nav>
                    <button className="textBtn" onClick={() => setMode('about')}>
                        How to play
                    </button>
                    <button className="outline" onClick={enter}>
                        {signedIn ? <Compass /> : <KeyRound />}
                        {signedIn ? 'My atlas' : 'Sign in'}
                    </button>
                </nav>
            </header>
            <main className="hero">
                <div className="eyebrow">
                    <Sparkle /> Real-time tabletop RPG
                </div>
                <h1>
                    One world.
                    <br />
                    <em>Countless paths.</em>
                </h1>
                <p>Gather your party, venture into the unknown and shape a shared story with every roll of the dice.</p>
                <div className="heroActions">
                    <button className="primary" onClick={enter}>
                        {signedIn ? 'Open my atlas' : 'Enter Elsewhere'}
                        <ArrowRight />
                    </button>
                    {!signedIn && (
                        <button className="textBtn" onClick={() => setMode('redeem')}>
                            <Ticket />
                            Redeem invite
                        </button>
                    )}
                </div>
            </main>
            <footer className="showcase">
                <div className="story" key={genre} aria-live="polite">
                    <span className="eyebrow">{place}</span>
                    <p>{story}</p>
                </div>
                <div className="gallery" role="group" aria-label="Preview a setting">
                    {chapters.map(([theme, title], i) => {
                        const Symbol = symbols[i];
                        return (
                            <button key={theme} title={title} aria-pressed={i === slide} onClick={() => setSlide(i)}>
                                <i className={'art art' + i} />
                                <span>
                                    <Symbol />
                                    {theme}
                                </span>
                            </button>
                        );
                    })}
                </div>
            </footer>
            {mode && (
                <Modal
                    title={
                        mode === 'about' ? 'How to play' : mode === 'login' ? 'Welcome back' : 'Claim your invitation'
                    }
                    close={() => setMode(undefined)}
                >
                    {mode === 'about' ? (
                        <div className="stack">
                            <p>
                                Elsewhere is an invitation-only roleplaying game. Redeem your server invitation, then
                                choose a world from the atlas.
                            </p>
                            <p>
                                Travel the grid alone or with friends. Investigate what you see and share what you
                                learn. Battles take turns while the world around you keeps moving.
                            </p>
                            <button className="primary" onClick={enter}>
                                Enter Elsewhere
                                <ArrowRight />
                            </button>
                        </div>
                    ) : (
                        <Entry key={mode} mode={mode} swap={() => setMode(mode === 'login' ? 'redeem' : 'login')} />
                    )}
                </Modal>
            )}
        </div>
    );
}

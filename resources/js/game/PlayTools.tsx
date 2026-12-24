import { Link } from '@inertiajs/react';
import { useEffect, useRef } from 'react';
import { Dices, Users, Globe2, Map, ScrollText, Contact, Sparkles, CircleHelp, X, Flag } from 'lucide-react';
import { Advancement, Roster } from './Roster';
import { Society } from './Society';
import { DiceTray } from './Dice';
import { Travel } from './Travel';
import { ReportForm } from './Reports';
import { skills } from './Chapters';
import { Prompt } from './Story';
import { Posture, TargetActions } from './Tactics';
import { parseCommand } from './commands';
import { PortraitPicker } from './Portrait';
import type { Viewer } from '../connection';
import type { Action, Frame, View } from './session';

export const tools = {
    World: Globe2,
    Party: Users,
    Travel: Map,
    Dice: Dices,
    Sheet: ScrollText,
    Roster: Contact,
    AI: Sparkles,
    Help: CircleHelp,
    Report: Flag,
};
export type Tool = keyof typeof tools;
type Props = {
    game: number;
    user: Viewer;
    frame: Frame;
    view: View;
    tab: Tool;
    selection: number;
    act: (action: Action) => Promise<View | null | undefined>;
    issue: (input: string) => unknown;
    close: () => void;
    portrait: { id: number; shift: (n: number) => void };
};
export function PlayTools({ tab, selection, frame, user, game, view, act, issue, close, portrait }: Props) {
    const { actor } = view;
    const dismiss = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        const opener = document.activeElement;
        dismiss.current?.focus({ preventScroll: true });
        dismiss.current?.closest('section')?.scrollIntoView({ block: 'nearest' });
        return () => {
            if (opener instanceof HTMLElement && opener.isConnected) opener.focus({ preventScroll: true });
        };
    }, []);
    const Icon = tools[tab];
    return (
        <section aria-label={tab} className="playTools">
            <div className="row">
                <h2>
                    <Icon />
                    {tab}
                </h2>
                <button ref={dismiss} type="button" aria-label="Close tool" onClick={close} className="icon">
                    <X />
                </button>
            </div>
            <div className="stack toolBody">
                {tab === 'Help' && (
                    <>
                        <h3>Explore the map</h3>
                        <p>
                            Tap open ground to walk. Select a landmark or resident, then choose a highlighted action.
                            Stop a route with Stop or Escape.
                        </p>
                        <p>
                            Drag to pan. Use the crosshair to return to your character. Dark clouds hide unexplored
                            areas. Dim terrain shows your last visit.
                        </p>
                        <p>
                            Use WASD or the gamepad button for single steps. Tab to the map and use arrows to look
                            around, then Enter to select a square.
                        </p>
                        <details>
                            <summary>Journal commands</summary>
                            <p>/north · /south · /east · /west · /inspect 3,7 · /interact east · /travel 2</p>
                            <p>/party create · /party join NAME · /party leave · /follow · /unfollow · /revive NAME</p>
                            <p>/rest · /treat · /train insight · /strike · /defend · /flee · /roll 2d6</p>
                            <p>/talk NAME · /gift NAME · /challenge NAME · /ability NAME · /choose 2</p>
                            <p>/craft · /research · /formation left · /sneak · /search · /tune 3 · /language NAME</p>
                            <p>
                                Columns, rows and destinations start at one. Use exact names for nearby travelers and
                                residents.
                            </p>
                        </details>

                        <Link className="outline" href="/guide#exploration">
                            Open the field guide
                        </Link>
                    </>
                )}
                {tab === 'Report' && <ReportForm game={game} others={view.others} />}
                {tab === 'Roster' && (
                    <Roster
                        frame={frame}
                        act={act}
                        account={user.name}
                        actor={actor}
                        regions={view.routes}
                        others={view.others}
                    />
                )}
                {tab === 'Sheet' && (
                    <div className="stack">
                        {frame.customize && <PortraitPicker {...portrait} />}
                        <Advancement frame={frame} act={act} build={actor.build} />
                        <h3>Skills</h3>
                        <p>
                            Train at camp · {view.life.training.cost}{' '}
                            {view.life.training.cost === 1 ? 'supply' : 'supplies'} · {view.life.training.minutes}m
                        </p>
                        {skills.map((skill, i) => (
                            <div className="row" key={skill}>
                                {skill} +{actor.journey.skills[i]}
                                <button
                                    className="outline"
                                    disabled={!view.life.training.enabled}
                                    onClick={() => void act({ kind: 'Train', skill })}
                                >
                                    Train
                                </button>
                            </div>
                        ))}
                        <h3>Relics</h3>
                        <p>{actor.journey.inventory.join(', ') || 'No relics found.'}</p>
                        <h3>Standing</h3>
                        {Object.entries(actor.journey.standing).map(([name, n]) => (
                            <p key={name}>
                                {name} · {n}
                            </p>
                        ))}
                        <h3>Contacts</h3>
                        {Object.entries(actor.journey.contacts).map(([name, n]) => (
                            <p key={name}>
                                {name} · {n} visits
                            </p>
                        ))}
                    </div>
                )}
                {tab === 'AI' && (
                    <>
                        <Prompt purpose="Personal" game={game} />
                        {view.sight[selection] && (
                            <Prompt
                                key={actor.region + '-' + selection}
                                purpose="Discovery"
                                game={game}
                                subject={selection}
                                draft={'Describe this ' + view.cells[selection] + ' as I approach.'}
                            />
                        )}
                        <Prompt
                            key={[frame.focus, frame.epoch, actor.region, actor.at].join('-')}
                            purpose="Interpret"
                            game={game}
                            resolveCommand={(text) => parseCommand(text, view, frame.focus)}
                            accept={(text) => void issue(text)}
                        />
                    </>
                )}
                {tab === 'World' && (
                    <Society
                        life={view.life}
                        challenge={(resident) => void act({ kind: 'Challenge', resident })}
                        camp={view.cells[actor.at] === 'Camp'}
                        game={game}
                        send={(order) => void act({ kind: 'Living', order })}
                    />
                )}{' '}
                {tab === 'Dice' && <DiceTray cast={async (action) => (await act(action))?.actor.journal[0]} />}
                {tab === 'Travel' && (
                    <p>
                        {view.life.travel.enabled
                            ? 'Travel · ' + view.life.travel.minutes + 'm · ' + view.life.travel.cost + ' supplies'
                            : 'Travel is disabled'}
                    </p>
                )}
                {tab === 'Travel' && view.life.travel.enabled && (
                    <Travel
                        departures={view.departures}
                        regions={view.routes}
                        origin={actor.region}
                        theme={view.theme}
                        visited={view.visited}
                        travel={async (region) => {
                            if (await act({ kind: 'Travel', region })) close();
                        }}
                    />
                )}
                {tab === 'Party' && (
                    <>
                        <button
                            className="outline"
                            onClick={() => void act({ kind: 'Party', leader: actor.party ? null : frame.focus })}
                        >
                            <Users />
                            {actor.party ? 'Leave party' : 'Form party'}
                        </button>
                        {actor.party && actor.party !== frame.focus && (
                            <button
                                onClick={() => void act({ kind: 'Follow', leader: actor.follow ? null : actor.party })}
                            >
                                {actor.follow ? 'Stop following' : 'Follow leader'}
                            </button>
                        )}
                        <Posture
                            rules={view.tactics}
                            stance={actor.stance}
                            act={(order) => void act({ kind: 'Tactic', order })}
                        />
                        <p>In sight</p>
                        {view.others.map((o) => (
                            <div key={o.id} className="bar">
                                {o.name} · {o.hp} HP
                                {o.party === o.id && (
                                    <button onClick={() => void act({ kind: 'Party', leader: o.id })}>Join</button>
                                )}
                                <TargetActions
                                    target={o.id}
                                    rules={view.tactics}
                                    ally={actor.party !== null && actor.party === o.party}
                                    down={!o.hp}
                                    cover={o.cover}
                                    act={(order) => void act({ kind: 'Tactic', order })}
                                />
                                {view.pvp && (
                                    <button onClick={() => void act({ kind: 'Duel', target: o.id })}>Attack</button>
                                )}
                                {!o.hp && (
                                    <button onClick={() => void act({ kind: 'Assist', target: o.id })}>Revive</button>
                                )}
                            </div>
                        ))}
                    </>
                )}
            </div>
        </section>
    );
}

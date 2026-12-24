import { Head, Link, router, usePage } from '@inertiajs/react';
import { X, LogOut, BookOpen, Compass, KeyRound, ShieldCheck, Flag, Sparkles, ChevronDown } from 'lucide-react';
import { useRef, useEffect, useState, type ReactNode } from 'react';
import type { Viewer } from './connection';

export function Brand() {
    return (
        <Link href="/" className="brand">
            <img src="/mark.svg" alt="" />
            Elsewhere
        </Link>
    );
}

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        const dialog = ref.current;
        dialog?.showModal();
        return () => dialog?.close();
    }, []);
    return (
        <dialog
            ref={ref}
            onCancel={(event) => {
                event.preventDefault();
                close();
            }}
            aria-label={title}
        >
            <div className="row">
                <h2>{title}</h2>
                <button type="button" aria-label="Close" className="icon" onClick={close}>
                    <X />
                </button>
            </div>
            {children}
        </dialog>
    );
}

function Account({ user }: { user: Viewer }) {
    const [expanded, toggle] = useState(false);
    const root = useRef<HTMLDivElement>(null);
    const menu = useRef<HTMLButtonElement>(null);
    const { administer, invite, moderate } = user.permissions;
    useEffect(() => {
        if (!expanded) return;
        const outside = (e: Event) => {
            if (e.target instanceof Node && !root.current?.contains(e.target)) toggle(false);
        };
        const escape = (e: KeyboardEvent) => {
            if (e.key === 'Escape') {
                toggle(false);
                menu.current?.focus();
            }
        };
        document.addEventListener('pointerdown', outside);
        document.addEventListener('focusin', outside);
        document.addEventListener('keydown', escape);
        return () => {
            document.removeEventListener('pointerdown', outside);
            document.removeEventListener('focusin', outside);
            document.removeEventListener('keydown', escape);
        };
    }, [expanded]);
    return (
        <div className="account" ref={root}>
            <button
                className="accountTrigger"
                ref={menu}
                type="button"
                aria-label={'Account · ' + user.name}
                aria-expanded={expanded}
                onClick={() => toggle(!expanded)}
            >
                <b>{Array.from(user.name)[0]?.toUpperCase()}</b>
                <span>{user.name}</span>
                <ChevronDown />
            </button>
            {expanded && (
                <div className="accountList">
                    <small>
                        {user.name} · {user.role}
                    </small>
                    <Link href="/atlas?story">
                        <Sparkles />
                        AI connection
                    </Link>
                    {(administer || invite) && (
                        <Link href="/atlas?admin">
                            {administer ? <ShieldCheck /> : <KeyRound />}
                            {administer ? 'Admin' : 'Invitations'}
                        </Link>
                    )}
                    {moderate && (
                        <Link href="/atlas?reports">
                            <Flag />
                            Reports
                        </Link>
                    )}
                    <button onClick={() => router.post('/logout')}>
                        <LogOut />
                        Sign out
                    </button>
                </div>
            )}
        </div>
    );
}

export function Shell({ user, title, children }: { user: Viewer; title: string; children: ReactNode }) {
    const { url } = usePage();
    const guide = url.startsWith('/guide');
    return (
        <>
            <Head title={title + ' · Elsewhere'} />
            <header className="mast">
                <Brand />
                <nav aria-label="Main">
                    <Link href="/atlas" aria-current={url === '/atlas' ? 'page' : undefined}>
                        <Compass />
                        Atlas
                    </Link>
                    <Link href="/guide" aria-current={guide ? 'page' : undefined}>
                        <BookOpen />
                        Guide
                    </Link>
                </nav>
                <Account user={user} key={url} />
            </header>
            <main className="shell">{children}</main>
        </>
    );
}

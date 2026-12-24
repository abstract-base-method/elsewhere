import { Head, router } from '@inertiajs/react';
import { X, LogOut } from 'lucide-react';
import { useRef, useEffect, type ReactNode } from 'react';
import type { Viewer } from './connection';
export function Brand() {
    return (
        <a href="/" className="brand">
            <img src="/mark.svg" alt="" />
            Elsewhere
        </a>
    );
}
export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
    const ref = useRef<HTMLDialogElement>(null);
    useEffect(() => {
        ref.current?.showModal();
    }, []);
    return (
        <dialog ref={ref} onCancel={close} aria-label={title}>
            <div className="row">
                <h2>{title}</h2>
                <button aria-label="Close" className="icon" onClick={close}>
                    <X />
                </button>
            </div>
            {children}
        </dialog>
    );
}
export function Shell({ user, title, children }: { user: Viewer; title: string; children: ReactNode }) {
    return (
        <>
            <Head title={title + ' · Elsewhere'} />
            <header>
                <Brand />
                <nav>
                    <a href="/atlas">Atlas</a>
                    <a href="/guide">Guide</a>
                    {(user.permissions.administer || user.permissions.invite) && <a href="/atlas?admin">Admin</a>}
                    {user.permissions.moderate && <a href="/atlas?reports">Reports</a>}
                    <a href="/atlas?story">AI</a>
                    <span>{user.name}</span>
                    <button
                        className="icon"
                        title="Sign out"
                        aria-label="Sign out"
                        onClick={() => router.post('/logout')}
                    >
                        <LogOut />
                    </button>
                </nav>
            </header>
            <main className="shell">{children}</main>
        </>
    );
}

import { Head, Link } from '@inertiajs/react';
import { Compass, House } from 'lucide-react';
import '../../css/guide.css';

interface Props {
    error: { status: number; message: string };
}

const titles: Record<number, string> = {
    401: 'Sign in to continue',
    403: 'This path is closed',
    404: 'Beyond the map',
    419: 'Your session has expired',
    429: 'Pause for a moment',
    503: 'The atlas is offline',
};

export default function Error({ error }: Props) {
    const title = titles[error.status] ?? 'The route is interrupted';
    return (
        <main className="codex-lost">
            <Head title={error.status + ' · Elsewhere'} />
            <img src="/mark.svg" alt="Elsewhere" />
            <div className="eyebrow">Error {error.status}</div>
            <h1>{title}</h1>
            <p>{error.message}</p>
            <div>
                <Link className="primary" href="/">
                    <House />
                    Home
                </Link>
                <Link className="outline" href="/atlas">
                    <Compass />
                    Open atlas
                </Link>
            </div>
        </main>
    );
}

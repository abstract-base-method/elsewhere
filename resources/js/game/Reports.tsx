import { useEffect, useState, type FormEvent } from 'react';
import { request } from '../connection';

type Witness = { id: number; name: string };
interface Report {
    id: number;
    game: number;
    reporter: number;
    target: number | null;
    title: string;
    detail: string;
    stamp: string;
}
type Decision = 'Close' | 'Mute';

export function ReportForm({ game, others }: { game: number; others: Witness[] }) {
    const [status, note] = useState('');
    async function submit(e: FormEvent<HTMLFormElement>) {
        e.preventDefault();
        const form = e.currentTarget;
        const values = new FormData(form);
        const target = Number(values.get('target'));
        try {
            await request('/games/' + game + '/reports', { target: target || null, detail: values.get('detail') });
            form.reset();
            note('Sent to server moderators.');
        } catch (error) {
            note(String(error));
        }
    }
    return (
        <details>
            <summary>Report a problem</summary>
            <form className="stack" onSubmit={submit}>
                <label>
                    Subject
                    <select name="target">
                        <option value="">This world</option>
                        {others.map((person) => (
                            <option key={person.id} value={person.id}>
                                {person.name}
                            </option>
                        ))}
                    </select>
                </label>
                <label>
                    Describe what happened. Only include information you want to share with server moderators.
                    <textarea name="detail" maxLength={600} required />
                </label>
                <button className="outline">Submit report</button>
                <p role="status">{status}</p>
            </form>
        </details>
    );
}

export function Reports() {
    const [items, setItems] = useState<Report[]>();
    const [status, note] = useState('');
    useEffect(() => {
        request<Report[]>('/reports')
            .then(setItems)
            .catch((e) => note(String(e)));
    }, []);
    async function review(e: FormEvent<HTMLFormElement>, id: number) {
        e.preventDefault();
        const fields = new FormData(e.currentTarget);
        const decision: Decision = fields.get('decision') === 'Mute' ? 'Mute' : 'Close';
        try {
            await request('/reports/' + id, { decision, reason: fields.get('reason') });
            setItems((list) => list?.filter((item) => item.id !== id));
            note('Review recorded.');
        } catch (error) {
            note(String(error));
        }
    }
    return (
        <div className="stack">
            <span className="eyebrow">Moderation</span>
            <h1>Player reports</h1>
            <p role="status">{status}</p>
            {!items?.length && <p>{items ? 'No reports awaiting your review.' : 'Checking access…'}</p>}
            {items?.map((item) => (
                <form className="panel stack" key={item.id} onSubmit={(e) => void review(e, item.id)}>
                    <h2>
                        {item.title} · #{item.id}
                    </h2>
                    <p>
                        {item.stamp} · Reporter #{item.reporter} ·{' '}
                        {item.target ? 'Account #' + item.target : 'World #' + item.game}
                    </p>
                    <blockquote>{item.detail}</blockquote>
                    <div className="fields">
                        <label>
                            Decision
                            <select name="decision">
                                <option value="Close">Close without action</option>
                                {item.target && <option value="Mute">Mute chat in this world for 24 hours</option>}
                            </select>
                        </label>
                        <label>
                            Reason for the audit log
                            <input name="reason" maxLength={200} required />
                        </label>
                    </div>
                    <button className="outline">Record decision</button>
                </form>
            ))}
        </div>
    );
}

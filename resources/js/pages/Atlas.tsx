import type { Viewer } from '../connection';
import { Shell } from '../ui';
export default function Atlas(user: Viewer) {
    return (
        <Shell title="Atlas" user={user}>
            <p className="eyebrow">{user.role}</p>
            <h1>Welcome, {user.name}</h1>
            <p>Your invitation has been accepted.</p>
        </Shell>
    );
}

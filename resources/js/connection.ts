export const csrf = () => document.querySelector<HTMLMetaElement>('meta[name="csrf-token"]')?.content ?? '';

export class RequestError extends Error {
    constructor(
        readonly status: number,
        message: string,
    ) {
        super(message);
    }
}

export async function request<T>(path: string, body?: unknown, signal?: AbortSignal): Promise<T> {
    const response = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        signal,
        cache: 'no-store',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-TOKEN': csrf() },
        body: JSON.stringify(body),
    });
    if (response.status === 401) {
        window.location.assign('/');
        throw new Error('Please sign in again.');
    }
    if (!response.ok) {
        const data: { errors?: Record<string, string[]>; message?: string } = await response.json().catch(() => ({}));
        throw new RequestError(
            response.status,
            response.status >= 500
                ? 'The server could not complete this action.'
                : Object.values(data.errors ?? {}).flat()[0] || data.message || 'Access denied.',
        );
    }
    return response.json() as Promise<T>;
}
export type Permission = 'administer' | 'create' | 'moderate' | 'invite' | 'publish' | 'share_art' | 'ai';
export type Viewer = {
    permissions: Record<Permission, boolean>;
    name: string;
    viewer: number;
    role: 'admin' | 'moderator' | 'creator' | 'player';
};

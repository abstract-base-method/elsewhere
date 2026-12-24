import '../css/app.css';
import { createInertiaApp, router } from '@inertiajs/react';

void createInertiaApp({
    serverHead: true,
    progress: {
        color: '#e7bd78',
    },
});

if (import.meta.env.DEV && typeof document !== 'undefined') {
    document.addEventListener('laravel:restarted', (event) => {
        event.preventDefault();
        router.reload();
    });
}

if (import.meta.env.PROD && typeof window !== 'undefined' && 'serviceWorker' in navigator) {
    void navigator.serviceWorker.register('/worker.js').catch(() => {
        // Installation is optional. Browsers with storage disabled can still play.
    });
}

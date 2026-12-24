import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it } from 'vite-plus/test';

it('the installation cache bypasses all private requests and remote assets', () => {
    const origin = 'https://game.example';
    const handlers = new Map<string, (event: unknown) => void>();
    runInNewContext(readFileSync('public/worker.js', 'utf8'), {
        URL,
        self: { location: { origin }, addEventListener: handlers.set.bind(handlers) },
        caches: { open: () => ({ match: () => true }) },
    });
    function intercepted(path: string, destination: string, method = 'GET') {
        let handled = false;
        handlers.get('fetch')!({
            request: { url: new URL(path, origin).href, method, destination },
            respondWith: () => (handled = true),
        });
        return handled;
    }
    for (const asset of ['threshold', 'horizon', 'props', 'terrain', 'mist', 'voyagers'])
        expect(intercepted('/' + asset + '.webp', 'image')).toBe(true);
    expect(intercepted('/build/assets/body-font.woff2', 'font')).toBe(true);
    for (const path of [
        '/guide',
        '/admin',
        '/atlas',
        '/games/1/art',
        '/story',
        '/threshold.webp?user=1',
        'https://cdn.example/mark.svg',
    ]) {
        expect(intercepted(path, 'image')).toBe(false);
    }
    expect(intercepted('/mark.svg', 'image', 'POST')).toBe(false);
    expect(intercepted('/worlds.webp', 'document')).toBe(false);
});

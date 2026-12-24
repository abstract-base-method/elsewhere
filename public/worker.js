// Only public illustration and font requests are eligible. Game data always goes to Laravel.
const version = 'elsewhere-art-v2';
const illustrations = new Set([
    '/threshold.webp',
    '/worlds.webp',
    '/miniatures.webp',
    '/horizon.webp',
    '/props.webp',
    '/terrain.webp',
    '/mist.webp',
    '/voyagers.webp',
    '/mark.svg',
]);

self.addEventListener('activate', (event) => {
    event.waitUntil(
        caches
            .keys()
            .then((keys) =>
                Promise.all(
                    keys.filter((k) => k.startsWith('elsewhere-art-') && k !== version).map((k) => caches.delete(k)),
                ),
            ),
    );
});

self.addEventListener('fetch', (event) => {
    const request = event.request;
    if (request.method !== 'GET') return;
    const url = new URL(request.url);
    if (url.origin !== self.location.origin || url.search) return;
    const image = request.destination === 'image' && illustrations.has(url.pathname);
    const font = request.destination === 'font' && /^\/build\/assets\/[\w.-]+\.woff2?$/.test(url.pathname);
    if (image || font) event.respondWith(asset(request));
});

async function asset(request) {
    const cache = await caches.open(version);
    const hit = await cache.match(request);
    if (hit) return hit;
    const response = await fetch(request, { credentials: 'omit', redirect: 'error' });
    if (
        response.ok &&
        /^(image|font)\//.test(response.headers.get('content-type') ?? '') &&
        !/private|no-store/i.test(response.headers.get('cache-control') ?? '')
    ) {
        await cache.put(request, response.clone()).catch(() => {});
    }
    return response;
}

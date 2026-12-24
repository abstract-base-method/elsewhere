import type { Tile } from './world';
type Icon = { slot: Tile | 'Hero' | 'Friend'; name: string; tags: string };
// Order matches the original four-column sprite atlas used by Grid.
export const miniatures = [
    { slot: 'Wall', name: 'Rampart', tags: 'terrain stone barrier' },
    { slot: 'Grove', name: 'Old forest', tags: 'terrain tree wild' },
    { slot: 'Camp', name: 'Hearth', tags: 'shelter fire rest' },
    { slot: 'Gate', name: 'Vault door', tags: 'terrain lock doorway' },
    { slot: 'Guard', name: 'Sentry', tags: 'character enemy encounter' },
    { slot: 'Cache', name: 'Supply chest', tags: 'treasure supplies item' },
    { slot: 'Guide', name: 'Wayfinder', tags: 'character contact story' },
    { slot: 'Beacon', name: 'Sunspire', tags: 'landmark light objective' },
    { slot: 'Ruin', name: 'Lost temple', tags: 'landmark stone exploration' },
    { slot: 'Exit', name: 'Signpost', tags: 'landmark travel route' },
    { slot: 'Hero', name: 'Traveler', tags: 'character player adventurer' },
    { slot: 'Friend', name: 'Companion', tags: 'character ally party' },
] as const satisfies readonly Icon[];
export const figures: string[] = miniatures.map((icon) => icon.slot);
export function position(index: number) {
    return ((index % 4) * 100) / 3 + '% ' + Math.floor(index / 4) * 50 + '%';
}
export function matches(icon: Icon, filter: string) {
    const text = [icon.name, icon.slot, icon.tags].join(' ').toLowerCase();
    return filter
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((term) => text.includes(term));
}
export async function rasterize(index: number) {
    if (!Number.isInteger(index) || !miniatures[index]) throw Error('Choose a miniature.');
    const image = new Image();
    image.src = '/miniatures.webp';
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const context = canvas.getContext('2d');
    if (!context) throw Error('Your browser could not open the sprite sheet.');
    const width = image.naturalWidth / 4,
        height = image.naturalHeight / 3;
    context.drawImage(image, (index % 4) * width, Math.floor(index / 4) * height, width, height, 0, 0, 128, 128);
    return canvas.toDataURL('image/png').split(',')[1];
}

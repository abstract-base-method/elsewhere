import { describe, expect, it } from 'vite-plus/test';
import { readChapter, matches } from './guide';

describe('handbook', () => {
    const chapter = readChapter({ slug: 'tactics', text: '# Tactics\n\n## Moves\n\n- `Strike`\n- Flee\n\n<script>' });
    it('recognizes headings, lists and plain text only', () => {
        expect(chapter.title).toBe('Tactics');
        expect(chapter.blocks).toEqual([
            { kind: 'heading', text: 'Moves' },
            { kind: 'list', items: ['`Strike`', 'Flee'] },
            { kind: 'paragraph', text: '<script>' },
        ]);
    });
    it('finds words across a chapter regardless of case and markup', () => {
        expect(matches(chapter.corpus, ' FLEE   strike ')).toBe(true);
        expect(matches(chapter.corpus, 'flee rest')).toBe(false);
    });
});

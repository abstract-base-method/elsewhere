export interface Chapter {
    slug: string;
    text: string;
}

export type Block = { kind: 'heading' | 'paragraph'; text: string } | { kind: 'list'; items: string[] };

// The handbook has a deliberately small vocabulary. All copy is rendered as React text.
export function readChapter({ slug, text }: Chapter) {
    const [heading, ...body] = text.trim().split(/\r?\n\r?\n/);
    const blocks = body.map((value): Block => {
        if (value.startsWith('## ')) return { kind: 'heading', text: value.slice(3) };
        if (value.startsWith('- ')) return { kind: 'list', items: value.split(/\r?\n/).map((line) => line.slice(2)) };
        return { kind: 'paragraph', text: value };
    });
    return { slug, title: heading.replace(/^# /, ''), blocks, corpus: text.replaceAll('`', '').toLowerCase() };
}

export function matches(corpus: string, query: string) {
    return query
        .trim()
        .toLowerCase()
        .split(/\s+/)
        .every((term) => corpus.includes(term));
}

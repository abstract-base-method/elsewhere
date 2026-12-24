import { Link } from '@inertiajs/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
    ArrowLeft,
    ArrowRight,
    ArrowUp,
    BookOpen,
    ChevronDown,
    Compass,
    Crown,
    Feather,
    Layers,
    List,
    Map,
    Search,
    Shield,
    Sparkles,
    Swords,
    Users,
    type LucideIcon,
} from 'lucide-react';
import type { Viewer } from '../connection';
import { matches, readChapter, type Block, type Chapter } from '../guide';
import { Shell } from '../ui';
import '../../css/guide.css';

const plates: Record<string, { icon: LucideIcon; art: number }> = {
    arrival: { icon: Compass, art: 0 },
    exploration: { icon: Map, art: 1 },
    party: { icon: Users, art: 2 },
    encounters: { icon: Swords, art: 3 },
    narration: { icon: Feather, art: 4 },
    building: { icon: Layers, art: 0 },
    direction: { icon: Sparkles, art: 1 },
    moderation: { icon: Shield, art: 2 },
    administration: { icon: Crown, art: 3 },
};

type Section = { id: string; title: string; body: Block[] };

function organize(chapter: Chapter) {
    const { slug, title, blocks, corpus } = readChapter(chapter);
    const intro: Block[] = [];
    const sections: Section[] = [];
    for (const block of blocks) {
        if (block.kind === 'heading') {
            const id = slug + '/' + block.text.toLowerCase().replaceAll(/[^a-z0-9]+/g, '-');
            sections.push({ id, title: block.text, body: [] });
        } else {
            (sections.at(-1)?.body ?? intro).push(block);
        }
    }
    return {
        slug,
        title,
        corpus,
        intro,
        ...(plates[slug] ?? { icon: BookOpen, art: 0 }),
        sections: sections.map((section) => {
            const text = section.body.map((b) => (b.kind === 'list' ? b.items.join(' ') : b.text));
            return { ...section, corpus: [section.title, ...text].join(' ').replaceAll('`', '').toLowerCase() };
        }),
    };
}
type Page = ReturnType<typeof organize>;

function Copy({ text }: { text: string }) {
    return text
        .split('`')
        .map((part, index) =>
            index % 2 ? (
                <kbd key={index}>{part}</kbd>
            ) : (
                part.split('**').map((piece, i) => (i % 2 ? <strong key={i}>{piece}</strong> : piece))
            ),
        );
}

function Prose({ blocks }: { blocks: Block[] }) {
    return blocks.map((block, i) =>
        block.kind === 'list' ? (
            <ul key={i}>
                {block.items.map((text) => (
                    <li key={text}>
                        <Copy text={text} />
                    </li>
                ))}
            </ul>
        ) : (
            <p key={i}>
                <Copy text={block.text} />
            </p>
        ),
    );
}

function ChapterIndex({ book, current }: { book: Page[]; current: Page }) {
    const [open, setOpen] = useState(false);
    const [query, search] = useState('');
    const input = useRef<HTMLInputElement>(null);
    const nav = useRef<HTMLElement>(null);
    const term = query.trim();
    const results = book.filter((page) => matches(page.corpus, term));
    function close() {
        setOpen(false);
        search('');
    }
    useEffect(() => {
        const focusSearch = (e: KeyboardEvent) => {
            if (
                e.key !== '/' ||
                e.ctrlKey ||
                e.metaKey ||
                e.altKey ||
                e.target instanceof HTMLInputElement ||
                e.target instanceof HTMLTextAreaElement
            )
                return;
            e.preventDefault();
            input.current?.focus();
            input.current?.select();
        };
        window.addEventListener('keydown', focusSearch);
        return () => window.removeEventListener('keydown', focusSearch);
    }, []);
    return (
        <aside className="codex-index">
            <div className="codex-tools">
                <h2>
                    <BookOpen /> Field guide
                </h2>
                <button
                    className="codex-toggle"
                    aria-controls="chapters"
                    aria-expanded={open}
                    onClick={() => (open ? close() : setOpen(true))}
                >
                    <BookOpen />
                    Chapters <ChevronDown />
                </button>
                <label>
                    <Search />
                    <input
                        ref={input}
                        type="search"
                        placeholder="Search the guide"
                        aria-label="Search the guide"
                        value={query}
                        onChange={(e) => {
                            search(e.target.value);
                            setOpen(true);
                        }}
                        onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                                close();
                                input.current?.blur();
                            }
                            if (e.key === 'Enter' && term) {
                                nav.current
                                    ?.querySelector<HTMLAnchorElement>('.codex-result, .codex-index-entry:only-child')
                                    ?.click();
                            }
                        }}
                    />
                    {!query && <kbd aria-hidden>/</kbd>}
                </label>
            </div>
            <nav ref={nav} id="chapters" aria-label="Guide chapters" className={open ? 'codex-expanded' : ''}>
                {results.map((page) => {
                    const Icon = page.icon;
                    return (
                        <div key={page.slug}>
                            <a
                                href={'#' + page.slug}
                                className="codex-index-entry"
                                onClick={close}
                                aria-current={page === current ? 'page' : undefined}
                            >
                                <Icon />
                                {page.title}
                            </a>
                            {term &&
                                page.sections
                                    .filter((s) => matches(s.corpus, term))
                                    .map((section) => (
                                        <a
                                            key={section.id}
                                            className="codex-result"
                                            href={'#' + section.id}
                                            onClick={close}
                                        >
                                            {section.title}
                                            <ArrowRight />
                                        </a>
                                    ))}
                        </div>
                    );
                })}
                {!results.length && (
                    <div role="status">
                        <p>No chapters match that search.</p>
                        <button onClick={close}>Clear search</button>
                    </div>
                )}
            </nav>
        </aside>
    );
}

function Contents({ page }: { page: Page }) {
    const [open, setOpen] = useState(false);
    const [active, setActive] = useState('');
    useEffect(() => {
        const titles = page.sections.map((section) => document.getElementById(section.id));
        const update = () => {
            const visible = titles.findLast((title) => title && title.getBoundingClientRect().top <= 135);
            setActive(visible?.id ?? '');
        };
        update();
        window.addEventListener('scroll', update, { passive: true });
        return () => window.removeEventListener('scroll', update);
    }, [page]);
    return (
        <aside className="codex-contents">
            <p className="eyebrow">In this chapter</p>
            <button
                className="codex-toggle"
                aria-expanded={open}
                aria-controls="sections"
                onClick={() => setOpen(!open)}
            >
                <List /> In this chapter <ChevronDown />
            </button>
            <nav id="sections" aria-label="In this chapter" className={open ? 'codex-expanded' : ''}>
                {page.sections.map((section) => (
                    <a
                        key={section.id}
                        href={'#' + section.id}
                        onClick={() => setOpen(false)}
                        aria-current={active === section.id ? 'location' : undefined}
                    >
                        {section.title}
                    </a>
                ))}
                <a className="codex-up" href={'#' + page.slug} onClick={() => setOpen(false)}>
                    <ArrowUp />
                    Back to top
                </a>
            </nav>
        </aside>
    );
}

export default function Guide({ chapters, ...user }: Viewer & { chapters: Chapter[] }) {
    const book = useMemo(() => chapters.map(organize), [chapters]);
    const [anchor, setAnchor] = useState('');
    useEffect(() => {
        const navigate = () => setAnchor(location.hash.slice(1));
        navigate();
        window.addEventListener('hashchange', navigate);
        return () => window.removeEventListener('hashchange', navigate);
    }, []);
    const index = Math.max(
        0,
        book.findIndex((page) => page.slug === anchor.split('/')[0]),
    );
    const current = book[index];
    const previous = book[index - 1];
    const next = book[index + 1];
    useEffect(() => {
        if (!anchor) return;
        const target = current.sections.find((section) => section.id === anchor)?.id ?? current.slug;
        const element = document.getElementById(target);
        element?.focus({ preventScroll: true });
        element?.scrollIntoView({ block: 'start' });
    }, [anchor, current]);

    return (
        <Shell title="Field guide" user={user}>
            <div className="codex">
                <ChapterIndex current={current} book={book} />
                <article
                    className="codex-page"
                    key={current.slug}
                    id={current.slug}
                    tabIndex={-1}
                    aria-labelledby="heading"
                >
                    <div className="codex-plate">
                        <div className={'art art' + current.art} aria-hidden />
                        <span className="eyebrow">
                            Chapter {String(index + 1).padStart(2, '0')} <i /> {String(book.length).padStart(2, '0')}
                        </span>
                        <h1 id="heading">{current.title}</h1>
                    </div>
                    <Contents page={current} />
                    <div className="codex-body">
                        <Prose blocks={current.intro} />
                        {current.sections.map((section) => (
                            <section key={section.id}>
                                <h2 id={section.id} tabIndex={-1}>
                                    {section.title}
                                </h2>
                                <Prose blocks={section.body} />
                            </section>
                        ))}
                        <nav className="codex-turn" aria-label="Turn the page">
                            {previous ? (
                                <a href={'#' + previous.slug}>
                                    <ArrowLeft />
                                    <div>
                                        <small>Previous</small>
                                        {previous.title}
                                    </div>
                                </a>
                            ) : (
                                <Link href="/atlas">
                                    <Compass /> Atlas
                                </Link>
                            )}
                            {next ? (
                                <a href={'#' + next.slug}>
                                    <div>
                                        <small>Next</small>
                                        {next.title}
                                    </div>
                                    <ArrowRight />
                                </a>
                            ) : (
                                <Link href="/atlas">
                                    Return to atlas <Compass />
                                </Link>
                            )}
                        </nav>
                    </div>
                </article>
            </div>
        </Shell>
    );
}

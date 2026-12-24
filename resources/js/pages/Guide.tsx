import { useState, useEffect, useMemo } from 'react';
import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { type Viewer } from '../connection';
import { matches, readChapter, type Chapter } from '../guide';
import { Shell } from '../ui';
import '../../css/guide.css';

function Copy({ text }: { text: string }) {
    return text.split('`').map((part, index) => (index % 2 ? <kbd key={index}>{part}</kbd> : part));
}

export default function Guide({ chapters, ...user }: Viewer & { chapters: Chapter[] }) {
    const book = useMemo(() => chapters.map(readChapter), [chapters]);
    const [slug, select] = useState('');
    const [query, search] = useState('');
    useEffect(() => {
        const navigate = () => {
            select(location.hash.slice(1));
            search('');
        };
        navigate();
        window.addEventListener('hashchange', navigate);
        return () => window.removeEventListener('hashchange', navigate);
    }, []);
    const index = Math.max(
        0,
        book.findIndex((page) => page.slug === slug),
    );
    const current = book[index];
    const next = book[index + 1];
    const results = book.filter((page) => matches(page.corpus, query));
    const returnToText = () => {
        search('');
        requestAnimationFrame(() => document.getElementById('reading')?.focus());
    };
    return (
        <Shell title="Field guide" user={user}>
            <div className="handbook">
                <aside>
                    <h2>
                        <BookOpen /> Field guide
                    </h2>
                    <label className="bookSearch">
                        <Search />
                        <input
                            type="search"
                            placeholder="Search the guide"
                            aria-label="Search the guide"
                            value={query}
                            onChange={(e) => search(e.target.value)}
                        />
                    </label>
                    <nav aria-label="Guide chapters">
                        {results.map((page) => (
                            <a
                                key={page.slug}
                                href={'#' + page.slug}
                                onClick={returnToText}
                                aria-current={current === page ? 'page' : undefined}
                            >
                                {page.title}
                            </a>
                        ))}
                        {!results.length && <p role="status">No matching chapters. Try a shorter search.</p>}
                    </nav>
                </aside>
                <article id="reading" tabIndex={-1} aria-labelledby="heading">
                    <div className={'plate art art' + (index % 5)}>
                        <div className="eyebrow">
                            Field guide <i /> {String(index + 1).padStart(2, '0')} /{' '}
                            {String(book.length).padStart(2, '0')}
                        </div>
                        <h1 id="heading">{current.title}</h1>
                    </div>
                    <div className="readingText">
                        {current.blocks.map((block, i) => {
                            switch (block.kind) {
                                case 'heading':
                                    return <h2 key={i}>{block.text}</h2>;
                                case 'paragraph':
                                    return (
                                        <p key={i}>
                                            <Copy text={block.text} />
                                        </p>
                                    );
                                case 'list':
                                    return (
                                        <ul key={i}>
                                            {block.items.map((item) => (
                                                <li key={item}>
                                                    <Copy text={item} />
                                                </li>
                                            ))}
                                        </ul>
                                    );
                            }
                        })}
                        <a className="nextChapter" href={next ? '#' + next.slug : '/atlas'} onClick={returnToText}>
                            {next?.title ?? 'Return to atlas'} <ArrowRight />
                        </a>
                    </div>
                </article>
            </div>
        </Shell>
    );
}

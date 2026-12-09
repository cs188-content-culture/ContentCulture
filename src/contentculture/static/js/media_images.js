/* Content Culture — book covers and game artwork on saved media cards.
   Uses the existing Flask search endpoints. */
(() => {
    const cache = new Map();
    const processed = new WeakSet();
    const jobs = [];
    let active = 0;
    const MAX_ACTIVE = 3;

    function normalized(value) {
        return String(value || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
    }

    function getImage(medium, title) {
        const key = `${medium}:${normalized(title)}`;

        if (!cache.has(key)) {
            cache.set(key, (async () => {
                const endpoints = {
                    'Book': '/api/search/books',
                    'Game': '/api/search/games',
                    'Movie': '/api/search/movies',
                    'TV Show': '/api/search/tv'
                };

                const endpoint = endpoints[medium];

                const response = await fetch(`${endpoint}?query=${encodeURIComponent(title)}`);
                if (!response.ok) return null;
                const results = await response.json();
                if (!Array.isArray(results)) return null;
                const match = results.find(item => normalized(item.title || item.name) === normalized(title));
                if (!match) return null; // Avoid showing art for a different title.
                if (medium === 'Book') {
                    const coverId = Number(match.cover_i);
                    if (!Number.isSafeInteger(coverId) || coverId <= 0) return null;
                    return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`;
                }
                if (medium === 'Movie' || medium === 'TV Show') {
                    const posterPath = match.poster_path;

                    if (typeof posterPath !== 'string' || !posterPath.startsWith('/')) {
                        return null;
                    }

                    return `https://image.tmdb.org/t/p/w342${posterPath}`;
                }

                const url = match.background_image;
                if (typeof url !== 'string') return null;

                try {
                    const parsed = new URL(url);
                    return parsed.protocol === 'https:' ? url : null;
                } catch (_) {
                    return null;
                }
            })().catch(() => null));
        }
        return cache.get(key);
    }

    function runQueue() {
        while (active < MAX_ACTIVE && jobs.length) {
            const job = jobs.shift();
            active++;
            Promise.resolve().then(job).finally(() => {
                active--;
                runQueue();
            });
        }
    }

    function enhance(card) {
        if (processed.has(card)) return;
        const medium = card.querySelector('.media-category')?.textContent.trim();
        if (!['Book', 'Game', 'Movie', 'TV Show'].includes(medium)) return;
        const title = card.querySelector('h5')?.textContent.trim();
        if (!title) return;
        processed.add(card);
        jobs.push(async () => {
            const url = await getImage(medium, title);
            if (!url || !card.isConnected || card.querySelector('.saved-media-image')) return;
            const img = document.createElement('img');
            img.className = 'saved-media-image';
            img.alt = `${title} artwork`;
            img.loading = 'lazy';
            img.referrerPolicy = 'no-referrer';
            // Assign the image URL returned by the matching media API
            img.src = url;
            img.addEventListener('error', () => img.remove(), { once: true });
            // Put image above title, below category label.
            const heading = card.querySelector('h5');
            heading.before(img);
        });
        runQueue();
    }

    function scan(root = document) {
        // Both personal and public list details use .media-card.
        root.querySelectorAll('.media-card').forEach(enhance);
        if (root.matches?.('.media-card')) enhance(root);
    }

    function start() {
        // Only run on pages that display saved media; never on My Lists cards.
        const container = document.getElementById('mediaContainer') ||
            (location.pathname.startsWith('/public/lists/') ? document.querySelector('main') : null);
        if (!container) return;
        scan(container);
        // Also handle media cards newly added without refreshing the page.
        const observer = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (node.nodeType === 1) scan(node);
                }
            }
        });
        observer.observe(container, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', start, { once: true });
    } else {
        start();
    }
})();

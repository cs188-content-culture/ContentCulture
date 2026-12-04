/* Content Culture — Discover Media carousel. 
 Shows movies, TV shows, books, and games.
 Each arrow will switch to the next category. */

(() => {
    const categories = [
        { name: 'Movies', medium: 'movie' },
        { name: 'TV Shows', medium: 'tv' },
        { name: 'Books', medium: 'Book' },
        { name: 'Games', medium: 'Game' }
    ];

    const viewport = document.getElementById('trendingMedia');
    const heading = document.getElementById('discoverCategoryTitle');
    const source = document.getElementById('discoverMediaSource');
    const previous = document.querySelector('[data-carousel-prev="trendingMedia"]');
    const next = document.querySelector('[data-carousel-next="trendingMedia"]');
    const indicators = document.querySelector('[data-carousel-dots="trendingMedia"]');

    if (!viewport || !heading) return;

    let currentIndex = 0;
    let requestVersion = 0;

    // Remembers the results so switching categories is faster.
    const mediaCache = new Map();

    function normalized(value) {
        return String(value || '').trim().toLowerCase().replace(/\s+/g, ' ');
    }

    // Get movies, TV shows, books, or games.
    async function getMedia(category) {
        if (mediaCache.has(category.medium)) {
            return mediaCache.get(category.medium);
        }

        let items;

        if (category.medium === 'movie' || category.medium === 'tv') {
            // The existing TMDB endpoint returns trending movies and TV shows.
            const response = await fetch('/api/trending');
            if (!response.ok) throw new Error('Unable to load trending media.');

            const results = await response.json();
            if (!Array.isArray(results)) throw new Error('Invalid trending data.');

            items = results.filter(item => item.media_type === category.medium);
        } else {
            // Our new endpoint retrieves books and games from public lists.
            const response = await fetch(
                `/api/discover?medium=${encodeURIComponent(category.medium)}`
            );

            if (!response.ok) throw new Error('Unable to load public media.');

            items = await response.json();
            if (!Array.isArray(items)) throw new Error('Invalid public media data.');
        }

        // Avoid repeated titles and show up to four items per category.
        const seen = new Set();

        const uniqueItems = items.filter(item => {
            const title = item.title || item.name || '';
            const key = normalized(title);

            if (!key || seen.has(key)) return false;

            seen.add(key);
            return true;
        }).slice(0, 4);

        mediaCache.set(category.medium, uniqueItems);
        return uniqueItems;
    }

    // Look up artwork for saved books and games.
    async function getSavedMediaImage(medium, title) {
        const endpoint = medium === 'Book'
            ? '/api/search/books'
            : '/api/search/games';

        try {
            const response = await fetch(
                `${endpoint}?query=${encodeURIComponent(title)}`
            );

            if (!response.ok) return null;

            const results = await response.json();
            if (!Array.isArray(results)) return null;

            const match = results.find(item =>
                normalized(item.title || item.name) === normalized(title)
            );

            if (!match) return null;

            if (medium === 'Book') {
                const coverId = Number(match.cover_i);

                if (!Number.isSafeInteger(coverId) || coverId <= 0) {
                    return null;
                }

                return `https://covers.openlibrary.org/b/id/${coverId}-M.jpg?default=false`;
            }

            const imageUrl = match.background_image;

            if (typeof imageUrl !== 'string') return null;

            const parsed = new URL(imageUrl);
            return parsed.protocol === 'https:' ? imageUrl : null;

        } catch (error) {
            console.error('Could not load artwork:', error);
            return null;
        }
    }

    // Create one media card.
    function createMediaCard(item, category) {
        const card = document.createElement('article');
        card.className = 'media-card discover-card';

        const titleText = item.title || item.name || 'Untitled';

        const image = document.createElement('img');
        image.className = 'discover-image';
        image.alt = `${titleText} artwork`;
        image.loading = 'lazy';
        image.referrerPolicy = 'no-referrer';

        image.addEventListener('error', () => image.remove(), { once: true });

        if (category.medium === 'movie' || category.medium === 'tv') {
            const poster = item.poster_path;

            if (typeof poster === 'string' &&
                /^\/[a-zA-Z0-9_/.-]+$/.test(poster)) {
                image.src = `https://image.tmdb.org/t/p/w342${poster}`;
                card.appendChild(image);
            }
        } else {
            // Retrieve the book cover or game artwork by title.
            getSavedMediaImage(category.medium, titleText).then(url => {
                if (url && card.isConnected) {
                    image.src = url;
                    card.prepend(image);
                }
            });
        }

        const title = document.createElement('h5');
        title.textContent = titleText;

        const medium = document.createElement('p');
        medium.textContent =
            category.medium === 'movie' ? 'Movie' :
                category.medium === 'tv' ? 'TV Show' :
                    category.medium;

        card.append(title, medium);
        return card;
    }

    // Show the selected category.
    async function showCategory() {
        const category = categories[currentIndex];
        const thisRequest = ++requestVersion;

        heading.textContent = category.name;
        viewport.textContent = `Loading ${category.name.toLowerCase()}...`;


        // Show the correct data-source information.
        if (source) {
            const isTMDB = category.medium === 'movie' ||
                category.medium === 'tv';

            if (isTMDB) {
                source.innerHTML =
                    'Movie and TV data provided by ' +
                    '<a href="https://www.themoviedb.org/" ' +
                    'target="_blank" rel="noopener noreferrer">TMDB</a>.';
            } else {
                source.textContent =
                    'Books and games recently added to public Content Culture lists. ' +
                    'Artwork provided by Open Library and RAWG.';
            }
        }


        updateIndicators();

        try {
            const items = await getMedia(category);

            // Ignore an outdated response if the user switched categories.
            if (thisRequest !== requestVersion) return;

            if (!items.length) {
                viewport.textContent =
                    `No ${category.name.toLowerCase()} available yet.`;
                return;
            }

            const grid = document.createElement('div');
            grid.className = 'discover-grid';

            for (const item of items) {
                grid.appendChild(createMediaCard(item, category));
            }

            viewport.replaceChildren(grid);

        } catch (error) {
            if (thisRequest !== requestVersion) return;

            console.error(error);
            viewport.textContent =
                `${category.name} are unavailable right now.`;
        }
    }

    // Update the four category indicators.
    function updateIndicators() {
        if (!indicators) return;

        Array.from(indicators.children).forEach((dot, index) => {
            const active = index === currentIndex;
            dot.classList.toggle('active', active);

            if (active) {
                dot.setAttribute('aria-current', 'true');
            } else {
                dot.removeAttribute('aria-current');
            }
        });
    }

    function changeCategory(direction) {
        currentIndex =
            (currentIndex + direction + categories.length) % categories.length;

        showCategory();
    }

    // Connect the navigation arrows.
    previous?.addEventListener('click', () => changeCategory(-1));
    next?.addEventListener('click', () => changeCategory(1));

    // Allow arrow-key navigation.
    viewport.addEventListener('keydown', event => {
        if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') {
            event.preventDefault();
            changeCategory(event.key === 'ArrowRight' ? 1 : -1);
        }
    });

    // Create one indicator for each category.
    if (indicators) {
        indicators.replaceChildren();

        categories.forEach((category, index) => {
            const dot = document.createElement('button');
            dot.type = 'button';
            dot.className = 'carousel-dot';
            dot.setAttribute('aria-label', `Show ${category.name}`);

            dot.addEventListener('click', () => {
                currentIndex = index;
                showCategory();
            });

            indicators.appendChild(dot);
        });
    }

    // Start with Movies.
    showCategory();
})();

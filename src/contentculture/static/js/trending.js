/* looping carousels for trending media and public lists. */

function setupCarousel(id) {
    const viewport = document.getElementById(id);
    if (!viewport) return () => { };

    const previous = document.querySelector(`[data-carousel-prev="${id}"]`);
    const next = document.querySelector(`[data-carousel-next="${id}"]`);
    const indicators = document.querySelector(`[data-carousel-dots="${id}"]`);
    let track = null;
    let currentIndex = 0;
    let total = 0;
    let isMoving = false;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

    function stepSize() {
        const card = track?.querySelector('.carousel-card');
        if (!card) return 0;
        const gap = parseFloat(getComputedStyle(track).gap) || 0;
        return card.getBoundingClientRect().width + gap;
    }

    function updateIndicators() {
        if (!indicators) return;
        for (const [index, dot] of Array.from(indicators.children).entries()) {
            dot.classList.toggle('active', index === currentIndex);
            if (index === currentIndex) dot.setAttribute('aria-current', 'true');
            else dot.removeAttribute('aria-current');
        }
    }

    // The arrows never reach a dead end. Move the first/last card to the
    // opposite end after each animation to make the track loop continuously.
    function move(direction) {
        if (!track || total < 2 || isMoving) return;
        isMoving = true;
        const step = stepSize();
        currentIndex = (currentIndex + direction + total) % total;

        if (reducedMotion.matches) {
            if (direction > 0) track.appendChild(track.firstElementChild);
            else track.prepend(track.lastElementChild);
            track.style.transition = 'none';
            track.style.transform = 'translateX(0)';
            isMoving = false;
            updateIndicators();
            return;
        }

        if (direction > 0) {
            track.style.transition = 'transform 320ms ease';
            track.style.transform = `translateX(-${step}px)`;
            track.addEventListener('transitionend', function done(event) {
                if (event.target !== track || event.propertyName !== 'transform') return;
                track.removeEventListener('transitionend', done);
                track.style.transition = 'none';
                track.appendChild(track.firstElementChild);
                track.style.transform = 'translateX(0)';
                isMoving = false;
            });
        } else {
            track.style.transition = 'none';
            track.prepend(track.lastElementChild);
            track.style.transform = `translateX(-${step}px)`;
            // Force the browser to apply the starting position before animating.
            void track.offsetWidth;
            track.style.transition = 'transform 320ms ease';
            track.style.transform = 'translateX(0)';
            track.addEventListener('transitionend', function done(event) {
                if (event.target !== track || event.propertyName !== 'transform') return;
                track.removeEventListener('transitionend', done);
                isMoving = false;
            });
        }
        updateIndicators();
    }

    previous?.addEventListener('click', () => move(-1));
    next?.addEventListener('click', () => move(1));

    viewport.addEventListener('keydown', (event) => {
        if (event.target !== viewport) return;
        if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            move(event.key === 'ArrowRight' ? 1 : -1);
        }
    });

    let touchStartX = 0;
    let touchStartY = 0;
    viewport.addEventListener('touchstart', (event) => {
        if (event.touches.length !== 1) return;
        touchStartX = event.touches[0].clientX;
        touchStartY = event.touches[0].clientY;
    }, { passive: true });
    viewport.addEventListener('touchend', (event) => {
        if (!event.changedTouches.length) return;
        const dx = event.changedTouches[0].clientX - touchStartX;
        const dy = event.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.3) {
            move(dx < 0 ? 1 : -1);
        }
    }, { passive: true });

    function showItem(index) {
        if (!track || isMoving || !total || index === currentIndex) return;
        const steps = (index - currentIndex + total) % total;
        for (let i = 0; i < steps; i++) {
            track.appendChild(track.firstElementChild);
        }
        track.style.transition = 'none';
        track.style.transform = 'translateX(0)';
        currentIndex = index;
        updateIndicators();
    }

    // Called after API data is added to the container.
    return function initialize() {
        const cards = Array.from(viewport.querySelectorAll(':scope > .carousel-card'));
        total = cards.length;
        currentIndex = 0;
        isMoving = false;
        track = null;
        indicators?.replaceChildren();
        if (previous) previous.disabled = total < 2;
        if (next) next.disabled = total < 2;
        if (!total) return; // Keep the loading/empty/error message visible.

        track = document.createElement('div');
        track.className = 'carousel-track';
        track.append(...cards);
        viewport.replaceChildren(track);

        if (indicators && total > 1) {
            for (let i = 0; i < total; i++) {
                const dot = document.createElement('button');
                dot.type = 'button';
                dot.className = 'carousel-dot';
                dot.setAttribute('aria-label', `Go to item ${i + 1} of ${total}`);
                dot.addEventListener('click', () => showItem(i));
                indicators.appendChild(dot);
            }
            updateIndicators();
        }
    };
}

const initializeMediaCarousel = setupCarousel('trendingMedia');
const initializeListsCarousel = setupCarousel('trendingLists');

async function loadTrendingMedia() {
    const viewport = document.getElementById('trendingMedia');
    if (!viewport) return;
    try {
        const response = await fetch('/api/trending');
        if (!response.ok) throw new Error(`Trending media: ${response.status}`);
        const items = await response.json();
        if (!Array.isArray(items)) throw new Error('Unexpected trending-media response');
        viewport.replaceChildren();
        if (!items.length) {
            viewport.textContent = 'No trending media available.';
            initializeMediaCarousel();
            return;
        }
        for (const item of items) {
            const column = document.createElement('div');
            column.className = 'carousel-card';
            const card = document.createElement('div');
            card.className = 'media-card';
            if (item.poster_path && /^\/[a-zA-Z0-9_/.-]+$/.test(item.poster_path)) {
                const poster = document.createElement('img');
                poster.src = 'https://image.tmdb.org/t/p/w342' + item.poster_path;
                poster.alt = item.title || item.name || 'Trending media poster';
                poster.className = 'carousel-poster';
                poster.loading = 'lazy';
                card.appendChild(poster);
            }
            const title = document.createElement('h5');
            title.textContent = item.title || item.name || 'Untitled';
            const medium = document.createElement('p');
            medium.textContent = item.media_type === 'movie' ? 'Movie' : 'TV Show';
            card.append(title, medium);
            column.appendChild(card);
            viewport.appendChild(column);
        }
        initializeMediaCarousel();
    } catch (error) {
        console.error(error);
        viewport.textContent = 'Trending media is unavailable right now.';
        initializeMediaCarousel();
    }
}

async function loadTrendingLists() {
    const viewport = document.getElementById('trendingLists');
    if (!viewport) return;
    try {
        const response = await fetch('/api/trending/lists');
        if (!response.ok) throw new Error(`Trending public lists: ${response.status}`);
        const items = await response.json();
        if (!Array.isArray(items)) throw new Error('Unexpected public-list response');
        viewport.replaceChildren();
        if (!items.length) {
            viewport.textContent = 'No public lists yet. Be the first to share one!';
            initializeListsCarousel();
            return;
        }

        for (const [index, item] of items.entries()) {
            if (!Number.isSafeInteger(Number(item.id)) || Number(item.id) < 1) {
                continue;
            }

            const column = document.createElement('div');
            column.className = 'carousel-card';

            const card = document.createElement('article');
            card.className = `list-card list-theme-${index % 4}`;


            const listName = item.name || 'Untitled list';

            // Colorful header
            const header = document.createElement('div');
            header.className = 'list-card-header';


            // Collection details
            const content = document.createElement('div');
            content.className = 'list-card-content';

            const badge = document.createElement('span');
            badge.className = 'list-card-badge';
            badge.textContent = 'PUBLIC COLLECTION';

            const title = document.createElement('h5');
            title.textContent = listName;

            const description = document.createElement('p');
            description.className = 'list-description';
            description.textContent =
                item.description || 'A community-made collection.';

            const count = document.createElement('p');
            count.className = 'list-count';

            const n = Number(item.media_count) || 0;
            count.textContent = `${n} ${n === 1 ? 'item' : 'items'}`;

            // Link to the public, read-only list
            const link = document.createElement('a');
            link.className = 'list-card-link';
            link.textContent = 'View Collection →';
            link.href = `/public/lists/${Number(item.id)}`;
            link.setAttribute('aria-label', `View ${listName}`);

            content.append(badge, title, description, count, link);
            card.append(header, content);
            column.appendChild(card);
            viewport.appendChild(column);
        }

        initializeListsCarousel();
    } catch (error) {
        console.error(error);
        viewport.textContent = 'Public lists are unavailable right now.';
        initializeListsCarousel();
    }
}

loadTrendingMedia();
loadTrendingLists();
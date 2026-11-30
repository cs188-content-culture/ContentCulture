
const trendingContainer = document.getElementById("trendingMedia");

async function loadTrendingMedia() {
    try {
        const response = await fetch("/api/trending");

        if (!response.ok) {
            throw new Error("Could not load trending media.");
        }

        const results = await response.json();

        trendingContainer.replaceChildren();

        if (results.length === 0) {
            trendingContainer.textContent =
                "No trending media available.";
            return;
        }

        results.forEach(function (item) {
            const column = document.createElement("div");
            column.className = "col-6 col-md-4 col-lg-2";

            const card = document.createElement("div");
            card.className = "media-card h-100";

            if (item.poster_path) {
                const poster = document.createElement("img");
                poster.src =
                    "https://image.tmdb.org/t/p/w342" +
                    item.poster_path;
                poster.alt = item.title || item.name;
                poster.className = "img-fluid rounded mb-2";
                poster.loading = "lazy";
                card.appendChild(poster);
            }

            const title = document.createElement("h5");
            title.textContent = item.title || item.name;

            const medium = document.createElement("p");
            medium.textContent =
                item.media_type === "movie"
                    ? "Movie"
                    : "TV Show";

            card.appendChild(title);
            card.appendChild(medium);
            column.appendChild(card);
            trendingContainer.appendChild(column);
        });

    } catch (error) {
        console.error(error);
        trendingContainer.textContent =
            "Trending media is unavailable right now.";
    }
}

loadTrendingMedia();

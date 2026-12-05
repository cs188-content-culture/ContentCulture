// Find the movie search elements
const searchMovieButton = document.getElementById("searchMovieButton");
const movieSearchResults = document.getElementById("movieSearchResults");
const movieSearchSection = document.getElementById("movieSearchSection");
const mediaMedium = document.getElementById("mediaMedium");
const mediaGenre = document.getElementById("mediaGenre");
const mediaTitle = document.getElementById("mediaTitle");

// Clear the selected result when the title changes
mediaTitle.addEventListener("input", function () {
    selectedMovie = null;
    movieSearchResults.replaceChildren();
});

// Remember which TMDB movie was selected
let selectedMovie = null;

// Update the search button when the category changes
mediaMedium.addEventListener("change", function () {
    selectedMovie = null;
    movieSearchResults.replaceChildren();
    mediaTitle.value = "";

    // Update the button label
    searchMovieButton.textContent = "Search " + {
        "Movie": "Movies",
        "TV Show": "TV Shows",
        "Book": "Books",
        "Game": "Games"
    }[mediaMedium.value];

    // All four categories now support searching
    movieSearchSection.classList.remove("d-none");
});

// Search TMDB for movies or TV shows
searchMovieButton.addEventListener("click", async function () {
    const query = mediaTitle.value.trim();
    const medium = mediaMedium.value;

    if (!query) {
        movieSearchResults.textContent = "Please enter a title.";
        return;
    }

    // Choose the API based on media category
    const endpoints = {
        "Movie": "/api/search/movies",
        "TV Show": "/api/search/tv",
        "Book": "/api/search/books",
        "Game": "/api/search/games"
    };

    const url = endpoints[medium];

    movieSearchResults.textContent = "Searching...";
    selectedMovie = null;

    try {
        const response = await fetch(
            url + "?query=" + encodeURIComponent(query)
        );

        if (!response.ok) {
            throw new Error("Search failed");
        }

        const results = await response.json();
        movieSearchResults.replaceChildren();

        if (results.length === 0) {
            movieSearchResults.textContent = "No results found.";
            return;
        }

        // Display the first five matching results
        results.slice(0, 5).forEach(function (item) {
            const button = document.createElement("button");
            button.type = "button";
            button.className =
                "btn btn-outline-secondary d-block w-100 mb-2 text-start";

            // Get the title and year based on the API
            let title;
            let year;

            if (medium === "Book") {
                title = item.title;
                year = item.first_publish_year || "Unknown year";
            } else if (medium === "Game") {
                title = item.name;
                year = item.released ? item.released.slice(0, 4) : "Unknown year";
            } else if (medium === "TV Show") {
                title = item.name;
                year = item.first_air_date
                    ? item.first_air_date.slice(0, 4)
                    : "Unknown year";
            } else {
                title = item.title;
                year = item.release_date
                    ? item.release_date.slice(0, 4)
                    : "Unknown year";
            }


            // Display an image beside the search result
            const resultImage = document.createElement("img");
            let imageUrl = null;

            if (medium === "Book" && item.cover_i) {
                imageUrl =
                    `https://covers.openlibrary.org/b/id/${item.cover_i}-M.jpg`;
            } else if (medium === "Game" && item.background_image) {
                imageUrl = item.background_image;
            }

            if (imageUrl) {
                resultImage.src = imageUrl;
                resultImage.alt = "";
                resultImage.className = "search-result-image";
                resultImage.loading = "lazy";
                button.appendChild(resultImage);
            }

            // Display the title and year
            const resultTitle = document.createElement("span");
            resultTitle.textContent = title + " (" + year + ")";
            button.appendChild(resultTitle);


            button.addEventListener("click", function () {
                selectedMovie = item;
                mediaTitle.value = title;
                movieSearchResults.textContent =
                    "Selected: " + title + " (" + year + ")";
            });

            movieSearchResults.appendChild(button);
        });

    } catch (error) {
        movieSearchResults.textContent =
            "Could not search for media. Please try again.";
        console.error(error);
    }
});


// Find the Add Media form
const addMediaForm = document.getElementById("addMediaForm");

// Run this function when the form is submitted
addMediaForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    // Get the information entered by the user
    const title = document.getElementById("mediaTitle").value;
    const medium = document.getElementById("mediaMedium").value;
    const genre = document.getElementById("mediaGenre").value;
    const rating = document.getElementById("mediaRating").value;
    const commentary = document.getElementById("mediaCommentary").value;

    // Require TMDB selection for movies and TV shows
    if (!selectedMovie) {
        movieSearchResults.textContent =
            "Please search for and select a title first.";
        return;
    }

    // Find where the media cards are displayed
    const mediaContainer = document.getElementById("mediaContainer");

    // Get the ID of the current list
    const listId = mediaContainer.dataset.listId;

    // Open Library uses "key"; the other APIs use "id"
    const externalId = selectedMovie
        ? String(
            medium === "Book"
                ? selectedMovie.key
                : selectedMovie.id
        )
        : null;

    // Send the media information to Flask
    let savedMediaId;
    try {
        const response = await fetch(`/api/lists/${listId}/media`, {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                title: title,
                medium: medium,
                genre: genre,
                external_id: externalId,
                rating: Number(rating),
                commentary: commentary
            })
        });

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not add media.");
            return;
        }

        savedMediaId = result.id;

    } catch (error) {
        console.error(error);
        alert("Could not connect to the server.");
        return;
    }

    // Create a new column for the media card
    const column = document.createElement("div");
    column.className = "col-md-4";
    column.dataset.mediaId = savedMediaId;
    column.dataset.medium = medium;
    column.dataset.genre = genre;
    column.dataset.rating = rating;
    column.dataset.commentary = commentary;


    // Create the card
    const card = document.createElement("div");
    card.className = "media-card h-100";

    // Add the media information
    const titleElement = document.createElement("h5");
    titleElement.textContent = title;

    const mediumElement = document.createElement("span");
    mediumElement.className = "media-category";
    mediumElement.textContent = medium;

    const genreElement = document.createElement("p");
    genreElement.textContent = "Genre: " + genre;

    const ratingElement = document.createElement("p");
    ratingElement.textContent = "Rating: " + rating + "/5";

    const commentaryElement = document.createElement("p");
    commentaryElement.textContent = "Commentary: " + commentary;

    // Put everything inside the card
    card.appendChild(titleElement);
    card.appendChild(mediumElement);
    card.appendChild(genreElement)
    card.appendChild(ratingElement);
    card.appendChild(commentaryElement);

    const deleteButton = document.createElement("button");
    deleteButton.type = "button";
    deleteButton.className =
        "btn btn-outline-danger btn-sm delete-media-btn mt-3";
    deleteButton.textContent = "Delete Media";


    // Buttons for editing and deleting saved media
    const actions = document.createElement("div");
    actions.className = "d-flex gap-2 mt-3";

    const editButton = document.createElement("button");
    editButton.type = "button";
    editButton.className = "btn btn-outline-light btn-sm edit-media-btn";
    editButton.textContent = "Edit Media";

    // Delete button already exists above this section
    deleteButton.classList.remove("mt-3");

    actions.append(editButton, deleteButton);
    card.appendChild(actions);


    // Add the card to the page
    column.appendChild(card);

    // Remove the empty-list message if one exists
    document.getElementById("emptyMediaMessage")?.remove();

    mediaContainer.appendChild(column);

    // Apply the selected filter to the new card
    const selectedCategory = document.getElementById("mediaFilter").value;

    if (selectedCategory !== "All" && medium !== selectedCategory) {
        column.classList.add("d-none");
    }

    // Update the number of items
    const count = mediaContainer.querySelectorAll("[data-media-id]").length;
    document.getElementById("mediaCount").textContent = count + " items";

    // Clear the form
    addMediaForm.reset();
    selectedMovie = null;
    movieSearchResults.replaceChildren();
    movieSearchSection.classList.remove("d-none");


    // Show a success message
    const success = document.getElementById("mediaSuccess");
    success.textContent = "Media added successfully!";
    success.classList.remove("d-none");

    searchMovieButton.textContent = "Search Movies";

    // Close the popup
    const modalElement = document.getElementById("addMediaModal");
    const modal = bootstrap.Modal.getInstance(modalElement);

    if (modal) {
        modal.hide();
    } else {
        console.log("Bootstrap modal instance not found");
    }
});

// Find the media category filter
const mediaFilter = document.getElementById("mediaFilter");

// Filter the media cards when the user selects a category
mediaFilter.addEventListener("change", function () {

    // Get the selected category
    const selectedCategory = mediaFilter.value;

    // Find all media cards
    const mediaCards = document.querySelectorAll(
        "#mediaContainer > [data-media-id]"
    );

    // Check the category of each card
    mediaCards.forEach(function (card) {

        const medium = card.dataset.medium;

        if (selectedCategory === "All" || medium === selectedCategory) {
            card.classList.remove("d-none");
        } else {
            card.classList.add("d-none");
        }
    });
});

// Handle Delete Media button clicks
const mediaContainer = document.getElementById("mediaContainer");

mediaContainer.addEventListener("click", async function (event) {
    const deleteButton = event.target.closest(".delete-media-btn");

    if (!deleteButton) {
        return;
    }

    // Find the selected media and list
    const mediaCard = deleteButton.closest("[data-media-id]");
    const mediaId = mediaCard.dataset.mediaId;
    const listId = mediaContainer.dataset.listId;
    const title = mediaCard.querySelector("h5").textContent;

    // Confirm before deleting
    const confirmed = confirm(
        `Are you sure you want to remove "${title}" from this list?`
    );

    if (!confirmed) {
        return;
    }

    deleteButton.disabled = true;
    deleteButton.textContent = "Deleting...";

    try {
        const response = await fetch(
            `/api/lists/${listId}/media/${mediaId}`,
            { method: "DELETE" }
        );

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not delete media.");
            return;
        }

        // Remove the card after Flask confirms deletion
        mediaCard.remove();

        // Update the item count
        const count = mediaContainer.querySelectorAll("[data-media-id]").length;
        document.getElementById("mediaCount").textContent =
            count + " items";

        if (count === 0 && !document.getElementById("emptyMediaMessage")) {
            const emptyMessage = document.createElement("p");
            emptyMessage.id = "emptyMediaMessage";
            emptyMessage.className = "text-light";
            emptyMessage.textContent =
                "This list is empty. Add some media to get started!";

            mediaContainer.appendChild(emptyMessage);
        }

        // Display success message
        const success = document.getElementById("mediaSuccess");
        success.textContent = "Media deleted successfully!";
        success.classList.remove("d-none");

    } catch (error) {
        console.error(error);
        alert("Could not connect to the server.");

    } finally {
        if (mediaCard.isConnected) {
            deleteButton.disabled = false;
            deleteButton.textContent = "Delete Media";
        }
    }
});


// Handle Edit Media button clicks

// Find the Edit Media popup and form
const editMediaModal = document.getElementById("editMediaModal");
const editMediaForm = document.getElementById("editMediaForm");

// Remember which media card is being edited
let editingMediaCard = null;

// Open the popup when an Edit Media button is clicked
mediaContainer.addEventListener("click", function (event) {
    const editButton = event.target.closest(".edit-media-btn");

    if (!editButton) return;

    // Find the media card connected to this button
    editingMediaCard = editButton.closest("[data-media-id]");

    if (!editingMediaCard) return;

    // Read the currently saved information
    const title = editingMediaCard.querySelector("h5").textContent;

    const genre = editingMediaCard.dataset.genre;
    const rating = editingMediaCard.dataset.rating;
    const commentary = editingMediaCard.dataset.commentary || "";

    // Fill in the popup
    document.getElementById("editMediaTitle").value = title;
    document.getElementById("editMediaGenre").value = genre;
    document.getElementById("editMediaRating").value = rating;
    document.getElementById("editMediaCommentary").value = commentary;

    // Display the popup
    bootstrap.Modal.getOrCreateInstance(editMediaModal).show();
});

// Save the edited information
editMediaForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    if (!editingMediaCard) return;

    const listId = mediaContainer.dataset.listId;
    const mediaId = editingMediaCard.dataset.mediaId;

    const genre = document.getElementById("editMediaGenre").value;
    const rating = Number(document.getElementById("editMediaRating").value);
    const commentary = document.getElementById("editMediaCommentary").value;

    const saveButton = editMediaForm.querySelector('button[type="submit"]');

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        // Send the changes to Flask
        const response = await fetch(
            `/api/lists/${listId}/media/${mediaId}`,
            {
                method: "PATCH",
                headers: {
                    "Content-Type": "application/json"
                },
                body: JSON.stringify({
                    genre: genre,
                    rating: rating,
                    commentary: commentary
                })
            }
        );

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not update media.");
            return;
        }

        // Update the card's saved information
        editingMediaCard.dataset.genre = genre;
        editingMediaCard.dataset.rating = rating;
        editingMediaCard.dataset.commentary = commentary;

        // Update the displayed text
        const details = editingMediaCard.querySelectorAll(".media-card p");

        details[0].textContent = "Genre: " + genre;
        details[1].textContent = "Rating: " + rating + "/5";
        details[2].textContent = "Commentary: " + (commentary || "None");

        // Close the popup
        bootstrap.Modal.getInstance(editMediaModal).hide();

        // Show a success message
        const success = document.getElementById("mediaSuccess");
        success.textContent = "Media updated successfully!";
        success.classList.remove("d-none");

        editingMediaCard = null;

    } catch (error) {
        console.error(error);
        alert("Could not save changes. Please try again.");

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Changes";
    }
});


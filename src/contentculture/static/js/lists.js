// Find the Create List form
const createListForm = document.getElementById("createListForm");

// Run when the user submits the form
createListForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    // Get the information entered by the user
    const name = document.getElementById("listName").value.trim();
    const description = document.getElementById("listDescription").value.trim();
    const isPublic = document.getElementById("listVisibility").value === "public";

    if (!name) {
        return;
    }

    try {
        // Send the list information to Flask
        const response = await fetch("/api/lists", {
            method: "POST",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: name,
                description: description,
                is_public: isPublic
            })
        });

        const result = await response.json();

        // Check whether Flask saved the list
        if (!response.ok) {
            alert(result.message || "Could not create list.");
            return;
        }


        // Create a card using the saved list information
        const newCard = document.createElement("div");
        newCard.className = "col-md-4";
        newCard.dataset.listId = result.id;

        newCard.innerHTML = `
        <div class="media-card h-100">
        <a href="/lists/${result.id}" class="text-decoration-none">
            <span class="media-category"></span>
            <h5></h5>
            <p class="list-description"></p>
            <p>View List</p>
        </a>

        <div class="mt-3">
            <label class="form-label">Visibility</label>
            <select class="form-select form-select-sm list-visibility"
                    aria-label="List visibility">
                <option value="private">Private</option>
                <option value="public">Public</option>
            </select>
        </div>
        <!-- List actions -->
        <div class="d-flex gap-2 mt-3">
            <button type="button"
                    class="btn btn-outline-light btn-sm edit-list-btn">
                Edit List
            </button>

            <button type="button"
                    class="btn btn-outline-danger btn-sm delete-list-btn">
                Delete List
            </button>
        </div>
    </div>
    `;

        // Add the user's information safely
        newCard.querySelector("h5").textContent = result.name;
        newCard.querySelector(".list-description").textContent =
            result.description;

        // Display whether the list is public or private
        const visibilityLabel = newCard.querySelector(".media-category");

        visibilityLabel.textContent = result.is_public
            ? "Public"
            : "Private";

        newCard.querySelector(".list-visibility").value =
            result.is_public ? "public" : "private";

        // Display the new list
        document.getElementById("listsContainer").appendChild(newCard);


        // Clear the form
        createListForm.reset();

        // Show the success message
        const success = document.getElementById("listSuccess");
        success.textContent = "List created successfully!";
        success.classList.remove("d-none");

        // Close the modal
        const modalElement = document.getElementById("createListModal");
        const modal = bootstrap.Modal.getInstance(modalElement);

        if (modal) {
            modal.hide();
        }

    } catch (error) {
        console.error(error);
        alert("Could not connect to the server.");
    }
});


// Find the container holding all list cards
const listsContainer = document.getElementById("listsContainer");

// Handle Delete List button clicks
listsContainer.addEventListener("click", async function (event) {
    const deleteButton = event.target.closest(".delete-list-btn");

    // Ignore clicks that are not on a Delete button
    if (!deleteButton) {
        return;
    }

    // Find the list card and its ID
    const listCard = deleteButton.closest("[data-list-id]");
    const listId = listCard.dataset.listId;
    const listName = listCard.querySelector("h5").textContent;

    // Ask the user to confirm before deleting
    const confirmed = confirm(
        `Are you sure you want to delete "${listName}"? This cannot be undone.`
    );

    if (!confirmed) {
        return;
    }

    deleteButton.disabled = true;
    deleteButton.textContent = "Deleting...";

    try {
        const response = await fetch(`/api/lists/${listId}`, {
            method: "DELETE"
        });

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not delete list.");
            return;
        }

        // Remove the card only after Flask confirms deletion
        listCard.remove();

        // Show the success message
        const success = document.getElementById("listSuccess");
        success.textContent = "List deleted successfully!";
        success.classList.remove("d-none");

    } catch (error) {
        console.error(error);
        alert("Could not connect to the server.");

    } finally {
        // Reset the button if the card still exists
        if (listCard.isConnected) {
            deleteButton.disabled = false;
            deleteButton.textContent = "Delete List";
        }
    }
});

// Handle visibility changes for existing and newly created cards
listsContainer.addEventListener("change", async function (event) {
    if (!event.target.matches(".list-visibility")) return;

    const select = event.target;
    const card = select.closest("[data-list-id]");
    const label = card.querySelector(".media-category");
    const previous = label.textContent.trim() === "Public" ? "public" : "private";
    const isPublic = select.value === "public";
    select.disabled = true;

    try {
        const response = await fetch(`/api/lists/${card.dataset.listId}/visibility`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ is_public: isPublic })
        });
        const result = await response.json();
        if (!response.ok) {
            alert(result.message || "Could not update visibility.");
            select.value = previous;
            return;
        }
        label.textContent = result.is_public ? "Public" : "Private";
        const success = document.getElementById("listSuccess");
        success.textContent = "List visibility updated successfully!";
        success.classList.remove("d-none");
    } catch (error) {
        console.error(error);
        select.value = previous;
        alert("Could not connect to the server.");
    } finally {
        select.disabled = false;
    }
});

// Search & Add Media from My Lists (without opening a list first)
const searchAddMediaModal = document.getElementById("searchAddMediaModal");
const searchAddMediaForm = document.getElementById("searchAddMediaForm");
const searchMediaType = document.getElementById("searchMediaType");
const searchMediaTitle = document.getElementById("searchMediaTitle");
const searchMediaButton = document.getElementById("searchMediaButton");
const searchMediaResults = document.getElementById("searchMediaResults");
const searchDestinationList = document.getElementById("searchDestinationList");
const searchAddMediaSubmit = document.getElementById("searchAddMediaSubmit");
const searchAddMediaFeedback = document.getElementById("searchAddMediaFeedback");

let selectedSearchMedia = null;
let searchRequestNumber = 0;

const searchEndpoints = {
    "Movie": "/api/search/movies",
    "TV Show": "/api/search/tv",
    "Book": "/api/search/books",
    "Game": "/api/search/games"
};

function clearSearchSelection() {
    selectedSearchMedia = null;
    searchAddMediaSubmit.disabled = true;
    searchMediaResults.replaceChildren();
    searchRequestNumber += 1; // Ignore older search responses
}

function updateDestinationLists() {
    searchDestinationList.replaceChildren();
    const cards = listsContainer.querySelectorAll("[data-list-id]");
    for (const card of cards) {
        const option = document.createElement("option");
        option.value = card.dataset.listId;
        option.textContent = card.querySelector("h5")?.textContent || "Untitled list";
        searchDestinationList.appendChild(option);
    }
    const hasLists = searchDestinationList.options.length > 0;
    searchDestinationList.disabled = !hasLists;
    searchAddMediaSubmit.disabled = !hasLists || !selectedSearchMedia;
    if (!hasLists) searchAddMediaFeedback.textContent = "Create a list first, then add media to it.";
}

searchAddMediaModal.addEventListener("show.bs.modal", function () {
    searchAddMediaForm.reset();
    searchAddMediaFeedback.textContent = "";
    clearSearchSelection();
    updateDestinationLists();
});
searchMediaType.addEventListener("change", function () {
    searchMediaTitle.value = "";
    searchAddMediaFeedback.textContent = "";
    clearSearchSelection();
});
searchMediaTitle.addEventListener("input", clearSearchSelection);

searchMediaButton.addEventListener("click", async function () {
    const query = searchMediaTitle.value.trim();
    const medium = searchMediaType.value;
    clearSearchSelection();
    if (!query) {
        searchMediaResults.textContent = "Please enter a title.";
        return;
    }
    const requestNumber = searchRequestNumber;
    searchMediaResults.textContent = "Searching...";
    searchMediaButton.disabled = true;
    try {
        const response = await fetch(searchEndpoints[medium] + "?query=" + encodeURIComponent(query));
        if (!response.ok) throw new Error("Search request failed");
        const results = await response.json();
        if (requestNumber !== searchRequestNumber) return;
        searchMediaResults.replaceChildren();
        if (!Array.isArray(results) || !results.length) {
            searchMediaResults.textContent = "No results found.";
            return;
        }
        for (const item of results.slice(0, 5)) {
            const title = medium === "Book" ? item.title : medium === "Game" || medium === "TV Show" ? item.name : item.title;
            const rawYear = medium === "Book" ? item.first_publish_year
                : medium === "Game" ? item.released
                    : medium === "TV Show" ? item.first_air_date : item.release_date;
            const year = rawYear ? String(rawYear).slice(0, 4) : "Unknown year";
            const externalId = medium === "Book" ? item.key : item.id;
            if (!title || externalId === undefined || externalId === null) continue;
            const button = document.createElement("button");
            button.type = "button";
            button.className = "btn btn-outline-secondary d-block w-100 mb-2 text-start";
            button.textContent = `${title} (${year})`;
            button.addEventListener("click", function () {
                selectedSearchMedia = { title, medium, externalId: String(externalId) };
                searchMediaTitle.value = title;
                searchMediaResults.textContent = `Selected: ${title} (${year})`;
                searchAddMediaSubmit.disabled = searchDestinationList.disabled;
            });
            searchMediaResults.appendChild(button);
        }
        if (!searchMediaResults.children.length) searchMediaResults.textContent = "No usable results found.";
    } catch (error) {
        if (requestNumber === searchRequestNumber) {
            console.error(error);
            searchMediaResults.textContent = "Could not search for media. Please try again.";
        }
    } finally {
        searchMediaButton.disabled = false;
    }
});
searchMediaTitle.addEventListener("keydown", function (event) {
    if (event.key === "Enter") {
        event.preventDefault();
        searchMediaButton.click();
    }
});

searchAddMediaForm.addEventListener("submit", async function (event) {
    event.preventDefault();
    if (!selectedSearchMedia || searchDestinationList.disabled) {
        searchAddMediaFeedback.textContent = "Select a search result and a list first.";
        return;
    }
    const listId = Number(searchDestinationList.value);
    if (!Number.isSafeInteger(listId) || listId < 1) return;
    searchAddMediaSubmit.disabled = true;
    searchAddMediaFeedback.textContent = "Saving...";
    try {
        const response = await fetch(`/api/lists/${listId}/media`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                title: selectedSearchMedia.title,
                medium: selectedSearchMedia.medium,
                external_id: selectedSearchMedia.externalId,
                genre: document.getElementById("searchMediaGenre").value,
                rating: Number(document.getElementById("searchMediaRating").value),
                commentary: document.getElementById("searchMediaCommentary").value
            })
        });
        const result = await response.json();
        if (!response.ok) {
            searchAddMediaFeedback.textContent = result.message || "Could not add media.";
            return;
        }
        // Reuse the existing list page to display the newly saved item.
        window.location.assign(`/lists/${listId}`);
    } catch (error) {
        console.error(error);
        searchAddMediaFeedback.textContent = "Could not connect to the server.";
    } finally {
        searchAddMediaSubmit.disabled = !selectedSearchMedia;
    }
});

// Find the Edit List popup and form
const editListModal = document.getElementById("editListModal");
const editListForm = document.getElementById("editListForm");

// Remember which list is being edited
let editingListCard = null;

// Open the popup when an Edit List button is clicked
listsContainer.addEventListener("click", function (event) {
    const editButton = event.target.closest(".edit-list-btn");

    if (!editButton) return;

    // Find the selected list card
    editingListCard = editButton.closest("[data-list-id]");

    if (!editingListCard) return;

    // Read the current name and description
    const name = editingListCard.querySelector("h5").textContent.trim();
    const description =
        editingListCard.querySelector(".list-description").textContent.trim();

    // Fill in the popup
    document.getElementById("editListName").value = name;
    document.getElementById("editListDescription").value = description;

    // Show the popup
    bootstrap.Modal.getOrCreateInstance(editListModal).show();
});

// Save the edited list information
editListForm.addEventListener("submit", async function (event) {
    event.preventDefault();

    if (!editingListCard) return;

    const listId = editingListCard.dataset.listId;
    const name = document.getElementById("editListName").value.trim();
    const description = document.getElementById("editListDescription").value.trim();

    if (!name) {
        alert("Please enter a list name.");
        return;
    }

    const saveButton = editListForm.querySelector('button[type="submit"]');

    saveButton.disabled = true;
    saveButton.textContent = "Saving...";

    try {
        // Send the changes to Flask
        const response = await fetch(`/api/lists/${listId}`, {
            method: "PATCH",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify({
                name: name,
                description: description
            })
        });

        const result = await response.json();

        if (!response.ok) {
            alert(result.message || "Could not update list.");
            return;
        }

        // Update the list card without refreshing
        editingListCard.querySelector("h5").textContent = name;
        editingListCard.querySelector(".list-description").textContent = description;

        // Close the popup
        bootstrap.Modal.getInstance(editListModal).hide();

        // Show a success message
        const success = document.getElementById("listSuccess");
        success.textContent = "List updated successfully!";
        success.classList.remove("d-none");

        editingListCard = null;

    } catch (error) {
        console.error(error);
        alert("Could not save list changes. Please try again.");

    } finally {
        saveButton.disabled = false;
        saveButton.textContent = "Save Changes";
    }
});

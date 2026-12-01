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

        <button type="button"
                class="btn btn-outline-danger btn-sm delete-list-btn mt-3">
            Delete List
        </button>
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

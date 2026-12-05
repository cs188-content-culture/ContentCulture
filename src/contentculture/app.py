from dotenv import find_dotenv, load_dotenv
from flask import Flask, abort, render_template, request, session, jsonify, redirect
from datetime import datetime
from contentculture import auth, db
from contentculture._constants import SECRET_ENV_FILE
from contentculture.tmdb import search_movies, search_tv_shows, get_trending
from contentculture.db import get_db
from contentculture.openlibrary import search_books
from contentculture.rawg import search_games
import os


def create_app():
    load_dotenv(find_dotenv(SECRET_ENV_FILE))

    app = Flask(__name__)
    app.secret_key = os.environ["FLASK_SECRET_KEY"]

    db.setup_for_app(app)
    auth.setup_auth(app)
    setup_routes(app)
    return app

def index():
    return render_template("index.html", name="Flask Bootstrap5")


def show_lists():
    # Make sure the user is logged in
    user_id = session.get("user_id")

    if user_id is None:
        return redirect("/")

    # Get the user's saved lists
    db = get_db()
    lists = db.get_lists(user_id)

    # Get the user's display name
    display_name = session.get("display_name")

    return render_template(
        "lists.html",
        display_name=display_name,
        lists=lists
    )


def check_session():
    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"logged_in": False})

    return jsonify({"logged_in": True})


def logout():
    # Forget the logged-in user
    session.clear()

    # Return to the homepage
    return redirect("/")


def show_list_details(list_id):
    # Check whether the user is logged in
    user_id = session.get("user_id")

    if user_id is None:
        return redirect("/")

    # Find the user's list in the database
    db = get_db()
    selected_list = db.get_list(list_id, user_id)

    # Show a 404 if the list doesn't exist or belongs to someone else
    if selected_list is None:
        abort(404)

    return render_template(
        "list_details.html",
        selected_list=selected_list
    )


def search_movie_api():
    # Get the movie title from the URL
    query = request.args.get("query", "").strip()

    # Make sure the user entered something
    if not query:
        return jsonify({"message": "Please enter a movie title."}), 400

    # Search TMDB for matching movies
    movies = search_movies(query)

    return jsonify(movies)


def search_tv_api():
    # Get the TV show name from the URL
    query = request.args.get("query", "").strip()

    if not query:
        return jsonify({"message": "Please enter a TV show name."}), 400

    # Search TMDB
    shows = search_tv_shows(query)

    return jsonify(shows)


def create_list_api():
    # Make sure the user is logged in
    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    # Get the information from the frontend
    data = request.get_json(silent=True) or {}

    name = data.get("name", "")
    description = data.get("description", "")

    # Validate the information
    if not isinstance(name, str) or not isinstance(description, str):
        return jsonify({"message": "Invalid list information."}), 400

    name = name.strip()
    description = description.strip()

    if not name or len(name) > 100 or len(description) > 255:
        return jsonify({"message": "Invalid list name or description."}), 400

    is_public = data.get("is_public", False)

    if not isinstance(is_public, bool):
        return jsonify({"message": "Invalid visibility setting."}), 400

    # Save the list to the database
    db = get_db()
    list_id = db.add_list(
        user_id, name, description, is_public
    )

    return jsonify({
        "message": "List created successfully!",
        "id": list_id,
        "name": name,
        "description": description,
        "is_public": is_public
    }), 201


def add_media_api(list_id):
    """Add media to one of the user's lists."""

    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"message": "Invalid media information."}), 400

    title = data.get("title")
    medium = data.get("medium")
    genre = data.get("genre")
    external_id = data.get("external_id")
    rating = data.get("rating")
    commentary = data.get("commentary", "")

    if not isinstance(title, str) or not title.strip():
        return jsonify({"message": "Please enter a title."}), 400

    if medium not in ("Movie", "TV Show", "Book", "Game"):
        return jsonify({"message": "Invalid media type."}), 400

    if genre not in ( "Horror", "Comedy", "Romance", "Action", 
                     "Thriller", "Adventure", "Drama", "Crime",
                     "Mystery", "Sci-Fi", "Fantasy", "Historical",
                     "Non-Fiction", "Holiday"
    ):
        return jsonify({"message": "Invalid genre."}), 400

    if type(rating) is not int or rating not in range(1, 6):
        return jsonify({"message": "Rating must be between 1 and 5."}), 400

    if not isinstance(commentary, str) or len(commentary) > 255:
        return jsonify({"message": "Commentary is too long."}), 400

    if external_id is not None and not isinstance(external_id, str):
        return jsonify({"message": "Invalid external ID."}), 400

    if len(title.strip()) > 255:
        return jsonify({"message": "Title is too long."}), 400

    if external_id is not None and len(external_id) > 100:
        return jsonify({"message": "External ID is too long."}), 400

    db = get_db()

    media_id = db.add_media(
        list_id,
        user_id,
        title.strip(),
        medium,
        genre,
        external_id,
        rating,
        commentary
    )

    if media_id is None:
        return jsonify({"message": "List not found."}), 404

    return jsonify({
        "message": "Media added successfully!",
        "id": media_id
    }), 201


def search_book_api():
    """Search Open Library for books."""

    query = request.args.get("query", "").strip()

    if not query:
        return jsonify({"message": "Please enter a book title."}), 400

    books = search_books(query)

    return jsonify(books)


def search_game_api():
    """Search RAWG for video games."""

    query = request.args.get("query", "").strip()

    if not query:
        return jsonify({"message": "Please enter a game title."}), 400

    games = search_games(query)

    return jsonify(games)


def trending_public_lists_api():
    """Public list showcase. More saved media items rank first; newest breaks ties."""
    return jsonify(get_db().get_trending_public_lists())



def recent_public_media_api():
    """Return recently added books or games from public lists."""

    medium = request.args.get("medium", "").strip()

    if medium not in ("Book", "Game"):
        return jsonify({"message": "Invalid media type."}), 400

    media = get_db().get_recent_public_media(medium)

    return jsonify(media)



def trending_api():
    """Return trending movies and TV shows."""
    results = get_trending()
    return jsonify(results)


def update_list_api(list_id):
    """Update the name and description of a list."""

    # Make sure the user is logged in
    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    # Get the information from the Edit List popup
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"message": "Invalid list information."}), 400

    name = data.get("name")
    description = data.get("description", "")

    # Check that both fields contain valid text
    if not isinstance(name, str) or not isinstance(description, str):
        return jsonify({"message": "Invalid list information."}), 400

    name = name.strip()
    description = description.strip()

    # Match the limits used when creating a list
    if not name or len(name) > 100 or len(description) > 255:
        return jsonify({"message": "Invalid list name or description."}), 400

    # Update only lists owned by the logged-in user
    updated = get_db().update_list(
        list_id,
        user_id,
        name,
        description
    )

    if not updated:
        return jsonify({"message": "List not found."}), 404

    return jsonify({
        "message": "List updated successfully!",
        "name": name,
        "description": description
    }), 200


def delete_list_api(list_id):
    """Delete a list owned by the logged-in user."""

    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    deleted = get_db().delete_list(list_id, user_id)

    if not deleted:
        return jsonify({"message": "List not found."}), 404

    return jsonify({"message": "List deleted successfully!"}), 200


def update_media_api(list_id, media_id):
    """Update the genre, rating, and commentary of saved media."""

    # Make sure the user is logged in
    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    # Get the updated information from the Edit Media popup
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"message": "Invalid media information."}), 400

    genre = data.get("genre")
    rating = data.get("rating")
    commentary = data.get("commentary", "")

    # Check that the genre is valid
    valid_genres = (
        "Horror", "Comedy", "Romance", "Action",
        "Thriller", "Adventure", "Drama", "Crime",
        "Mystery", "Sci-Fi", "Fantasy", "Historical",
        "Non-Fiction", "Holiday"
    )

    if genre not in valid_genres:
        return jsonify({"message": "Invalid genre."}), 400

    # Rating must be a whole number from 1 to 5
    if type(rating) is not int or rating not in range(1, 6):
        return jsonify({"message": "Rating must be between 1 and 5."}), 400

    # Commentary is optional, but must fit in the database
    if not isinstance(commentary, str) or len(commentary) > 255:
        return jsonify({"message": "Commentary is too long."}), 400

    # Save the changes in the database
    updated = get_db().update_media(
        list_id,
        media_id,
        user_id,
        genre,
        rating,
        commentary
    )

    if not updated:
        return jsonify({"message": "Media not found."}), 404

    return jsonify({"message": "Media updated successfully!"}), 200


def delete_media_api(list_id, media_id):
    """Delete one media item from the user's list."""

    user_id = session.get("user_id")

    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    deleted = get_db().delete_media(list_id, media_id, user_id)

    if not deleted:
        return jsonify({"message": "Media not found."}), 404

    return jsonify({"message": "Media deleted successfully!"}), 200


def change_list_visibility_api(list_id):
    """Only the list owner can change visibility."""
    user_id = session.get("user_id")
    if user_id is None:
        return jsonify({"message": "Please log in first."}), 401

    data = request.get_json(silent=True)
    if not isinstance(data, dict) or type(data.get("is_public")) is not bool:
        return jsonify({"message": "Visibility must be true or false."}), 400

    is_public = data["is_public"]
    if not get_db().set_list_visibility(list_id, user_id, is_public):
        return jsonify({"message": "List not found."}), 404

    return jsonify({"message": "Visibility updated successfully!",
                    "is_public": is_public}), 200


def show_public_lists():
    """Show lists that their owners have shared publicly."""
    lists = get_db().get_public_lists()
    return render_template("public_lists.html", lists=lists)


def show_public_list_details(list_id):
    """Read-only details: never uses the owner's edit routes."""
    selected_list = get_db().get_public_list(list_id)
    if selected_list is None:
        abort(404)
    return render_template("public_list_details.html", selected_list=selected_list)


def setup_routes(app):
    app.route("/")(index)
    app.route("/lists")(show_lists)
    app.route("/lists/<int:list_id>")(show_list_details) 
    app.route("/session-check")(check_session)
    app.route("/logout", methods=["POST"])(logout)
    app.route("/api/search/movies")(search_movie_api)
    app.route("/api/search/tv")(search_tv_api)
    app.route("/api/lists", methods=["POST"])(create_list_api)
    app.route("/api/lists/<int:list_id>/media", methods=["POST"])(add_media_api)
    app.route("/api/search/books")(search_book_api)
    app.route("/api/search/games")(search_game_api)
    app.route("/api/trending")(trending_api)
    app.route("/api/trending/lists")(trending_public_lists_api)
    app.route("/api/discover")(recent_public_media_api)
    app.route("/api/lists/<int:list_id>", methods=["DELETE"])(delete_list_api)
    app.route("/api/lists/<int:list_id>", methods=["PATCH"])(update_list_api)
    app.route("/api/lists/<int:list_id>/media/<int:media_id>", methods=["PATCH"])(update_media_api)
    app.route("/api/lists/<int:list_id>/media/<int:media_id>",
              methods=["DELETE"])(delete_media_api)
    app.route("/explore")(show_public_lists)
    app.route("/public/lists/<int:list_id>")(show_public_list_details)
    app.route("/api/lists/<int:list_id>/visibility",
              methods=["PATCH"])(change_list_visibility_api)

def run_app(debug: bool = True) -> None:
    app = create_app()
    app.run(debug=debug)


if __name__ == "__main__":
    app = create_app()
    app.run(debug=True)

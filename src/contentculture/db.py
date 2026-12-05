# This file should be placed in src/azure_web_app, and should be called db.py
"""Database connection helpers."""

# All of the app's SQL lives in the Database class below. The rest of the app
# calls its methods (db.username_exists(...), db.add_user(...)) and never writes
# SQL itself. If you ever need to change a query, this is the only file to look in.
#
# Each request gets at most one Database. Call get_db() to get it: the first call
# during a request opens a connection, and Flask closes it automatically when the
# request ends. You never need to open or close a connection yourself.

import os
import os.path
import mssql_python
from flask import Flask, g

from ._constants import CONNECTION_STRING_VARIABLE, PACKAGE_ROOT

def get_connection_string() -> str:
    """Read the connection string from the environment"""
    
    # On your laptop, create_app() loads it from your .secret.env file. On Azure,
    # it comes from the environment variable you set in the portal.

    return os.environ[CONNECTION_STRING_VARIABLE]


class Database:
    """One connection to the database, plus a method for every query the app runs."""

    def __init__(self, connection: mssql_python.Connection):
        self.connection = connection

    def close(self) -> None:
        """Close the connection.

        With mssql-python, "closing" actually hands the connection back to the
        driver's built-in connection pool, so the next request can reuse it
        instead of logging in to Azure all over again. Anything that was not
        committed is rolled back.
        """
        self.connection.close()

    def username_exists(self, username: str) -> bool:
        """Return True if a user with this username is already in the database."""
        with self.connection.cursor() as cursor:
            cursor.execute("SELECT 1 FROM Users WHERE username = ?", (username,))
            return cursor.fetchone() is not None

    def add_user(self, username: str, hashed_password: str, display_name: str) -> bool:
        """Add a new user. Return False if the username is already taken."""
        with self.connection.cursor() as cursor:
            try:
                cursor.execute(
                    "INSERT INTO Users (username, password, display_name) VALUES (?, ?, ?)",
                    (username, hashed_password, display_name),
                )
            except mssql_python.IntegrityError:
                # Register already checks username_exists first, so how could we
                # get here? If two people register the same name at the same
                # moment, both can pass that check before either INSERT runs. The
                # UNIQUE constraint on the username column catches the second one.
                self.connection.rollback()
                return False
        self.connection.commit()
        return True

    def get_login_info(self, username: str):
        with self.connection.cursor() as cursor:
            cursor.execute("SELECT * FROM Users WHERE username = ?",
                (username,)
            )
            row = cursor.fetchone()
        return row if row else None

    def add_list(self, user_id, name, description, is_public=False):
        """Save a new list and return its ID."""
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                INSERT INTO Lists (userid, title, description, is_public)
                OUTPUT INSERTED.listid
                VALUES (?, ?, ?, ?)
                """,
                (user_id, name, description, int(is_public))
            )

            list_id = cursor.fetchone()[0]

        self.connection.commit()
        return list_id

    
    def update_list(self, list_id, user_id, name, description):
        """Update the name and description of a list owned by the user."""

        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                UPDATE Lists
                SET title = ?,
                    description = ?
                OUTPUT INSERTED.listid
                WHERE listid = ?
                    AND userid = ?
                """,
                (name, description, list_id, user_id)
            )

            updated = cursor.fetchone() is not None

        if updated:
            self.connection.commit()

        return updated


    def delete_list(self, list_id, user_id):
        """Delete a list owned by the logged-in user."""

        try:
            with self.connection.cursor() as cursor:
                # Check that this user owns the list
                cursor.execute(
                    """
                    SELECT listid
                    FROM Lists
                    WHERE listid = ? AND userid = ?
                    """,
                    (list_id, user_id)
                )

                if cursor.fetchone() is None:
                    return False

                # Remove items connected to this list
                cursor.execute(
                    """
                    DELETE FROM ListItems
                    WHERE listid = ?
                    """,
                    (list_id,)
                )

                # Delete the list itself
                cursor.execute(
                    """
                    DELETE FROM Lists
                    WHERE listid = ? AND userid = ?
                    """,
                    (list_id, user_id)
                )

            self.connection.commit()
            return True

        except Exception:
            self.connection.rollback()
            raise
    

    def get_lists(self, user_id):
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT listid, title, description, is_public
                FROM Lists
                WHERE userid = ?
                ORDER BY listid DESC
                """,
                (user_id,)
            )
            rows = cursor.fetchall()

        return [
            {
                "id": row[0],
                "name": row[1],
                "description": row[2],
                "is_public": bool(row[3])
                
            }
            for row in rows
        ]

    def get_list(self, list_id, user_id):
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT listid, title, description, is_public
                FROM Lists
                WHERE listid = ? AND userid = ?
                """,
                (list_id, user_id)
            )

            row = cursor.fetchone()

        if row is None:
            return None

        return {
            "id": row[0],
            "name": row[1],
            "description": row[2],
            "is_public": bool(row[3]),
            "media": self.get_media(list_id, user_id)
        }
    
    def set_list_visibility(self, list_id, user_id, is_public):
        """Only the owner can change a list's visibility."""
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                UPDATE Lists
                SET is_public = ?
                OUTPUT INSERTED.listid
                WHERE listid = ? AND userid = ?
                """,
                (int(is_public), list_id, user_id)
            )
            updated = cursor.fetchone() is not None
        self.connection.commit()
        return updated

    def get_trending_public_lists(self):
        """Feature public lists ordered by item count, then by most recent ID.
        Can't do it by measure of views or likes yet, until database has those. """
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT TOP (12)
                    Lists.listid, Lists.title, Lists.description,
                    COUNT(ListItems.mediaid) AS media_count
                FROM Lists
                LEFT JOIN ListItems ON Lists.listid = ListItems.listid
                WHERE Lists.is_public = 1
                GROUP BY Lists.listid, Lists.title, Lists.description
                ORDER BY COUNT(ListItems.mediaid) DESC, Lists.listid DESC
                """
            )
            rows = cursor.fetchall()

        return [
            {"id": row[0], "name": row[1], "description": row[2],
             "media_count": row[3]}
            for row in rows
        ]


    def get_recent_public_media(self, medium):
        """Get recently added books or games from public lists."""

        if medium not in ("Book", "Game"):
            return []

        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT TOP (8)
                    Media.title,
                    Media.medium
                FROM ListItems
                JOIN Lists
                    ON ListItems.listid = Lists.listid
                JOIN Media
                    ON ListItems.mediaid = Media.mediaid
                WHERE Lists.is_public = 1
                    AND Media.medium = ?
                ORDER BY ListItems.ID DESC
                """,
                (medium,)
            )

            rows = cursor.fetchall()

        return [
            {
                "title": row[0],
                "medium": row[1]
            }
            for row in rows
        ]    

    def get_public_lists(self):
        """Return only lists their owners chose to make public."""
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT listid, title, description
                FROM Lists
                WHERE is_public = 1
                ORDER BY listid DESC
                """
            )
            rows = cursor.fetchall()
        return [
            {"id": row[0], "name": row[1], "description": row[2]}
            for row in rows
        ]

    def get_public_list(self, list_id):
        """Read a public list and its media without granting edit permissions."""
        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT listid, title, description
                FROM Lists
                WHERE listid = ? AND is_public = 1
                """,
                (list_id,)
            )
            row = cursor.fetchone()
            if row is None:
                return None

            cursor.execute(
                """
                SELECT Media.mediaid, Media.title, Media.medium, Media.genre,
                       Media.rating, Media.commentary
                FROM ListItems
                JOIN Media ON ListItems.mediaid = Media.mediaid
                JOIN Lists ON ListItems.listid = Lists.listid
                WHERE Lists.listid = ? AND Lists.is_public = 1
                ORDER BY ListItems.ID DESC
                """,
                (list_id,)
            )
            media_rows = cursor.fetchall()

        return {
            "id": row[0],
            "name": row[1],
            "description": row[2],
            "media": [
                {"id": m[0], "title": m[1], "medium": m[2],
                 "genre": m[3], "rating": m[4], "commentary": m[5]}
                for m in media_rows
            ]
        }

    def add_media(self, list_id, user_id, title, medium, genre, external_id, rating, commentary):
        """Add media to a list owned by the user."""

        with self.connection.cursor() as cursor:

            # Check that the user owns this list
            cursor.execute(
                """
                SELECT listid
                FROM Lists
                WHERE listid = ? AND userid = ?
                """,
                (list_id, user_id)
            )

            if cursor.fetchone() is None:
                return None

            try:
                # Add the media to the Media table
                cursor.execute(
                    """
                    INSERT INTO Media
                        (userid, title, medium, rating, genre, commentary)
                    OUTPUT INSERTED.mediaid
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (user_id, title, medium, rating, genre, commentary)
                )

                media_id = cursor.fetchone()[0]

                # Connect the media to the correct list
                cursor.execute(
                    """
                    INSERT INTO ListItems (listid, mediaid)
                    VALUES (?, ?)
                    """,
                    (list_id, media_id)
                )

                # Save both changes together
                self.connection.commit()

            except Exception:
                self.connection.rollback()
                raise

        return media_id


    def get_media(self, list_id, user_id):
        """Get all media from a list owned by the user."""

        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                SELECT Media.mediaid, Media.title, Media.medium, Media.genre,
                    Media.rating, Media.commentary
                FROM ListItems
                JOIN Media ON ListItems.mediaid = Media.mediaid
                JOIN Lists ON ListItems.listid = Lists.listid
                WHERE Lists.listid = ? AND Lists.userid = ?
                ORDER BY ListItems.ID DESC
                """,
                (list_id, user_id)
            )

            rows = cursor.fetchall()

        return [
            {
                "id": row[0],
                "title": row[1],
                "medium": row[2],
                "genre" : row[3],
                "rating": row[4],
                "commentary": row[5]
            }
            for row in rows
        ]

    
    def update_media(self, list_id, media_id, user_id,
                     genre, rating, commentary):
        """Update media belonging to one of the user's lists."""

        with self.connection.cursor() as cursor:
            cursor.execute(
                """
                UPDATE Media
                SET genre = ?,
                    rating = ?,
                    commentary = ?
                OUTPUT INSERTED.mediaid
                WHERE mediaid = ?
                    AND userid = ?
                    AND EXISTS (
                        SELECT 1
                        FROM ListItems
                        JOIN Lists
                            ON ListItems.listid = Lists.listid
                        WHERE ListItems.mediaid = Media.mediaid
                            AND Lists.listid = ?
                            AND Lists.userid = ?
                    )
                """,
                (genre, rating, commentary,
                 media_id, user_id, list_id, user_id)
            )

            updated = cursor.fetchone() is not None

        if updated:
            self.connection.commit()

        return updated

    
    def delete_media(self, list_id, media_id, user_id):
        """Remove one media item from a list owned by the user."""

        try:
            with self.connection.cursor() as cursor:
                # Check that the media belongs to this user's list
                cursor.execute(
                    """
                    SELECT 1
                    FROM ListItems
                    JOIN Lists ON ListItems.listid = Lists.listid
                    JOIN Media ON ListItems.mediaid = Media.mediaid
                    WHERE Lists.listid = ?
                    AND ListItems.mediaid = ?
                    AND Lists.userid = ?
                    AND Media.userid = ?
                    """,
                    (list_id, media_id, user_id, user_id)
                )

                if cursor.fetchone() is None:
                    return False

                # Remove the media from this list
                cursor.execute(
                    """
                    DELETE FROM ListItems
                    WHERE listid = ? AND mediaid = ?
                    """,
                    (list_id, media_id)
                )

                # Delete the media record only if no list uses it
                cursor.execute(
                    """
                    DELETE FROM Media
                    WHERE mediaid = ?
                    AND userid = ?
                    AND NOT EXISTS (
                        SELECT 1
                        FROM ListItems
                        WHERE ListItems.mediaid = Media.mediaid
                    )
                    """,
                    (media_id, user_id)
                )

            self.connection.commit()
            return True

        except Exception:
            self.connection.rollback()
            raise

    
def get_db() -> Database:
    """Return this request's Database, connecting on first use."""
    # `g` is Flask's per-request storage (remember it from the API activity?).
    # Anything we put on it disappears when the request ends, so each request
    # gets its own Database, and requests never share one.
    if "db" not in g:
        g.db = Database(mssql_python.connect(get_connection_string()))
    return g.db


def close_db(exception: BaseException | None = None) -> None:
    """Close this request's Database, if the request opened one.

    Flask calls this automatically at the end of every request (see setup_for_app).
    Flask passes in the exception that ended the request (or None), which we
    don't need, but the function still has to accept it.
    """
    db = g.pop("db", None)
    if db is not None:
        db.close()


def setup_for_app(app: Flask) -> None:
    """Hook the database into the app. Call this from create_app()."""
    app.teardown_appcontext(close_db)

from contentculture.app import create_app


class FakeDatabase:
    def __init__(self):
        self.media = []

    def add_media(self, list_id, user_id, title, medium,
              genre, external_id, rating, commentary):
        if list_id != 1 or user_id != 5:
             return None
         
        self.media.append({
             "title": title,
             "medium": medium,
             "genre": genre,
             "rating": rating
        })
        
        return len(self.media)
    
    def delete_media(self, list_id, media_id, user_id):
        """Simulate deleting media from a user's list."""

        if list_id != 1 or user_id != 5:
            return False

        if media_id < 1 or media_id > len(self.media):
            return False

        self.media[media_id - 1] = None
        return True



def test_add_media(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5

        response = client.post(
            "/api/lists/1/media",
            json={
                "title": "The Hunger Games",
                "medium": "Movie",
                "genre": "Adventure",
                "external_id": "70160",
                "rating": 5,
                "commentary": "One of my favorites!"
            }
        )

    assert response.status_code == 201
    assert len(fake_db.media) == 1


def test_add_media_requires_login():
    app = create_app()
    app.testing = True

    with app.test_client() as client:
        response = client.post(
            "/api/lists/1/media",
            json={
                "title": "The Hunger Games",
                "medium": "Movie",
                "rating": 5
            }
        )

    assert response.status_code == 401


def test_cannot_add_to_another_users_list(monkeypatch):
    app = create_app()
    app.testing = True

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: FakeDatabase()
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 10

        response = client.post(
            "/api/lists/1/media",
            json={
                "title": "The Hunger Games",
                "medium": "Movie",
                "genre": "Adventure",
                "rating": 5
            }
        )

    assert response.status_code == 404

def test_add_horror_media(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5

        response = client.post(
            "/api/lists/1/media",
            json={
                "title": "The Conjuring",
                "medium": "Movie",
                "genre": "Horror",
                "rating": 5,
                "commentary": "Really scary!"
            }
        )

    assert response.status_code == 201
    assert fake_db.media[0]["genre"] == "Horror"


def test_delete_own_media(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    # Add a sample media item
    fake_db.add_media(
        1, 5, "The Hunger Games", "Movie",
        "Adventure", "70160", 5, "Great movie!"
    )

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5

        response = client.delete("/api/lists/1/media/1")

    assert response.status_code == 200
    assert fake_db.media[0] is None


def test_cannot_delete_another_users_media(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    fake_db.add_media(
        1, 5, "The Hunger Games", "Movie",
        "Adventure", "70160", 5, "Great movie!"
    )

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 10

        response = client.delete("/api/lists/1/media/1")

    assert response.status_code == 404
    assert fake_db.media[0] is not None


def test_delete_media_requires_login():
    app = create_app()
    app.testing = True

    with app.test_client() as client:
        response = client.delete("/api/lists/1/media/1")

    assert response.status_code == 401

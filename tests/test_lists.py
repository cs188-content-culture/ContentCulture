from contentculture.app import create_app


# Fake database for testing
class FakeDatabase:
    def __init__(self):
        self.lists = []

    def add_list(self, user_id, name, description, is_public=False):
        list_id = len(self.lists) + 1

        self.lists.append({
            "id": list_id,
            "user_id": user_id,
            "name": name,
            "description": description,
            "is_public": is_public
        })

        return list_id


def test_create_list(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    # Replace the real database connection
    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        # Pretend the user is logged in
        with client.session_transaction() as session:
            session["user_id"] = 1

        # Send a request to create a list
        response = client.post(
            "/api/lists",
            json={
                "name": "Favorite Horror Movies",
                "description": "Movies I recommend"
            }
        )

    assert response.status_code == 201
    assert response.json["name"] == "Favorite Horror Movies"
    assert len(fake_db.lists) == 1
    assert fake_db.lists[0]["user_id"] == 1


def test_create_list_requires_login(monkeypatch):
    app = create_app()
    app.testing = True

    # No database should be needed for an unauthorized request
    with app.test_client() as client:
        response = client.post(
            "/api/lists",
            json={"name": "My Movies", "description": ""}
        )

    assert response.status_code == 401


def test_create_list_requires_name(monkeypatch):
    app = create_app()
    app.testing = True

    fake_db = FakeDatabase()

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: fake_db
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 1

        response = client.post(
            "/api/lists",
            json={"name": "", "description": ""}
        )

    assert response.status_code == 400
    assert len(fake_db.lists) == 0


def test_view_own_list(monkeypatch):
    app = create_app()
    app.testing = True

    class FakeDatabase:
        def get_list(self, list_id, user_id):
            if list_id == 1 and user_id == 5:
                return {
                    "id": 1,
                    "name": "Favorite Horror Movies",
                    "description": "My favorite scary movies.",
                    "media": []
                }
            return None

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: FakeDatabase()
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5

        response = client.get("/lists/1")

    assert response.status_code == 200
    assert b"Favorite Horror Movies" in response.data


def test_cannot_view_another_users_list(monkeypatch):
    app = create_app()
    app.testing = True

    class FakeDatabase:
        def get_list(self, list_id, user_id):
            return None

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: FakeDatabase()
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 10

        response = client.get("/lists/1")

    assert response.status_code == 404


def test_delete_own_list(monkeypatch):
    app = create_app()
    app.testing = True

    class FakeDatabase:
        def delete_list(self, list_id, user_id):
            return list_id == 1 and user_id == 5

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: FakeDatabase()
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5

        response = client.delete("/api/lists/1")

    assert response.status_code == 200


def test_cannot_delete_another_users_list(monkeypatch):
    app = create_app()
    app.testing = True

    class FakeDatabase:
        def delete_list(self, list_id, user_id):
            return list_id == 1 and user_id == 5

    monkeypatch.setattr(
        "contentculture.app.get_db",
        lambda: FakeDatabase()
    )

    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 10

        response = client.delete("/api/lists/1")

    assert response.status_code == 404


def test_delete_list_requires_login():
    app = create_app()
    app.testing = True

    with app.test_client() as client:
        response = client.delete("/api/lists/1")

    assert response.status_code == 401

# Public/private visibility behavior

def test_create_public_list(monkeypatch):
    app = create_app()
    app.testing = True
    fake_db = FakeDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: fake_db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5
        response = client.post("/api/lists", json={
            "name": "Public Movies", "description": "", "is_public": True
        })
    assert response.status_code == 201
    assert response.json["is_public"] is True
    assert fake_db.lists[0]["is_public"] is True


def test_create_private_by_default(monkeypatch):
    app = create_app()
    app.testing = True
    fake_db = FakeDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: fake_db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5
        response = client.post("/api/lists", json={
            "name": "Private Movies", "description": ""
        })
    assert response.status_code == 201
    assert fake_db.lists[0]["is_public"] is False


def test_reject_invalid_visibility_on_create(monkeypatch):
    app = create_app()
    app.testing = True
    fake_db = FakeDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: fake_db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5
        response = client.post("/api/lists", json={
            "name": "Movies", "description": "", "is_public": "yes"
        })
    assert response.status_code == 400
    assert fake_db.lists == []


class FakeVisibilityDatabase:
    def __init__(self):
        self.lists = {1: {"id": 1, "name": "Public Picks", "description": "",
                          "is_public": True, "user_id": 5,
                          "media": [{"id": 7, "title": "Scream", "medium": "Movie",
                                     "genre": "Horror", "rating": 5, "commentary": "Great"}]},
                      2: {"id": 2, "name": "Private Picks", "description": "",
                          "is_public": False, "user_id": 5, "media": []}}

    def set_list_visibility(self, list_id, user_id, is_public):
        item = self.lists.get(list_id)
        if item is None or item["user_id"] != user_id:
            return False
        item["is_public"] = is_public
        return True

    def get_public_lists(self):
        return [item for item in self.lists.values() if item["is_public"]]

    def get_public_list(self, list_id):
        item = self.lists.get(list_id)
        return item if item and item["is_public"] else None


def test_owner_can_change_visibility(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5
        response = client.patch("/api/lists/2/visibility", json={"is_public": True})
    assert response.status_code == 200
    assert db.lists[2]["is_public"] is True


def test_other_user_cannot_change_visibility(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 10
        response = client.patch("/api/lists/2/visibility", json={"is_public": True})
    assert response.status_code == 404
    assert db.lists[2]["is_public"] is False


def test_anonymous_user_cannot_change_visibility():
    app = create_app()
    app.testing = True
    with app.test_client() as client:
        response = client.patch("/api/lists/2/visibility", json={"is_public": True})
    assert response.status_code == 401


def test_invalid_visibility_change(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        with client.session_transaction() as session:
            session["user_id"] = 5
        response = client.patch("/api/lists/2/visibility", json={"is_public": "true"})
    assert response.status_code == 400
    assert db.lists[2]["is_public"] is False


def test_public_list_can_be_viewed_without_login(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        response = client.get("/public/lists/1")
    assert response.status_code == 200
    assert b"Public Picks" in response.data
    assert b"Scream" in response.data
    assert b"Delete Media" not in response.data
    assert b"Add Media" not in response.data


def test_private_list_cannot_be_viewed_publicly(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        response = client.get("/public/lists/2")
    assert response.status_code == 404


def test_explore_shows_only_public_lists(monkeypatch):
    app = create_app()
    app.testing = True
    db = FakeVisibilityDatabase()
    monkeypatch.setattr("contentculture.app.get_db", lambda: db)
    with app.test_client() as client:
        response = client.get("/explore")
    assert response.status_code == 200
    assert b"Public Picks" in response.data
    assert b"Private Picks" not in response.data
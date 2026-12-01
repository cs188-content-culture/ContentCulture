"""Checks the homepage public-list endpoint without a real SQL connection."""
from contentculture.app import create_app


def test_trending_public_lists_is_available_without_login(monkeypatch):
    class FakeDatabase:
        def get_trending_public_lists(self):
            return [{"id": 9, "name": "Favorite Books", "description": "",
                     "media_count": 3}]

    monkeypatch.setattr("contentculture.app.get_db", lambda: FakeDatabase())
    app = create_app()
    app.testing = True
    with app.test_client() as client:
        response = client.get("/api/trending/lists")
    assert response.status_code == 200
    assert response.json == [{"id": 9, "name": "Favorite Books",
                             "description": "", "media_count": 3}]


def test_homepage_has_both_carousels():
    app = create_app()
    app.testing = True
    with app.test_client() as client:
        response = client.get("/")
    assert response.status_code == 200
    assert b'id="trendingMedia"' in response.data
    assert b'id="trendingLists"' in response.data

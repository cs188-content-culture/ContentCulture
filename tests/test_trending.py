from contentculture import tmdb


def test_get_trending(monkeypatch):
    class FakeResponse:
        def raise_for_status(self):
            pass

        def json(self):
            return {
                "results": [
                    {
                        "id": 1,
                        "title": "Example Movie",
                        "media_type": "movie"
                    },
                    {
                        "id": 2,
                        "name": "Example Show",
                        "media_type": "tv"
                    },
                    {
                        "id": 3,
                        "name": "Example Person",
                        "media_type": "person"
                    }
                ]
            }

    def fake_get(url, headers, timeout):
        return FakeResponse()

    monkeypatch.setenv("TMDB_READ_ACCESS_TOKEN", "fake-test-token")
    monkeypatch.setattr(tmdb.requests, "get", fake_get)

    results = tmdb.get_trending()

    assert len(results) == 2
    assert results[0]["title"] == "Example Movie"
    assert results[1]["name"] == "Example Show"
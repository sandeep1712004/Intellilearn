from app.services.url_safety import validate_public_url

def test_rejects_non_http_scheme():
    assert validate_public_url("file:///etc/passwd")["allowed"] is False

def test_rejects_localhost():
    assert validate_public_url("http://localhost:8000")["allowed"] is False

def test_rejects_embedded_credentials():
    assert validate_public_url("https://user:pass@example.com")["allowed"] is False

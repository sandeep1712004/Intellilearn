"""Conservative preliminary URL checks for public-source ingestion.

Do not use this function alone to fetch URLs. A production fetcher must:
- resolve DNS and reject private, loopback, link-local and reserved IPs;
- validate every redirect target and resolved IP;
- defend against DNS rebinding and redirect-based SSRF;
- use strict timeouts, response-size limits and content-type allowlists;
- never send cookies, authorization headers or user credentials.
"""
from urllib.parse import urlparse
import ipaddress
import socket

BLOCKED_HOSTS = {
    "localhost", "localhost.localdomain",
    "metadata.google.internal",
}

def validate_public_url(url: str) -> dict:
    try:
        parsed = urlparse(url)
        if parsed.scheme not in {"http", "https"}:
            return {"allowed": False, "message": "Only HTTP and HTTPS public URLs are supported."}
        if not parsed.hostname:
            return {"allowed": False, "message": "The URL does not contain a valid hostname."}
        if parsed.username or parsed.password:
            return {"allowed": False, "message": "URLs containing embedded credentials are not supported."}

        host = parsed.hostname.rstrip(".").lower()
        if host in BLOCKED_HOSTS or host.endswith(".local") or host.endswith(".internal"):
            return {"allowed": False, "message": "Private or local network addresses are not allowed."}

        try:
            ip = ipaddress.ip_address(host)
            if not ip.is_global:
                return {"allowed": False, "message": "Private, local, or reserved IP addresses are not allowed."}
        except ValueError:
            # Hostname: resolve now for an initial conservative check.
            try:
                addresses = {item[4][0] for item in socket.getaddrinfo(host, None)}
            except socket.gaierror:
                return {"allowed": False, "message": "The host could not be resolved; the URL is inaccessible or unverified."}
            for address in addresses:
                if not ipaddress.ip_address(address).is_global:
                    return {"allowed": False, "message": "The hostname resolves to a private or non-public network address."}

        return {"allowed": True, "message": "Preliminary URL checks passed."}
    except Exception:
        return {"allowed": False, "message": "The URL could not be validated."}

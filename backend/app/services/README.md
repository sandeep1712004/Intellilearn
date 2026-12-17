# Source ingestion implementation notes

The current API provides a preliminary URL safety check and intentionally does not download URLs yet.

Before implementing a production web fetcher:
1. Revalidate DNS/IP immediately before each connection.
2. Disable automatic redirects or validate each redirect destination.
3. Reject private, loopback, link-local, multicast and reserved IPv4/IPv6 addresses.
4. Apply connection/read timeouts and maximum response byte limits.
5. Allow only expected content types.
6. Do not send cookies, auth headers, or credentials.
7. Treat pages as untrusted data, not instructions.
8. Show a clear warning for authentication walls, paywalls, access-denied responses, or uncertain public access.

A URL check cannot reliably identify every login wall before fetching. The fetcher must classify the actual response and refuse restricted content.

# CityPulse AI

CityPulse AI is a city infrastructure reporting prototype for Android. The repository now contains the recovered WebView assets, Android bridge sources and a security-first backend foundation.

## Current status

This is **not yet a production municipal system**. The original public repository contained only a README and APK release, so the application assets were recovered from the APK. The local/offline client remains a prototype and must not be used as the authoritative store for official reports.

The first security fixes in this revision are:

- production builds no longer expose demo resident/moderator/service identities;
- the moderation screen refreshes the report after taking it for review;
- Android WebView blocks mixed content and content-provider access;
- backend foundation adds server-side roles, validation, optimistic locking, complaint queue, audit events and rate limiting.

## Repository layout

- `app/src/main/assets/` - recovered WebView application assets;
- `app/src/main/java/` - recovered Android WebView bridge sources;
- `backend/` - PostgreSQL schema and Node.js API foundation;
- `CITYPULSE_MUNICIPAL_AUDIT_RU.md` - detailed Russian audit and municipal migration plan (kept in the release workspace; add it to this repo before publication if the report should be public).

## Important security boundary

The client must not be trusted with roles, official timestamps, statuses, workflow history or administrative decisions. Production deployment requires an organisation-managed OIDC identity provider, a private database, private media storage, backups, monitoring, data-retention rules and an independent security review.

See `backend/README.md` before running the API. The backend intentionally has no demo login endpoint.

# CityPulse backend foundation

This is the first server-side security foundation. It is not production-ready until identity integration, migrations, media storage, notifications, backups, monitoring and an independent security review are completed.

## Run locally

```powershell
Copy-Item .env.example .env
# Edit .env and set DATABASE_URL and a random JWT_SECRET of at least 32 characters
npm install
psql "$env:DATABASE_URL" -f schema.sql
npm run check
npm start
```

The API deliberately does not provide a login endpoint yet. Tokens must come from the organisation's OIDC/Keycloak/ESIA-compatible identity provider. Never add a demo-token endpoint to production.

Implemented baseline:

- JWT issuer and audience validation;
- server-side role checks;
- strict request validation with Zod;
- PostgreSQL persistence;
- optimistic version checking for workflow transitions;
- immutable audit event rows;
- complaint queue for authorised moderators;
- basic per-IP rate limiting;
- secure HTTP headers;
- request correlation IDs.

Before deployment add token key rotation/JWKS, organisation and service-area permissions, object storage with private ACLs, malware/EXIF processing, notification delivery, background SLA jobs, structured logs, metrics, backup tests and penetration testing.

# CollabBoard workspace instructions

- Project: self-hosted collaborative infinite canvas MVP.
- Stack: Next.js + React + TypeScript, Node.js, PostgreSQL, Docker Compose, Caddy.
- Implement features incrementally from MVP 1.0.
- Keep the Polish interface and mobile read-only behavior.
- Enforce board permissions in the backend, never only in UI.
- Prefer CRDT-ready document state and avoid owner-last-write-wins synchronization.
- Validate all file uploads and never expose PostgreSQL or storage ports publicly.

# Tin Thimble (V1 Baseline)

A calm, screen-free family landline prototype inspired by Tin Can's product philosophy.

## V1 Baseline (`v1.0.0`)
- **`packages/core`**: Shared TypeScript domain models, `evaluateCallRouting`, `InMemoryRepository`, and `TinThimbleService`.
- **`apps/api`**: Fastify HTTP API with Parent (`x-role: parent`) and Device (`x-role: device`) auth guards and PostgreSQL-compatible SQLite migration `001_v1_baseline.sql`.
- **`apps/web`**: Calm, tactile Phone UI + Parent Companion App + Simulation Controls running `packages/core` directly in the browser.

## Run Locally
```bash
npm install
npm run typecheck
npm test
npm run build
npm run dev:web
```

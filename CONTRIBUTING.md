# Contributing

Contributions that keep the starter clean, strict TypeScript, and easy to verify are welcome.

## Development Workflow

1. Use Node.js 20 or newer.
2. Install dependencies with `npm install`.
3. Keep all exchange transport inside the typed Siebly SDKs (no hardcoded exchange URLs or raw `fetch` calls to exchange endpoints).
4. Verify your changes before opening a pull request:

```bash
npm run typecheck
npm run build
npm run smoke
```

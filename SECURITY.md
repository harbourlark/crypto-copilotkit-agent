# Security Policy

## Scope

`crypto-copilotkit-agent` uses public read-only market data and dry-run order previews by default. It does not require exchange API keys or wallet private keys to run.

## API Key and Wallet Guidance

If you extend this starter with authenticated endpoints:

1. Restrict every exchange API key to strict IP whitelists.
2. Grant only the minimum permissions required for your copilot's actions, and never enable withdrawal permissions.
3. On Hyperliquid, use a dedicated Hyperliquid API wallet (agent wallet) instead of your primary wallet private key.
4. Keep all credentials in server-side environment variables and never expose them in React client bundles.

## Reporting a Vulnerability

Please open a private security advisory on GitHub or contact the maintainers via the repository issue tracker without publishing exploit details or secrets.

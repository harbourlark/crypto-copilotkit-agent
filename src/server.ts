import { readFileSync, realpathSync } from 'node:fs';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { fileURLToPath } from 'node:url';
import {
  CopilotRuntime,
  ExperimentalEmptyAdapter,
  OpenAIAdapter,
  copilotRuntimeNodeHttpEndpoint,
  type CopilotServiceAdapter,
} from '@copilotkit/runtime';
import type { Parameter } from '@copilotkit/shared';
import { cryptoActions } from './actions.js';
import { EXCHANGE_DESCRIPTORS } from './market.js';

export const COPILOTKIT_ENDPOINT = '/api/copilotkit';

export interface ServerOptions {
  serviceAdapter?: CopilotServiceAdapter;
  corsOrigin?: string;
}

export function createCryptoRuntime(): CopilotRuntime<Parameter[]> {
  return new CopilotRuntime({ actions: cryptoActions });
}

/** OpenAIAdapter when OPENAI_API_KEY is set, otherwise the empty adapter for local tool testing. */
export function createServiceAdapter(env: NodeJS.ProcessEnv = process.env): CopilotServiceAdapter {
  if (env.OPENAI_API_KEY) {
    return new OpenAIAdapter({ model: env.OPENAI_MODEL ?? 'gpt-4o-mini' });
  }
  return new ExperimentalEmptyAdapter();
}

function applyCors(res: ServerResponse, origin: string): void {
  res.setHeader('access-control-allow-origin', origin);
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  res.setHeader('access-control-allow-headers', 'content-type, authorization, x-copilotkit-runtime-client-gql-version');
}

function sendJson(res: ServerResponse, status: number, body: unknown, corsOrigin: string): void {
  applyCors(res, corsOrigin);
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function createCryptoCopilotServer(options: ServerOptions = {}): Server {
  const serviceAdapter = options.serviceAdapter ?? createServiceAdapter();
  const corsOrigin = options.corsOrigin ?? process.env.CORS_ORIGIN ?? '*';
  const handler = copilotRuntimeNodeHttpEndpoint({
    endpoint: COPILOTKIT_ENDPOINT,
    runtime: createCryptoRuntime(),
    serviceAdapter,
  });

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (req.method === 'OPTIONS') {
      applyCors(res, corsOrigin);
      res.writeHead(204);
      res.end();
      return;
    }
    if (path === '/health') {
      sendJson(res, 200, { ok: true, adapter: serviceAdapter.name ?? 'unknown', actions: cryptoActions.map((a) => a.name) }, corsOrigin);
      return;
    }
    if (path === '/api/exchanges') {
      sendJson(res, 200, EXCHANGE_DESCRIPTORS, corsOrigin);
      return;
    }
    if (path.startsWith(COPILOTKIT_ENDPOINT)) {
      applyCors(res, corsOrigin);
      Promise.resolve(handler(req, res)).catch((err: unknown) => {
        if (!res.headersSent) sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) }, corsOrigin);
      });
      return;
    }
    sendJson(res, 404, { error: 'Not found' }, corsOrigin);
  });
}

function readPackageVersion(): string {
  try {
    const pkgPath = new URL('../package.json', import.meta.url);
    const parsed = JSON.parse(readFileSync(pkgPath, 'utf8')) as { version?: string };
    return parsed.version ?? '0.0.0';
  } catch {
    return '0.0.0';
  }
}

export function printHelp(): void {
  console.log(`crypto-copilotkit-agent v${readPackageVersion()}

Usage:
  node dist/server.js [options]

Options:
  --port <number>   Port to listen on (default: PORT env var or 4000)
  --help, -h        Show this help message
  --version, -v     Print package version

Endpoints:
  POST /api/copilotkit   CopilotKit Runtime endpoint (7 crypto actions)
  GET  /api/exchanges    List all 10 supported Siebly exchange SDKs
  GET  /health           Health check and active adapter status
`);
}

function parseCliArgs(argv: readonly string[]): { port: number; exitCode?: number } {
  let port = Number(process.env.PORT ?? 4000);
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printHelp();
      return { port, exitCode: 0 };
    }
    if (arg === '--version' || arg === '-v') {
      console.log(readPackageVersion());
      return { port, exitCode: 0 };
    }
    if (arg === '--port' || arg === '-p') {
      const next = argv[i + 1];
      if (!next) {
        console.error('Missing value for --port');
        return { port, exitCode: 2 };
      }
      port = Number(next);
      i += 1;
      continue;
    }
    if (arg.startsWith('--port=')) {
      port = Number(arg.slice('--port='.length));
      continue;
    }
    console.error(`Unknown option: ${arg}. Run with --help for usage.`);
    return { port, exitCode: 2 };
  }
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`Invalid port: ${port}. Expected an integer between 0 and 65535.`);
    return { port, exitCode: 2 };
  }
  return { port };
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isMainModule()) {
  const parsed = parseCliArgs(process.argv.slice(2));
  if (parsed.exitCode !== undefined) {
    process.exit(parsed.exitCode);
  }
  const server = createCryptoCopilotServer();
  server.listen(parsed.port, () => {
    console.log('crypto-copilotkit-agent listening on http://localhost:' + parsed.port + COPILOTKIT_ENDPOINT);
  });
  const shutdown = (signal: string): void => {
    console.log(signal + ' received, closing server');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5_000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

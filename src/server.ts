import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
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

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

export function createCryptoCopilotServer(options: { serviceAdapter?: CopilotServiceAdapter } = {}): Server {
  const serviceAdapter = options.serviceAdapter ?? createServiceAdapter();
  const handler = copilotRuntimeNodeHttpEndpoint({
    endpoint: COPILOTKIT_ENDPOINT,
    runtime: createCryptoRuntime(),
    serviceAdapter,
  });

  return createServer((req: IncomingMessage, res: ServerResponse) => {
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;
    if (path === '/health') {
      sendJson(res, 200, { ok: true, adapter: serviceAdapter.name ?? 'unknown', actions: cryptoActions.map((a) => a.name) });
      return;
    }
    if (path === '/api/exchanges') {
      sendJson(res, 200, EXCHANGE_DESCRIPTORS);
      return;
    }
    if (path.startsWith(COPILOTKIT_ENDPOINT)) {
      Promise.resolve(handler(req, res)).catch((err: unknown) => {
        if (!res.headersSent) sendJson(res, 500, { error: err instanceof Error ? err.message : String(err) });
      });
      return;
    }
    sendJson(res, 404, { error: 'Not found' });
  });
}

function isMainModule(): boolean {
  const entry = process.argv[1];
  return entry !== undefined && import.meta.url === new URL('file://' + entry).href;
}

if (isMainModule()) {
  const port = Number(process.env.PORT ?? 4000);
  const server = createCryptoCopilotServer();
  server.listen(port, () => {
    console.log('crypto-copilotkit-agent listening on http://localhost:' + port + COPILOTKIT_ENDPOINT);
  });
  const shutdown = (signal: string): void => {
    console.log(signal + ' received, closing server');
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(1), 5_000).unref();
  };
  process.once('SIGINT', () => shutdown('SIGINT'));
  process.once('SIGTERM', () => shutdown('SIGTERM'));
}

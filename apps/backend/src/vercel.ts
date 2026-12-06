import type { IncomingMessage, ServerResponse } from 'node:http';
import { createConfiguredApp, type HttpRequestHandler } from './app.factory';

let cachedHandlerPromise: Promise<HttpRequestHandler> | null = null;

async function getServerlessHandler(): Promise<HttpRequestHandler> {
  if (!cachedHandlerPromise) {
    cachedHandlerPromise = (async () => {
      const app = await createConfiguredApp();
      await app.init();
      return app.getHttpAdapter().getInstance() as HttpRequestHandler;
    })().catch((err) => {
      cachedHandlerPromise = null;
      throw err;
    });
  }
  return cachedHandlerPromise;
}

export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const server = await getServerlessHandler();
  server(req, res);
}

import serverless from 'serverless-http';
import { createApp } from '../../server/app';

const app = createApp();
const expressHandler = serverless(app, {
  binary: ['image/*', 'application/pdf', 'application/octet-stream'],
});

interface NetlifyEvent {
  path?: string;
  rawPath?: string;
  [key: string]: unknown;
}

function normalizeEventPath(rawPath: string): string {
  const fnPrefix = '/.netlify/functions/api';
  if (!rawPath.startsWith(fnPrefix)) return rawPath;
  const rest = rawPath.slice(fnPrefix.length) || '/';
  if (
    rest.startsWith('/api/') ||
    rest === '/api' ||
    rest.startsWith('/uploads/')
  ) {
    return rest;
  }
  return `/api${rest.startsWith('/') ? rest : `/${rest}`}`;
}

export const handler = async (
  event: NetlifyEvent,
  context: Record<string, unknown>
) => {
  const normalizedEvent: NetlifyEvent = { ...event };
  if (typeof normalizedEvent.path === 'string') {
    normalizedEvent.path = normalizeEventPath(normalizedEvent.path);
  }
  if (typeof normalizedEvent.rawPath === 'string') {
    normalizedEvent.rawPath = normalizeEventPath(normalizedEvent.rawPath);
  }
  return expressHandler(normalizedEvent, context);
};

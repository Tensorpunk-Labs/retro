// packages/cli/src/viz/server.ts

import * as http from 'node:http';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as net from 'node:net';
import { parse } from '@retro/parser';
import { validateStructural } from '@retro/validator';
import { extractVizState } from './state.js';
import { generateDashboardHTML } from './page.js';
import type { VizState } from './state.js';

/**
 * Find a free port on localhost. If preferredPort is given and available, use it.
 */
async function findFreePort(preferred?: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.listen(preferred ?? 0, '127.0.0.1', () => {
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        const port = addr.port;
        server.close(() => resolve(port));
      } else {
        server.close(() => reject(new Error('Could not determine port')));
      }
    });
    server.on('error', () => {
      // Preferred port taken, find any free port
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const addr = fallback.address();
        if (addr && typeof addr === 'object') {
          const port = addr.port;
          fallback.close(() => resolve(port));
        } else {
          fallback.close(() => reject(new Error('Could not determine port')));
        }
      });
      fallback.on('error', reject);
    });
  });
}

export interface VizError {
  type: 'parse_error';
  errors: Array<{ message: string; line: number; column: number }>;
}

/**
 * Parse the .retro file and extract the current VizState.
 * Returns VizState on success, VizError on parse failure, or null on file read error.
 */
function getCurrentState(filePath: string): VizState | VizError | null {
  try {
    const source = fs.readFileSync(filePath, 'utf-8');
    const result = parse(source);
    if (!result.ok) {
      return {
        type: 'parse_error',
        errors: result.errors.map(e => ({ message: e.message, line: e.line, column: e.column })),
      };
    }
    const validation = validateStructural(result.program);
    return extractVizState(result.program, validation);
  } catch {
    return null;
  }
}

export interface VizServer {
  url: string;
  close: () => void;
}

/**
 * Start the viz server watching a .retro file.
 * Serves the dashboard HTML on GET / and pushes state via SSE on GET /state.
 */
export async function startVizServer(filePath: string, port?: number): Promise<VizServer> {
  const resolvedPath = path.resolve(filePath);
  const actualPort = await findFreePort(port ?? 52341);

  // Track SSE clients
  const clients = new Set<http.ServerResponse>();

  // Generate dashboard HTML once (it contains all JS/CSS inline)
  const dashboardHTML = generateDashboardHTML();

  // Get initial state
  let currentState: VizState | VizError | null = getCurrentState(resolvedPath);

  // Broadcast state or error to all SSE clients
  function broadcast(result: VizState | VizError | null): void {
    if (!result) return;
    const isError = 'type' in result && result.type === 'parse_error';
    const eventName = isError ? 'error' : 'state';
    const data = JSON.stringify(result);
    for (const res of clients) {
      try {
        res.write(`event: ${eventName}\ndata: ${data}\n\n`);
      } catch {
        clients.delete(res);
      }
    }
  }

  // HTTP server
  const server = http.createServer((req, res) => {
    if (req.url === '/' || req.url === '') {
      // Serve dashboard
      res.writeHead(200, {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
      });
      res.end(dashboardHTML);
    } else if (req.url === '/state') {
      // SSE endpoint
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        'Connection': 'keep-alive',
        'Access-Control-Allow-Origin': '*',
      });

      // Send current state immediately
      if (currentState) {
        const isError = 'type' in currentState && currentState.type === 'parse_error';
        const eventName = isError ? 'error' : 'state';
        res.write(`event: ${eventName}\ndata: ${JSON.stringify(currentState)}\n\n`);
      }

      clients.add(res);

      req.on('close', () => {
        clients.delete(res);
      });
    } else {
      res.writeHead(404);
      res.end('Not found');
    }
  });

  // File watcher with debounce
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  const watcher = fs.watch(resolvedPath, () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      const result = getCurrentState(resolvedPath);
      if (result) {
        currentState = result;
        broadcast(currentState);
      }
    }, 100);
  });

  // Start listening
  await new Promise<void>((resolve) => {
    server.listen(actualPort, '127.0.0.1', () => resolve());
  });

  const url = `http://localhost:${actualPort}`;

  return {
    url,
    close: () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      watcher.close();
      for (const res of clients) {
        try { res.end(); } catch { /* ignore */ }
      }
      clients.clear();
      server.close();
    },
  };
}

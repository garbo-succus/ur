import { once } from 'node:events';
import { WebSocketServer } from 'ws';
import '@automerge/subduction';
import { Repo } from '@automerge/automerge-repo';
import { SubductionBackend } from '@automerge/automerge-repo-subduction';
import {
  WebSocketNetworkAdapter,
  WebSocketListenerAdapter,
} from '@automerge/automerge-repo-subduction-network-websocket';
import { expect, test } from '@playwright/test';
import { build } from 'vite';
import wasm from 'vite-plugin-wasm';

test('two pages open the same project and edit the live game', async ({
  context,
  page,
}) => {
  const result = await build({
    configFile: false,
    plugins: [wasm()],
    define: { 'process.env.NODE_ENV': JSON.stringify('production') },
    build: {
      write: false,
      target: 'esnext',
      lib: { entry: 'e2e/client.ts', formats: ['es'] },
      rolldownOptions: { output: { codeSplitting: false } },
    },
  });
  const { output } = Array.isArray(result) ? result[0] : result;
  const html =
    '<output></output><button>Rename</button><a>Close</a><script type="module" src="/client.js"></script>';
  const errors: string[] = [];
  context.on('weberror', (error) => errors.push(String(error.error())));
  await context.route('**/*', (route) =>
    route.request().isNavigationRequest()
      ? route.fulfill({ contentType: 'text/html', body: html })
      : route.fulfill({ contentType: 'text/javascript', body: output[0].code }),
  );
  await page.goto('http://localhost/');
  await expect(page.locator('body')).toHaveText(
    'Error: Missing or invalid project URL.',
  );

  const server = new WebSocketServer({ host: '127.0.0.1', port: 0 });
  await once(server, 'listening');
  const address = server.address();
  if (typeof address === 'string') throw Error('Missing relay port');
  const host = '127.0.0.1:' + address.port;
  const relay = new SubductionBackend({
    network: [
      new WebSocketListenerAdapter(server, { audience: { serviceName: host } }),
    ],
  });
  const repo = new Repo({
    backend: new SubductionBackend({
      network: [new WebSocketNetworkAdapter('ws://' + host)],
    }),
  });
  await context.grantPermissions(['local-network-access'], {
    origin: 'http://localhost',
  });
  try {
    const game = await repo.create({
      '@patchwork': { type: 'probability1' },
      pieces: {},
      title: 'Original',
    });
    const project = await repo.create({
      docs: [{ name: 'probability.am', url: game.url }],
      plugin: { entry: 'index.html' },
    });
    for (const hint of [
      '',
      'https://example.org',
      'ws://example.org',
      'user@host',
      'host/#fragment',
      'host:99999',
    ]) {
      await page.goto(
        'http://localhost/invalid/' +
          encodeURIComponent(hint) +
          '#doc=' +
          project.documentId +
          '&sync=' +
          encodeURIComponent(hint),
      );
      await expect(page.locator('body')).toHaveText('Error: Invalid sync URL.');
    }
    const url =
      'http://localhost/plugin#doc=' +
      project.documentId +
      '&sync=ws://' +
      host;
    const other = await context.newPage();
    const opaque = 'a+b/c?x=1&y=2#test';
    await Promise.all([
      page.goto(url + '&delegation=' + encodeURIComponent(opaque)),
      other.goto(url),
    ]);
    await expect(page.locator('body')).toHaveAttribute(
      'data-delegation',
      opaque,
    );
    await expect(other).toHaveTitle('probability.am');
    await expect(other.locator('output')).toHaveText('Original');
    expect(
      await other.locator('body').getAttribute('data-delegation'),
    ).toBeNull();
    await page.getByRole('button').click();
    await expect(other.locator('output')).toHaveText('Updated');
    await other.getByText('Close').click();
    await expect(other.locator('output')).toHaveText('Closed');
    await other.goto(url.replace('/plugin#', '/empty#') + '&delegation=');
    await expect(other.locator('body')).toHaveAttribute('data-delegation', '');
    expect(errors).toEqual([]);
  } finally {
    for (const client of server.clients) client.terminate();
    server.close();
    await repo.shutdown();
    await relay.close();
  }
});

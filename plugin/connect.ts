import '@automerge/subduction';
import type { ImmutableString } from '@automerge/automerge';
import { Repo, isValidAutomergeUrl } from '@automerge/automerge-repo';
import { SubductionBackend } from '@automerge/automerge-repo-subduction';
import { WebSocketNetworkAdapter } from '@automerge/automerge-repo-subduction-network-websocket';

import {
  parseHashProps,
  type Game as Document,
  type Piece as Row,
} from '@probability-nz/sdk';
import type { Project } from './turns';

export type Game = Document<ImmutableString>;
export type Piece = Row<ImmutableString>;

export async function connect(signal: AbortSignal) {
  signal.throwIfAborted();
  const { doc, sync, delegation } = parseHashProps(location.hash);
  if (!isValidAutomergeUrl(doc)) throw Error('Missing or invalid project URL.');
  const network = sync.map((url) => new WebSocketNetworkAdapter(url));
  if (!network.length) throw Error('This plugin needs a sync server.');
  const repo = new Repo({ backend: new SubductionBackend({ network }) });
  try {
    const root = await repo.find<Project>(doc, { signal });
    const row = root
      .doc()
      ?.docs.find((d) => String(d.name) === 'probability.am');
    const target = String(row?.url);
    if (!isValidAutomergeUrl(target))
      throw Error('Missing or invalid probability.am');
    const game = await repo.find<Game>(target, { signal });
    signal.throwIfAborted();
    signal.addEventListener('abort', () => void repo.shutdown(), {
      once: true,
    });
    return { repo, root, game, delegation };
  } catch (error) {
    void repo.shutdown();
    throw error;
  }
}

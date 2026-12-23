import '@automerge/subduction';
import { Repo, isValidAutomergeUrl } from '@automerge/automerge-repo';
import { SubductionBackend } from '@automerge/automerge-repo-subduction';
import { WebSocketNetworkAdapter } from '@automerge/automerge-repo-subduction-network-websocket';

type Folder = { docs: { name: string; url: string }[] };

export async function connect<
  Game extends object,
  Project extends Folder = Folder,
>() {
  const params = new URLSearchParams(location.hash.slice(1));
  const url = 'automerge:' + params.get('doc');
  if (!isValidAutomergeUrl(url)) throw Error('Missing or invalid project URL.');
  const sync = params
    .getAll('sync')
    .map((hint) => (/^wss?:\/\//i.test(hint) ? hint : 'wss://' + hint));
  if (!sync.length) throw Error('This plugin needs a sync server.');
  const repo = new Repo({
    backend: new SubductionBackend({
      network: sync.map((server) => new WebSocketNetworkAdapter(server)),
    }),
  });
  const lifetime = new AbortController();
  const { signal } = lifetime;
  function close() {
    lifetime.abort();
    void repo.shutdown();
  }
  window.addEventListener(
    'pagehide',
    (event) => {
      if (!event.persisted) close();
    },
    { signal },
  );
  try {
    const root = await repo.find<Project>(url, { signal });
    const row = root
      .doc()
      ?.docs.find((entry) => String(entry.name) === 'probability.am');
    const target = String(row?.url);
    if (!isValidAutomergeUrl(target))
      throw Error('Missing or invalid probability.am');
    const game = await repo.find<Game>(target, { signal });
    return { repo, root, game, signal, sync };
  } catch (error) {
    close();
    throw error;
  }
}

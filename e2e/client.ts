import { connect } from '../plugin/connect';

try {
  const controller = new AbortController();
  const { game, root, delegation } = await connect(controller.signal);
  if (delegation !== undefined) document.body.dataset.delegation = delegation;
  const output = document.querySelector('output')!;
  function render() {
    output.textContent = game.doc()?.title;
  }
  document.querySelector('button')!.onclick = () =>
    void game.change((doc) => {
      doc.title = 'Updated';
    });
  document.querySelector('a')!.onclick = () => controller.abort();
  controller.signal.addEventListener('abort', () => {
    output.textContent = 'Closed';
  });
  document.title = root.doc()!.docs[0].name;
  game.on('change', render);
  render();
} catch (error) {
  document.body.textContent = String(error);
}

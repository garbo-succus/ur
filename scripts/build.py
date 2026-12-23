"""Build the current working tree's portable Play ZIP (never reads Git HEAD)."""
from pathlib import Path
import hashlib
import json
import subprocess
import zipfile

root = Path(__file__).resolve().parent.parent
manifest_path = root / 'release.json'
manifest = json.loads(manifest_path.read_text())
game = manifest.get('game') if isinstance(manifest, dict) else None
if (
    not isinstance(manifest, dict)
    or not isinstance(game, dict)
    or manifest.get('@patchwork') != {'type': 'probability-release'}
    or type(manifest.get('version')) is not int
    or manifest.get('version') != 2
    or game.get('@patchwork') != {'type': 'probability0'}
    or 'formatVersion' in game
    or '@probability' in manifest
    or '@probability' in game
):
    raise ValueError(
        'release.json must use the current Play release v2 / probability0 '
        'markers, without legacy @probability schema declarations.'
    )
for item in manifest['files']:
    data = (root / item['path']).read_bytes()
    item['bytes'] = len(data)
    item['sha256'] = hashlib.sha256(data).hexdigest()
manifest_path.write_text(json.dumps(manifest, indent=2) + '\n')
output = root / 'dist' / 'mod.zip'
output.parent.mkdir(exist_ok=True)
subprocess.run(['node', 'scripts/plugin.mjs'], cwd=root, check=True)
entry = 'index.html'
sdk = root / 'node_modules/@probability-nz/sdk'
plugin_files = {
    entry: ('text/html', (output.parent / entry).read_bytes()),
    'sdk/LICENSE': ('text/plain', (sdk / 'LICENSE').read_bytes()),
    'sdk/NOTICE.md': ('text/markdown', (sdk / 'NOTICE.md').read_bytes()),
}
manifest['plugin'] = {'entry': entry}
package = json.loads((root / 'package.json').read_text())
package.pop('devDependencies', None)
package.pop('scripts', None)
package.pop('packageManager', None)
paths = ['catalog.json'] + [item['path'] for item in manifest['files']]
paths += [name for name in ['README.md', 'LICENSE.md'] if (root / name).is_file()]
for path, (media_type, data) in plugin_files.items():
    manifest['files'].append({
        'path': path,
        'mediaType': media_type,
        'bytes': len(data),
        'sha256': hashlib.sha256(data).hexdigest(),
    })
with zipfile.ZipFile(output, 'w', zipfile.ZIP_DEFLATED) as archive:
    archive.writestr('package.json', json.dumps(package, indent=2) + '\n')
    archive.writestr('release.json', json.dumps(manifest, indent=2) + '\n')
    for path, (_, data) in plugin_files.items():
        archive.writestr(path, data)
    for name in sorted(set(paths)):
        archive.write(root / name, name)
print(output)

import path from 'node:path';
import {spawnSync} from 'node:child_process';


export function readOxipngConfig() {
  const root = process.cwd();
  const manifest = path.join(root, 'rust/oxipng-wasm/Cargo.toml');
  const result = spawnSync(
      'cargo',
      [
        'metadata',
        '--format-version',
        '1',
        '--manifest-path',
        manifest,
        '--locked',
      ],
      {cwd: root, encoding: 'utf8'});

  if (result.status !== 0) {
    throw new Error(
        result.stderr?.trim()
          || 'Could not read oxipng metadata from Cargo');
  }

  const metadata = JSON.parse(result.stdout);
  const packageInfo = metadata.packages.find(
      packageInfo => packageInfo.name === 'oxipng');
  if (!packageInfo?.version) {
    throw new Error('Cargo metadata did not contain the oxipng package');
  }

  const wasmFilename =
      `oxipng-v${packageInfo.version}.wasm`;
  return {
    version: packageInfo.version,
    wasmFilename,
    wasmUrl: `./wasm/${wasmFilename}`,
  };
}

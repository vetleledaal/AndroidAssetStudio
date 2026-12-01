import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  unlinkSync,
} from 'node:fs';
import {spawnSync} from 'node:child_process';
import path from 'node:path';
import {readOxipngConfig} from './oxipng-config.mjs';

const root = process.cwd();
const manifest = path.join(root, 'rust/oxipng-wasm/Cargo.toml');
const config = readOxipngConfig();
const source = path.join(
    root,
    'rust/oxipng-wasm/target/wasm32-unknown-unknown/release/android_asset_studio_oxipng.wasm');
const destinationDir = path.join(root, 'app/public/wasm');
const destination = path.join(destinationDir, config.wasmFilename);

mkdirSync(destinationDir, {recursive: true});

const installedTargets = spawnSync(
    'rustup',
    ['target', 'list', '--installed'],
    {cwd: root, encoding: 'utf8'});
if (installedTargets.status === 0
    && !installedTargets.stdout
        .split(/\r?\n/)
        .includes('wasm32-unknown-unknown')) {
  const targetResult = spawnSync(
      'rustup',
      ['target', 'add', 'wasm32-unknown-unknown'],
      {cwd: root, stdio: 'inherit'});
  if (targetResult.status !== 0) {
    process.exit(targetResult.status ?? 1);
  }
}

const result = spawnSync(
    'cargo',
    [
      'build',
      '--manifest-path',
      manifest,
      '--release',
      '--target',
      'wasm32-unknown-unknown',
      '--locked',
    ],
    {cwd: root, stdio: 'inherit'});

if (result.status !== 0) {
  process.exit(result.status ?? 1);
}

if (!existsSync(source)) {
  console.error('oxipng WASM build completed without producing the expected binary');
  process.exit(1);
}

for (const entry of readdirSync(destinationDir)) {
  if (entry.endsWith('.wasm') && entry !== config.wasmFilename) {
    unlinkSync(path.join(destinationDir, entry));
  }
}

copyFileSync(source, destination);

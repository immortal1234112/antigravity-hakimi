import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const projectRoot = path.resolve(__dirname, '..');
const gameRoot = path.resolve(projectRoot, '小游戏');
const gameDist = path.join(gameRoot, 'dist');
const targetDist = path.resolve(projectRoot, 'dist', 'minigame');

function runNpm(args, cwd) {
  const result =
    process.platform === 'win32'
      ? spawnSync('cmd.exe', ['/d', '/s', '/c', 'npm.cmd', ...args], {
          cwd,
          stdio: 'inherit',
        })
      : spawnSync('npm', args, {
          cwd,
          stdio: 'inherit',
        });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

if (!fs.existsSync(gameRoot)) {
  console.error(`[build-minigame] Directory not found: ${gameRoot}`);
  process.exit(1);
}

const gameNodeModules = path.join(gameRoot, 'node_modules');
if (!fs.existsSync(gameNodeModules)) {
  console.log('[build-minigame] Installing mini-game dependencies...');
  runNpm(['install'], gameRoot);
}

console.log('[build-minigame] Building mini-game...');
runNpm(['run', 'build'], gameRoot);

if (!fs.existsSync(path.join(gameDist, 'index.html'))) {
  console.error(`[build-minigame] Missing built index.html in ${gameDist}`);
  process.exit(1);
}

fs.rmSync(targetDist, { recursive: true, force: true });
fs.mkdirSync(path.dirname(targetDist), { recursive: true });
fs.cpSync(gameDist, targetDist, { recursive: true });

console.log(`[build-minigame] Synced ${gameDist} -> ${targetDist}`);

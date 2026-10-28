import { mkdir, readFile, writeFile, access } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (process.platform !== 'darwin') {
  console.error('horizon-nudge 僅支援 macOS。');
  process.exit(1);
}

const root = fileURLToPath(new URL('../', import.meta.url));
const source = `${root}native/MouseHelper.swift`;
const directory = `${root}native/bin`;
const binary = `${directory}/horizon-mouse`;
const stamp = `${directory}/source.sha256`;
const hash = createHash('sha256').update(await readFile(source)).update(process.arch).digest('hex');
try {
  await access(binary);
  if ((await readFile(stamp, 'utf8')) === hash) process.exit(0);
} catch {}

await mkdir(directory, { recursive: true });
await mkdir(`${root}native/.build`, { recursive: true });
try {
  execFileSync('/usr/bin/xcrun', ['swiftc', source, '-O', '-module-cache-path', `${root}native/.build`, '-o', binary], { stdio: 'inherit' });
  await writeFile(stamp, hash);
} catch {
  console.error('無法編譯 Mac 輔助程式。請先安裝 Xcode Command Line Tools：xcode-select --install');
  process.exit(1);
}

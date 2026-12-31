#!/usr/bin/env node

import { createElement } from 'react';
import { render } from 'ink';
import { App } from './ui/App.js';
import { Command, InvalidArgumentError } from 'commander';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

function integer(min: number, max: number) {
  return (value: string) => {
    const n = Number(value);
    if (!Number.isInteger(n) || n < min || n > max) {
      throw new InvalidArgumentError(`請輸入 ${min}–${max} 的整數。`);
    }
    return n;
  };
}

const program = new Command();

program
  .name('horizon-nudge')
  .description('horizon-nudge 終端操作介面')
  .version(version)
  .option('-i, --interval <seconds>', '移動間隔與最少閒置時間（5–3600 秒）', integer(5, 3600), 60)
  .option('--distance <points>', '水平移動距離（1–100 點）', integer(1, 100), 12)
  .option('--hold <ms>', '停留時間（50–2000 毫秒）', integer(50, 2000), 500)
  .action(async (options: { interval: number; distance: number; hold: number }) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      console.error('請在互動式終端機執行此 TUI。');
      process.exitCode = 1;
      return;
    }
    await render(createElement(App, options), { exitOnCtrlC: false }).waitUntilExit();
  });

await program.parseAsync();

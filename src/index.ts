#!/usr/bin/env node

import { createElement } from 'react';
import { render } from 'ink';
import { App } from './ui/App.js';
import { Command, InvalidArgumentError } from 'commander';
import { readFileSync } from 'node:fs';

const { version } = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as { version: string };

const program = new Command();

program
  .name('horizon-nudge')
  .description('horizon-nudge 終端操作介面')
  .version(version)
  .option('-i, --interval <seconds>', '移動間隔與最少閒置時間（5–3600 秒）', value => {
    const seconds = Number(value);
    if (!Number.isInteger(seconds) || seconds < 5 || seconds > 3600) {
      throw new InvalidArgumentError('請輸入 5–3600 秒的整數。');
    }
    return seconds;
  }, 60)
  .action(async (options: { interval: number }) => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) {
      console.error('請在互動式終端機執行此 TUI。');
      process.exitCode = 1;
      return;
    }
    await render(createElement(App, { interval: options.interval }), { exitOnCtrlC: false }).waitUntilExit();
  });

await program.parseAsync();

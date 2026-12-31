import { useEffect, useState } from 'react';
import { Box, Text, useApp, useInput } from 'ink';
import { KeepAwake, moveMouse } from '../keep-awake.js';
import type { Snapshot } from '../keep-awake.js';

export function App({ interval, distance, hold }: { interval: number; distance: number; hold: number }) {
  const { exit } = useApp();
  const [state, setState] = useState<Snapshot>({ running: false, count: 0, message: '按空白鍵開始，然後切換到 Horizon 遠端桌面。', remaining: 0, lastMoved: null, error: false });
  const [service] = useState(() => new KeepAwake(interval, setState, (idle, signal) => moveMouse(idle, signal, distance, hold)));

  const quit = () => {
    service.stop();
    exit();
  };

  useInput((input, key) => {
    if (input.toLowerCase() === 'q' || (key.ctrl && input === 'c')) {
      quit();
    } else if (input === ' ' && !key.ctrl && !key.meta) {
      if (service.snapshot.running) service.stop();
      else service.start();
    }
  });

  useEffect(() => {
    const shutdown = () => { service.stop(); exit(); };
    process.once('SIGTERM', shutdown);
    process.once('SIGHUP', shutdown);
    process.once('SIGINT', shutdown);
    process.stdin.once('end', shutdown);
    return () => {
      service.stop();
      process.removeListener('SIGTERM', shutdown);
      process.removeListener('SIGHUP', shutdown);
      process.removeListener('SIGINT', shutdown);
      process.stdin.removeListener('end', shutdown);
    };
  }, [service, exit]);

  return (
    <Box flexDirection="column" borderStyle="round" borderColor="cyan" paddingX={2} paddingY={1}>
      <Text bold color="cyan">horizon-nudge</Text>
      <Text dimColor>Mac 滑鼠微幅移動 · 僅限 Horizon 前景視窗</Text>
      <Box marginTop={1} flexDirection="column">
        <Text>狀態：<Text color={state.running ? 'green' : 'yellow'}>{state.running ? '已啟用' : '已暫停'}</Text></Text>
        <Text>移動間隔／最少閒置：{interval} 秒</Text>
        <Text>移動 {distance} 點，停留 {hold} 毫秒</Text>
        <Text>下次檢查：{state.running ? (state.remaining > 0 ? `${state.remaining} 秒` : '等待符合移動條件') : '—'}</Text>
        <Text>已送出：{state.count} 次　上次：{state.lastMoved ?? '—'}</Text>
      </Box>
      <Box marginTop={1} flexDirection="column">
        <Text color={state.error ? 'red' : 'cyan'}>{state.message}</Text>
        <Text dimColor>開始後切換到 Horizon，將游標留在遠端桌面內容區域。</Text>
        <Text dimColor>切回此終端機後可暫停。送出次數不代表遠端已接收。</Text>
      </Box>
      <Box marginTop={1}>
        <Text>[Space] {state.running ? '暫停' : '開始／繼續'}　[Q / Ctrl+C] 離開</Text>
      </Box>
    </Box>
  );
}

import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export interface MouseResult {
  status: 'permission' | 'waiting' | 'active' | 'ready' | 'error' | 'moved';
  message: string;
  app: string;
  moved: boolean;
}

export type MoveMouse = (idleSeconds: number, signal: AbortSignal) => Promise<MouseResult>;

export const moveMouse = (idleSeconds: number, signal: AbortSignal, distance = 12, hold = 500) => new Promise<MouseResult>((resolve, reject) => {
  if (process.platform !== 'darwin') {
    reject(new Error('此功能僅支援 macOS。'));
    return;
  }
  const binary = fileURLToPath(new URL('../native/bin/horizon-mouse', import.meta.url));
  execFile(binary, ['--move', String(idleSeconds), String(distance), String(hold)], { signal, timeout: 5000, maxBuffer: 16_384 }, (error, stdout) => {
    if (error) {
      reject(new Error(error.code === 'ENOENT' ? '找不到 Mac 輔助程式，請執行 npm run native:build。' : error.message));
      return;
    }
    try {
      const result: unknown = JSON.parse(stdout);
      if (!result || typeof result !== 'object' || !('status' in result) ||
          !['permission', 'waiting', 'active', 'ready', 'error', 'moved'].includes(String(result.status)) ||
          !('message' in result) || typeof result.message !== 'string' ||
          !('app' in result) || typeof result.app !== 'string' ||
          !('moved' in result) || typeof result.moved !== 'boolean') {
        throw new Error('Mac 輔助程式回傳無效資料。');
      }
      resolve(result as MouseResult);
    } catch (error) { reject(error); }
  });
});

export interface Snapshot {
  running: boolean;
  count: number;
  message: string;
  remaining: number;
  lastMoved: string | null;
  error: boolean;
}

export class KeepAwake {
  private timer: ReturnType<typeof setInterval> | undefined;
  private pending: AbortController | undefined;
  private generation = 0;
  private nextMove = 0;
  private state: Snapshot = { running: false, count: 0, message: '按空白鍵開始，然後切換到 Horizon 遠端桌面。', remaining: 0, lastMoved: null, error: false };

  constructor(private readonly interval: number, private readonly publish: (state: Snapshot) => void, private readonly move: MoveMouse = moveMouse) {
    if (!Number.isInteger(interval) || interval < 5 || interval > 3600) throw new Error('間隔須為 5–3600 秒的整數。');
  }

  get snapshot(): Snapshot { return { ...this.state }; }

  start(): void {
    if (this.state.running) return;
    this.generation++;
    this.nextMove = Date.now() + this.interval * 1000;
    this.update({ running: true, error: false, remaining: this.interval, message: '已開始；請切換到 Horizon 並將游標留在遠端桌面。' });
    this.timer = setInterval(() => { void this.tick(); }, 1000);
  }

  stop(message = '已暫停，不再送出滑鼠事件。'): void {
    this.generation++;
    clearInterval(this.timer);
    this.timer = undefined;
    this.pending?.abort();
    this.pending = undefined;
    this.update({ running: false, remaining: 0, message });
  }

  private update(changes: Partial<Snapshot>): void {
    this.state = { ...this.state, ...changes };
    this.publish(this.snapshot);
  }

  private async tick(): Promise<void> {
    if (!this.state.running || this.pending) return;
    const remaining = Math.max(0, Math.ceil((this.nextMove - Date.now()) / 1000));
    this.update({ remaining });
    if (remaining > 0) return;
    const generation = this.generation;
    const controller = new AbortController();
    this.pending = controller;
    try {
      const result = await this.move(this.interval, controller.signal);
      if (generation !== this.generation) return;
      if (result.status === 'permission' || result.status === 'error') {
        this.stop(result.message);
        this.update({ error: true });
      } else if (result.moved) {
        this.nextMove = Date.now() + this.interval * 1000;
        this.update({ count: this.state.count + 1, lastMoved: new Date().toLocaleTimeString(), remaining: this.interval, message: result.message });
      } else {
        this.update({ message: result.message });
      }
    } catch (error) {
      if (generation !== this.generation) return;
      this.stop(error instanceof Error ? error.message : String(error));
      this.update({ error: true });
    } finally {
      if (this.pending === controller) this.pending = undefined;
    }
  }
}

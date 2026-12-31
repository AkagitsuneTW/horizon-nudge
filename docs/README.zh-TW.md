# horizon-nudge

- [English](../README.md)
- **🇹🇼 繁體中文**

在 Mac 上透過原生滑鼠事件維持 Horizon 遠端桌面活動的工具。
使用 Node.js、TypeScript、React、Ink 與 Commander；Swift 輔助程式呼叫 macOS Core Graphics API。
所有程式都在 Mac 執行，遠端 Windows 不需安裝程式。

> 這是個人實驗專案，使用時可能遇到程式錯誤或不符合預期的結果。
> 如果發現問題，歡迎到 [GitHub Issues](https://github.com/AkagitsuneTW/horizon-nudge/issues) 回報，並附上重現步驟、預期行為與實際結果。

需要 macOS、Node.js 22.12.0 以上、互動式終端機及 Xcode Command Line Tools。
若尚未安裝編譯工具，先執行 `xcode-select --install`。

```bash
npm install
npm run dev
```

首次執行會自動編譯原生輔助程式；原始碼未變更時會重用已編譯的程式。

## 安裝或更新全域 CLI

切換到要安裝的分支後，在專案目錄執行以下指令。更新時也使用相同步驟。

```bash
npm install
npm pack
npm install -g ./horizon-nudge-0.1.0.tgz
horizon-nudge --help
```

`npm pack` 會先執行 `npm run build`，再將編譯後的 CLI 和 Swift 輔助程式打包。如果套件版本已變更，請使用 `npm pack` 輸出的檔名。

安裝後可在任意目錄執行 `horizon-nudge`。若要指定參數，可執行 `horizon-nudge --interval 60 --distance 12 --hold 500`。

## 使用方式

1. 啟動時預設暫停，按空白鍵開始。
2. 切換到 Horizon 遠端桌面，把游標留在遠端桌面內容區域。
3. 預設每 60 秒嘗試移動游標 12 個座標點，分 4 段移動，抵達後停留約 500 毫秒再分段返回。
4. 需要暫停時，切回 TUI 按空白鍵；按 `q` 或 `Ctrl+C` 離開。

自訂間隔（5–3600 秒）、距離（1–100 點）與停留時間（50–2000 毫秒）：

```bash
npm run dev -- --interval 60 --distance 12 --hold 500
```

只有以下條件皆成立才會送出事件：

- Horizon Client 或 Horizon Protocol 位於前景。
- 游標位於 Horizon 視窗內，避開標題列與邊界，且沒有其他視窗遮擋游標。
- Mac 最近沒有鍵盤、滑鼠或捲動活動，閒置時間至少達到設定間隔。
- 沒有按住滑鼠按鈕、鍵盤按鍵或修飾鍵，且 Mac 未鎖定。

不符合條件時每秒重新檢查，不會自動搶回焦點。暫停會停止排程並中止進行中的輔助程序，繼續時重新倒數。
每段移動後都會檢查 Mac 游標位置。若位置不符、偵測到其他操作或前景視窗改變，會停止本次移動，游標可能留在途中。

## Mac 權限

首次嘗試移動時會檢查「輔助使用」權限，缺少權限會提示並自動暫停。
到「系統設定 → 隱私權與安全性 → 輔助使用」，授權啟動此工具的終端機，或依系統顯示授權 `horizon-mouse`。
需要手動加入輔助程式時，從專案目錄執行的版本位於 `native/bin/horizon-mouse`。全域安裝的版本可執行 `npm root -g` 查詢套件目錄，再開啟該目錄下的 `horizon-nudge/native/bin/horizon-mouse`。
授權後重新開啟終端機／工具，再按空白鍵開始。原生程式重新編譯後，可能需要重新授權。

只檢查權限、前景與游標條件，不移動滑鼠也不觸發權限提示：

```bash
npm run doctor
```

## 限制與實測

TUI 的「已送出」表示 Mac 已呼叫事件 API，不代表 Horizon 或遠端 Windows 已接收。
請在正常遠端工作階段實測超過原本的閒置時間；此工具無法確認或解除遠端鎖定，也無法保證避開 Horizon 的強制工作階段逾時。
Horizon 連線清單和遠端桌面可能使用同一應用程式，工具不能辨識視窗內容，因此請確實停留在已連線的遠端桌面。
此工具不隱藏輸入行為；使用時應符合公司允許的遠端連線方式。

## 開發與驗證

```bash
npm run typecheck
npm test
npm run build
npm start
npm run dev -- --help
```

- `src/index.ts`：Commander 入口與 Ink 啟動。
- `src/ui/App.tsx`：介面與快捷鍵。
- `src/keep-awake.ts`：排程、取消、錯誤處理與子程序管理。
- `native/MouseHelper.swift`：權限、前景、閒置與游標檢查，以及滑鼠事件。
- `scripts/build-native.mjs`：原生編譯與快取。
- `tests/keep-awake.test.ts`：排程與停止行為測試，不會實際移動滑鼠。

`native/bin/` 與 `native/.build/` 是本機產物，不提交 Git。編譯後以 `npm start -- --interval 60` 執行。

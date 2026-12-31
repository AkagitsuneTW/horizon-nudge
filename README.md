# horizon-nudge

[![Platform: macOS](https://img.shields.io/badge/platform-macOS-555555?logo=apple)](#macos-permissions)
[![Node.js: 22.12.0 or later](https://img.shields.io/badge/Node.js-%3E%3D22.12.0-339933?logo=nodedotjs&logoColor=white)](#install-or-update-the-global-cli)
[![Report a GitHub issue](https://img.shields.io/badge/GitHub-report%20an%20issue-181717?logo=github)](https://github.com/AkagitsuneTW/horizon-nudge/issues)

- **English**
- [🇹🇼 繁體中文](docs/README.zh-TW.md)

Keep a Horizon remote desktop active by sending native mouse events from your Mac. The CLI uses Node.js, TypeScript, React, Ink, and Commander. A Swift helper calls the macOS Core Graphics API. Everything runs on the Mac, so the remote Windows machine requires no installation.

> This is a personal experiment. You may encounter bugs or unexpected behavior.
> If you find a problem, please report it on [GitHub Issues](https://github.com/AkagitsuneTW/horizon-nudge/issues) and include the steps to reproduce it, what you expected, and what happened.

You’ll need macOS, Node.js 22.12.0 or later, an interactive terminal, and Xcode Command Line Tools. If the tools are missing, run `xcode-select --install`.

```bash
npm install
npm run dev
```

The first run builds the native helper. Subsequent runs reuse the build while the helper source stays unchanged.

## Install or update the global CLI

Switch to the branch you want to install and run these commands from the project directory. Use the same steps to update an existing installation.

```bash
npm install
npm pack
npm install -g ./horizon-nudge-0.1.0.tgz
horizon-nudge --help
```

`npm pack` runs `npm run build` and packages the compiled CLI and Swift helper. If the package version changes, use the filename printed by `npm pack`.

After installation, run `horizon-nudge` from any directory. To customize its behavior, run `horizon-nudge --interval 60 --distance 12 --hold 500`.

## Usage

1. The tool starts paused. Press Space to start.
2. Switch to your Horizon remote desktop and keep the pointer inside the desktop area.
3. By default, the tool attempts a 12-point move every 60 seconds. It moves in four steps, holds for about 500 milliseconds, and returns in steps.
4. To pause, switch back to the terminal interface and press Space. Press `q` or `Ctrl+C` to quit.

You can set the interval (5–3,600 seconds), distance (1–100 points), and hold time (50–2,000 milliseconds).

```bash
npm run dev -- --interval 60 --distance 12 --hold 500
```

The tool sends mouse events only when all of these conditions are met.

- Horizon Client or Horizon Protocol is the foreground app.
- The pointer is inside the Horizon window, clear of the title bar and edges, and the window is unobstructed at the pointer.
- The Mac has had no keyboard, mouse, or scroll activity for at least the configured interval.
- The Mac is unlocked and all mouse buttons, keys, and modifier keys are released.

If any condition fails, the tool checks again every second without changing focus. Pausing stops the timer and cancels any helper process in progress. Resuming restarts the countdown.

The tool checks the pointer position after each step. If the pointer moves unexpectedly, other input is detected, or the foreground window changes, it stops the current movement and may leave the pointer partway along its path.

## macOS permissions

The helper checks for Accessibility permission on the first move attempt. If permission is missing, the tool prompts you and pauses.

Open **System Settings → Privacy & Security → Accessibility**. Grant access to the terminal app you use to launch the tool, or to `horizon-mouse` if macOS lists it. For a local build, the helper is at `native/bin/horizon-mouse`. For a global installation, run `npm root -g` to find the global package directory. The helper is at `horizon-nudge/native/bin/horizon-mouse` inside that directory.

After granting access, restart the terminal or tool and press Space to start. Rebuilding the helper may require granting access again.

The diagnostic command checks permissions, the foreground app, and the pointer location without moving the pointer or prompting for permission.

```bash
npm run doctor
```

## Limitations and testing

The terminal interface counts events posted through the macOS API. Delivery to Horizon or the remote Windows machine is unverified.

Test in a normal remote desktop session for longer than the usual idle timeout. The tool cannot detect or clear a remote lock, and Horizon session timeouts can still apply.

The Horizon connection list and the remote desktop may share the same app. Keep the pointer over the connected desktop because the tool cannot distinguish the contents of those windows.

The tool sends visible mouse input. Follow your organization’s remote access policies when using it.

## Development and verification

```bash
npm run typecheck
npm test
npm run build
npm start
npm run dev -- --help
```

- `src/index.ts` defines the Commander CLI and starts Ink.
- `src/ui/App.tsx` implements the terminal interface and keyboard shortcuts.
- `src/keep-awake.ts` handles scheduling, cancellation, errors, and the helper process.
- `native/MouseHelper.swift` checks permissions, focus, idle time, and pointer location, then sends mouse events.
- `scripts/build-native.mjs` builds and caches the native helper.
- `tests/keep-awake.test.ts` tests scheduling and stopping without moving the pointer.

Git ignores the local build outputs in `native/bin/` and `native/.build/`. After building, run the CLI with `npm start -- --interval 60`.

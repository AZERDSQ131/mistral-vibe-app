# Mistral Vibe — Agent Guide

## Stack
- **Tauri v2** + **Vite 6** + vanilla HTML/CSS/JS (no framework, ~940 lines in `src/main.js`)
- Rust backend (`src-tauri/src/lib.rs`) only registers `tauri-plugin-shell` + `tauri-plugin-dialog` and a stub `greet` command

## Tools
- `npx tauri dev` — dev mode (Vite on `:1420`, Rust hot-reload)
- `npx tauri build` — `.app` at `src-tauri/target/release/bundle/macos/Mistral Vibe.app`, DMG alongside it (may fail without signing identity but `.app` still works)
- `npm run build` — Vite build only (no Tauri bundling)

## Data model (v3) — localStorage key `mistral-vibe-v3`
```
{ conversations: Chat[], folders: Folder[], activeChatId: string }
Folder: { id, name, path, chats: Chat[] }       // path = macOS directory chosen via native dialog
Chat:   { id, name, messages: Message[], projectPath?, createdAt }
```
- `+ Nouveau chat` → `createConversation()` — always goes to **Conversations** section
- `+ Nouveau projet` → opens native macOS directory picker → creates **Folder** in **Projets**
- `Work in Project` button (shown only for conversations) → moves chat into a project folder

## Architecture notes
- **`!cmd` execution**: `Command.create("bash", ["-c", cmd], { cwd: getCommandCwd(chat) }).execute()` — `cwd` is the project folder path when the active chat belongs to a folder. Input border turns green (`var(--success)`) when `!` is detected.
- **`@mention` file autocomplete**: first `@` triggers `find $HOME -maxdepth 2 -type f 2>/dev/null` (or `find <projectRoot>` for project chats). Results cached. Dropdown positioned inside `#input-area` with `position: absolute; bottom: 100%`.
- **Input history**: `ArrowUp` on first line only → cycles through `inputHistory[]` (in-memory array). Saves draft text before navigating. `ArrowDown` restores draft.
- **Slash commands**: `/clear` (clear chat), `/help` (show help message)
- **Auto-scroll lock**: scrolling up in the chat pauses auto-follow; scrolling to the bottom re-enables.
- **Rename**: double-click on any chat in sidebar → inline `<input>` replaces name span; blur or Enter to save, Escape to cancel.

## Tauri-specific quirks
- `window.prompt()`, `alert()`, `confirm()` are **blocked** by Tauri v2 — use `@tauri-apps/plugin-dialog` (`open({ directory: true })`) for native dialogs
- Shell execution permission is scoped to `bash` only (see `src-tauri/capabilities/default.json`)
- `"csp": null` in tauri.conf.json — no CSP restrictions
- Vite config ignores `src-tauri/**` from file watching

## Conventions
- French UI labels throughout
- Dark theme, CSS variables in `:root`, orange accent `#f59e0b`
- No tests, no lint config, no typechecking — pure JS
- v2→v3 migration runs on load (checks `mistral-vibe-v2` key in localStorage)

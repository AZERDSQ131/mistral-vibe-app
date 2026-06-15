# Mistral Vibe

**Desktop coding assistant** — chat interface for Mistral Vibe, built with Tauri v2.

> 🚧 **Work in progress** — features evolve rapidly.

## Features

- Free chats and project-folder-linked chats
- Bash command execution (`!cmd`) with project folder as working directory
- File mentions (`@file`) with autocomplete
- Message history (up/down arrows)
- Slash commands (`/clear`, `/help`)
- Double-click to rename a chat
- Auto-scroll with scroll lock
- Local persistence via `localStorage`

## Stack

- [Tauri v2](https://v2.tauri.app) + [Vite 6](https://vitejs.dev)
- Vanilla HTML/CSS/JS (no frontend framework)
- Rust (`tauri-plugin-shell`, `tauri-plugin-dialog`)
- Targets macOS 12.0+

## Getting started

```bash
npm install
npx tauri dev
```

## Build

```bash
npx tauri build
```

The `.app` is at `src-tauri/target/release/bundle/macos/`.

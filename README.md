# Mistral Vibe

**Assistant de codage desktop** — interface de chat pour Mistral Vibe, construite avec Tauri v2.

> 🚧 **En cours de développement** — les fonctionnalités évoluent rapidement.

## Fonctionnalités

- Chats libres et chats liés à un dossier projet
- Exécution de commandes bash (`!cmd`) avec le dossier projet comme répertoire de travail
- Mention de fichiers (`@fichier`) avec autocomplete
- Historique des messages (flèches haut/bas)
- Commandes slash (`/clear`, `/help`)
- Renommer un chat par double-clic
- Scroll automatique / verrouillage
- Persistance locale via `localStorage`

## Stack

- [Tauri v2](https://v2.tauri.app) + [Vite 6](https://vitejs.dev)
- Vanilla HTML/CSS/JS (aucun framework frontend)
- Rust (`tauri-plugin-shell`, `tauri-plugin-dialog`)
- Cible macOS 12.0+

## Démarrer

```bash
npm install
npx tauri dev
```

## Build

```bash
npx tauri build
```

Le `.app` se trouve dans `src-tauri/target/release/bundle/macos/`.

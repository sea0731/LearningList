# Learning guide — how this app is built

For someone who knows Flutter but hasn't used Tauri, React or Rust before.

## 1. The big picture

A Tauri app is **two programs in one window**:

| Part | Language | Where | Flutter equivalent |
|---|---|---|---|
| **UI**: what you see | React + TypeScript | `src/` | Your widgets in `lib/` |
| **Backend**: files, keys, internet | Rust | `src-tauri/` | Platform code (Kotlin in `android/`) |
| **The bridge between them** | `invoke("command")` | | Platform channels / `MethodChannel` |

The UI runs inside Windows' built-in browser engine (WebView2), so it is basically a web page.
Anything a web page isn't allowed to do, like reading Credential Manager or calling Gemini with a
secret key, it asks Rust to do.

## 2. How the app starts, file by file

```
index.html                    ← the one HTML page; has <div id="root">
 └─ src/main.tsx              ← like Flutter's main(): runApp(...)
     └─ src/app/router.tsx    ← creates the router (like GoRouter(...))
         └─ src/app/routes.tsx   ← list of pages (like a list of GoRoutes)
             └─ src/features/…/SomePage.tsx   ← a page (like a Widget)
                 └─ src/lib/….ts              ← typed wrapper: invoke("command")
                      ╎ bridge
                 src-tauri/src/commands/      ← #[tauri::command] fn …
                 src-tauri/src/lib.rs         ← registers commands + plugins
                 src-tauri/src/main.rs        ← Rust's main(), calls lib.rs
```

Things to know while reading the code:

- A **component** is a function that returns UI (like a `Widget`'s `build`).
- **Hooks** are functions starting with `use`:
  - `useState`: a value that redraws the UI when it changes (like `setState`).
  - `useEffect`: "run this after the component is shown or when X changes" (like `initState` /
    `didUpdateWidget`).
  - `useContext`: read something provided higher up in the tree (like `Provider.of` /
    Riverpod's `ref.watch`).
- The UI never calls `invoke` directly: it goes through a wrapper in `src/lib/`. Tests replace
  that wrapper with a fake. That's the same idea as `FakeAuthService` in Collection Tracker.
- On the Rust side, `#[tauri::command]` makes a function callable from the UI. `Serialize` /
  `Deserialize` turn Rust structs into JSON and back. A command must also be listed in
  `generate_handler![...]` in `lib.rs`, or the UI can't call it.

## 3. Config files (you'll rarely touch most of them)

| File | What | Flutter equivalent |
|---|---|---|
| `package.json` | JS dependencies + scripts (`npm test` etc.) | `pubspec.yaml` |
| `src-tauri/Cargo.toml` | Rust dependencies | `pubspec.yaml` for the Rust side |
| `src-tauri/tauri.conf.json` | App name, window size, installer settings | `AndroidManifest.xml` + `build.gradle` |
| `src-tauri/capabilities/default.json` | **What the UI may do**: a whitelist of plugins and commands | Android permissions |
| `src-tauri/migrations/*.sql` | Database tables, one numbered file per change | Drift migrations |
| `vite.config.ts` | Dev server + bundler (port 1420, `@` alias, Tailwind) | — |
| `tsconfig*.json` | TypeScript settings | `analysis_options.yaml` |
| `eslint.config.js`, `.prettierrc.json` | Lint and formatting rules | `analysis_options.yaml`, `dart format` |
| `components.json` | shadcn/ui settings | — |

## 4. What happens when you run things

- **`npm run tauri dev`:** starts Vite (serving the UI on `localhost:1420` with hot reload),
  compiles Rust, then opens the window pointed at Vite. Saving a `.tsx` file updates the window
  instantly, like hot reload. Changing Rust recompiles and restarts the app.
- **`npm run tauri build`:** Vite bundles the UI into `dist/`, Rust compiles in release mode with
  the UI embedded, and the result is packed into the installer
  (`src-tauri/target/release/bundle/`).

## 5. Styling

There are no CSS files per component. Styling goes straight into `className`:

- **Tailwind** classes: `flex`, `gap-2`, `text-3xl`, `font-semibold`.
- **shadcn/ui** color tokens: `bg-background`, `text-muted-foreground`. They're defined in
  `src/index.css` and switch automatically in dark mode.
- **shadcn/ui components** are added with `npx shadcn@latest add dialog`, which copies the source
  into `src/components/ui/`, where you can edit it. It isn't a library you install.

## 6. Resources, in learning order

**1. TypeScript + React (most of your time goes here)**
- [react.dev/learn](https://react.dev/learn): the official tutorial, excellent. Read "Describing
  the UI", "Adding Interactivity" and "Managing State". Skim "Escape Hatches" for `useEffect`.
- [TypeScript in 5 minutes](https://www.typescriptlang.org/docs/handbook/typescript-in-5-minutes.html):
  short. Dart's types will make this easy.

**2. Tauri**
- [What is Tauri](https://tauri.app/start/) → [Project structure](https://tauri.app/start/project-structure/)
- [Calling Rust from the frontend](https://tauri.app/develop/calling-rust/): commands, arguments,
  errors and **Channels** (used later to stream the AI's answers)
- [Capabilities / Permissions](https://tauri.app/security/capabilities/): why the UI can only do
  what's whitelisted
- [Process model](https://tauri.app/concept/process-model/): the "two programs" idea in depth

**3. Rust (only enough to read our small backend)**
- [The Rust Book](https://doc.rust-lang.org/book/), chapters 1–6, 8 and 9: ownership, structs,
  enums, `Result`
- [Rustlings](https://github.com/rust-lang/rustlings): small exercises; do them alongside the book
- Chapter 16 (concurrency) and `async` can wait until Step 13 (the Gemini client)

**4. Tools (look things up when needed)**
- [Tailwind docs](https://tailwindcss.com/docs): search a CSS property, get the class name
- [shadcn/ui](https://ui.shadcn.com/docs/components): the components we can add
- [React Router](https://reactrouter.com/): routes, links, URL parameters (we use the "data
  router": `createBrowserRouter`)
- [Vitest](https://vitest.dev/) + [Testing Library](https://testing-library.com/docs/react-testing-library/intro/):
  how tests find things "like a user would" (`getByRole`, `findByText`)

## 7. A first exercise

Add a second Rust command and show its result. This covers the whole path from the UI to Rust and
back, which is the pattern every feature in this app uses.

1. In `src-tauri/src/commands/mod.rs`, add
   `#[tauri::command] pub fn greet(name: String) -> String { format!("Hello, {name}!") }`
2. Add `commands::greet` to `generate_handler![...]` in `src-tauri/src/lib.rs`
3. In a page, call `invoke<string>("greet", { name: "me" })` and show the result
4. Run `npm run tauri dev` and watch it reload

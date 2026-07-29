# breaking_bread

A tiny Todo list example that persists items in the browser's localStorage.

Files added:
- index.html — the app UI
- style.css — simple styles
- script.js — app logic (stores todos under key `breaking_bread_todos_v1`)

How to run
1. Open index.html in a browser (double-click or serve the folder).
2. Add, edit (double-click), complete, and delete todos. Items are saved automatically.

Notes
- This is a client-side example using localStorage. It does not require a server.
- To reset all todos in the console: `localStorage.removeItem('breaking_bread_todos_v1')` or run `window._clearTodos()` in devtools console.

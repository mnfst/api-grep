// Served at /api.js: the pages import it by its path from the web root.
const BASE = "https://api.example-forecast.com/v2";

export async function apiFetch(path, opts = {}) {
  return fetch(`${BASE}${path}`, { credentials: "include", ...opts });
}

export async function fetchJson(path, opts = {}) {
  const res = await apiFetch(path, opts);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

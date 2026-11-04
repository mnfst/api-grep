import { apiFetch, fetchJson } from "/api.js";

window.loadStations = async (region) => fetchJson(`/stations?region=${encodeURIComponent(region)}`);

window.saveAlert = async (alert) =>
  apiFetch("/alerts", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(alert) });

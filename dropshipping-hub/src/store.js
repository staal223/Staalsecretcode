// Persistent JSON-lager for hele forretningen.
// "memory" er forretningshjernen: strategi + erfaringer som Claude
// opdaterer over tid, saa forretningen udvikler sig fra dag til dag.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
// I produktion kan DATA_DIR pege paa en persistent disk (fx /data paa Render),
// saa forretningshjernen overlever redeploys. Seed-filen ligger altid i repoet.
const DATA_DIR = process.env.DATA_DIR || APP_DATA_DIR;
const STORE_FILE = path.join(DATA_DIR, "store.json");
const SEED_FILE = path.join(APP_DATA_DIR, "seed.json");

const defaultState = () => ({
  kpis: { revenue: 0, orders: 0, profit: 0, adSpend: 0 },
  products: [],
  campaigns: [],
  tasks: [],
  orders: [],
  activity: [],
  reports: [],
  chat: [],
  autopilot: { enabled: false, intervalHours: 24, lastRun: null },
  memory: {
    version: 1,
    updatedAt: new Date().toISOString(),
    strategy:
      "Ny dropshipping-fabrik. Fase 1: find 3-5 produkter med hoej margen og lav konkurrence, " +
      "test dem med korte video-annoncer, og skaler det der virker. Hold ad spend lavt indtil ROAS > 2.",
    lessons: [],
    decisions: [],
  },
});

let state = null;

export function getState() {
  if (!state) {
    try {
      state = JSON.parse(fs.readFileSync(STORE_FILE, "utf8"));
    } catch {
      // Foerste start: begynd med seed-data (research-produkter, rapport,
      // erfaringer og strategi), hvis det findes - ellers tom forretning.
      state = defaultState();
      try {
        const seed = JSON.parse(fs.readFileSync(SEED_FILE, "utf8"));
        Object.assign(state, seed);
        state.activity.unshift({
          at: new Date().toISOString(),
          agent: "system",
          text: "Forretningen startet med seed-data: 4 research-produkter, rapport og strategi v2",
        });
      } catch {
        // intet seed - fint
      }
      save();
    }
    // Migration: nye felter paa eksisterende lagre
    const defaults = defaultState();
    for (const key of Object.keys(defaults)) {
      if (state[key] === undefined) state[key] = defaults[key];
    }
  }
  return state;
}

export function save() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(STORE_FILE, JSON.stringify(state, null, 2));
}

export function logActivity(agent, text) {
  const s = getState();
  s.activity.unshift({ at: new Date().toISOString(), agent, text });
  s.activity = s.activity.slice(0, 200);
  save();
}

export function nextId(list) {
  return list.reduce((max, item) => Math.max(max, item.id || 0), 0) + 1;
}

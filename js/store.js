// Saves everything on this device. Swap load() and save() for a server later.
import { ALL_DAYS, dateKey } from './schedule.js';

const KEY = 'brainlove.v1';

const fresh = () => ({
  started: false,
  items: [],
  appointments: [],
  done: {},
  settings: { reminders: true, emailReminders: true, email: '' },
});

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const saved = JSON.parse(raw);
    const base = fresh();
    return { ...base, ...saved, settings: { ...base.settings, ...saved.settings } };
  } catch {
    // Keep unreadable data aside instead of overwriting it.
    try { if (raw) localStorage.setItem(`${KEY}.unreadable`, raw); } catch { /* storage is blocked */ }
    return fresh();
  }
}

export const state = load();
export let canSave = true;

export function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    canSave = true;
  } catch {
    canSave = false;
  }
}

export const newId = () => `own-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;

export function addItem({ id = newId(), title, category, time, days, times }) {
  if (state.items.some((i) => i.id === id)) return;
  const item = { id, title, category, time, since: dateKey(new Date()) };
  if (times) item.times = times;
  else item.days = days ? [...days] : [...ALL_DAYS];
  state.items.push(item);
}

export function removeItem(id) {
  state.items = state.items.filter((i) => i.id !== id);
}

export function toggleDone(key, id) {
  const list = state.done[key] ?? [];
  state.done[key] = list.includes(id) ? list.filter((x) => x !== id) : [...list, id];
}

// A tab left open must not overwrite changes made in another one.
export function onOtherTabChange(callback) {
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY && e.key !== null) return;
    Object.assign(state, load());
    callback();
  });
}

export function reset() {
  Object.assign(state, fresh());
  save();
}

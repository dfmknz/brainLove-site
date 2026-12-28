// Saves everything on this device. Swap load() and save() for a server later.
import { ALL_DAYS, dateKey, partOf } from './schedule.js';
import { CATEGORIES, EXAMPLE_PLAN } from './catalog.js';

const KEY = 'brainlove.v1';

const VERSION = 3;

const fresh = () => ({
  version: VERSION,
  dismissed: [],
  started: false,
  items: [],
  appointments: [],
  done: {},
  settings: {
    theme: 'auto',
    reminders: true,
    reminderTimes: { morning: '08:00', afternoon: '13:00', evening: '18:00', daily: '20:00' },
    repeatHours: 3,
  },
});

// Version 1 gave every item a time of day and kept peptides with supplements.
const OLD_TITLES = { nature: 'Time outside or somewhere calm', prayer: 'Nightly prayer' };
function toVersion2(saved) {
  const known = new Map([
    ...EXAMPLE_PLAN.map((i) => [i.id, i]),
    ...CATEGORIES.flatMap((c) => c.items.map(([id, title, part]) => [id, { title, part, category: c.id }])),
  ]);
  const renamed = new Map(EXAMPLE_PLAN.map((i) => [i.id, i.title]));
  const items = (saved.items ?? []).map(({ time, ...item }) => ({
    ...item,
    part: known.get(item.id)?.part ?? partOf({ time: time ?? '09:00' }),
    category: known.get(item.id)?.category ?? item.category,
    title: OLD_TITLES[item.id] === item.title ? renamed.get(item.id) : item.title,
  }));
  return { ...saved, items, version: 2 };
}

// Version 3 added Daily habits. Anything the person moved stays where it is.
const MOVED = {
  morning: 'nature humming no-late-caffeine fruits limit-caffeine other-hand calm-space limit-light-noise'.split(' '),
  afternoon: 'breathing mini-breaks anti-inflammatory protein lean-protein healthy-fats nuts-seeds water-daily urine hydrating-foods no-exhaustion cognitive-breaks connection brain-meals half-gallon'.split(' '),
  evening: 'sleep-schedule sleep-hours avoid-inflammatory no-alcohol vegetables no-coffee no-sugar'.split(' '),
};
// Names we have reworded since. Plans keep their own copy, so these are checked on every load.
const NEW_TITLES = {
  'Enough protein': 'Adequate protein intake',
  'No alcohol': 'Limit or avoid alcohol',
  'Avoid or strictly limit alcohol': 'Limit or avoid alcohol',
  'No coffee': 'Limit or avoid coffee',
  'No refined sugar': 'Limit or avoid refined sugar',
  'No food or alcohol within 2 hours of going to bed': 'Limit or avoid food and alcohol within 2 hours of going to bed',
  'No caffeine after 12 PM': 'Limit or avoid caffeine after 12 PM',
  'Avoid gluten, dairy, refined sugar, processed foods and MSG': 'Limit or avoid gluten, dairy, refined sugar, processed foods and MSG',
};
function toVersion3(saved) {
  const items = (saved.items ?? []).map((item) => ({
    ...item,
    part: !item.time && !item.times && MOVED[item.part]?.includes(item.id) ? 'daily' : item.part,
  }));
  return { ...saved, items, version: 3 };
}

export function upgrade(saved) {
  const v2 = saved.version >= 2 ? saved : toVersion2(saved);
  const v3 = v2.version >= 3 ? v2 : toVersion3(v2);
  const items = (v3.items ?? []).map((i) => (i.id.startsWith('own-') ? i : { ...i, title: NEW_TITLES[i.title] ?? i.title }));
  return { ...v3, items };
}

function load() {
  let raw = null;
  try {
    raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const saved = upgrade(JSON.parse(raw));
    const base = fresh();
    // The website no longer offers email, so don't keep an address someone saved earlier.
    const { email, emailReminders, ...settings } = saved.settings ?? {};
    const reminderTimes = { ...base.settings.reminderTimes, ...settings.reminderTimes };
    return { ...base, ...saved, settings: { ...base.settings, ...settings, reminderTimes } };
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

export function addItem({ id = newId(), title, category, part, days, times }) {
  if (state.items.some((i) => i.id === id)) return;
  const item = { id, title, category, part, since: dateKey(new Date()) };
  if (times) item.times = times;
  else item.days = days ? [...days] : [...ALL_DAYS];
  state.items.push(item);
}

export function removeItem(id) {
  state.items = state.items.filter((i) => i.id !== id);
}

export function dismiss(keys) {
  const today = dateKey(new Date());
  state.dismissed = [...state.dismissed.filter((k) => k >= today), ...keys];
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

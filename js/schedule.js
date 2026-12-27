// Pure date and plan logic. No page or storage access, so a phone app can reuse it as is.

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const REMINDER_WINDOW_MIN = 120;
const APPOINTMENT_LEAD_MIN = 60;

export function dateKey(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function fromKey(key, time = '00:00') {
  const [y, m, d] = key.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

// Weeks run Sunday to Saturday, like the printed planner.
export function weekKeys(key) {
  const d = fromKey(key);
  return ALL_DAYS.map((i) => dateKey(new Date(d.getFullYear(), d.getMonth(), d.getDate() - d.getDay() + i)));
}

// Six or fewer rows of seven dates covering the month.
export function monthGrid(year, month) {
  const lead = new Date(year, month, 1).getDay();
  const length = new Date(year, month + 1, 0).getDate();
  const cells = Math.ceil((lead + length) / 7) * 7;
  return Array.from({ length: cells }, (_, i) => new Date(year, month, 1 - lead + i));
}

const byTime = (a, b) => (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title);

export const isWeekly = (item) => Boolean(item.times);

export function itemsOn(state, key) {
  const weekday = fromKey(key).getDay();
  return state.items
    .filter((i) => !isWeekly(i) && i.since <= key && i.days.includes(weekday))
    .sort(byTime);
}

export function weeklyItems(state, key) {
  const lastDay = weekKeys(key)[6];
  return state.items.filter((i) => isWeekly(i) && i.since <= lastDay).sort(byTime);
}

export function appointmentsOn(state, key) {
  return state.appointments.filter((a) => a.date === key).sort(byTime);
}

export const isDone = (state, key, id) => Boolean(state.done[key]?.includes(id));

export function weekCount(state, key, id) {
  return weekKeys(key).filter((k) => isDone(state, k, id)).length;
}

export function describe(item, formatTime) {
  let when;
  if (isWeekly(item)) return item.times === 1 ? 'Once a week, any day' : `${item.times} times a week, any days`;
  if (item.days.length === 7) when = 'Every day';
  else when = item.days.map((d) => DAY_NAMES[d]).join(', ');
  return `${when} at ${formatTime(item.time)}`;
}

// What deserves a reminder right now: plan items due in the last two hours and
// not done, plus appointments starting within the hour. Newest first.
export function dueNow(state, now) {
  const key = dateKey(now);
  const minutesSince = (k, time) => (now - fromKey(k, time)) / 60000;
  const items = itemsOn(state, key)
    .filter((i) => !isDone(state, key, i.id))
    .filter((i) => {
      const m = minutesSince(key, i.time);
      return m >= 0 && m < REMINDER_WINDOW_MIN;
    })
    .map((i) => ({ key: `${key}:${i.id}:${i.time}`, kind: 'item', id: i.id, title: i.title, time: i.time }))
    .reverse();
  const appointments = state.appointments
    .filter((a) => {
      const m = minutesSince(a.date, a.time);
      return m >= -APPOINTMENT_LEAD_MIN && m <= 0;
    })
    .sort(byTime)
    .map((a) => ({ key: `${a.date}:${a.id}:${a.time}`, kind: 'appointment', id: a.id, title: a.title, time: a.time }));
  return [...appointments, ...items];
}

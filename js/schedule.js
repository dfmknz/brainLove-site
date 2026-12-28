// Pure date and plan logic. No page or storage access, so a phone app can reuse it as is.

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];
export const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
export const PARTS = [['morning', 'Morning'], ['afternoon', 'Afternoon'], ['evening', 'Evening'], ['daily', 'Daily habits']];
const QUIET_FROM = '22:00'; // No reminder starts or repeats after this.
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

// Untimed items come first, in the order they were added.
const byTime = (a, b) => (a.time || '').localeCompare(b.time || '');

// An exact time is optional. When there is one, it decides the part of the day.
export function partOf(item) {
  if (!item.time) return item.part;
  return item.time < '12:00' ? 'morning' : item.time < '17:00' ? 'afternoon' : 'evening';
}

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

// Only says something when there is something to say: an everyday habit needs no label.
export function describe(item, formatTime) {
  if (isWeekly(item)) return item.times === 1 ? 'Once a week' : `${item.times} times a week`;
  const days = item.days.length === 7 ? '' : item.days.map((d) => DAY_NAMES[d]).join(', ');
  return [days, item.time && formatTime(item.time)].filter(Boolean).join(' at ');
}

// Reminders to show right now. Each part of the day has one reminder for everything
// in it; items with an exact time get their own. Both come back every `repeatHours`
// until ticked off. The key changes with each repeat, so a dismissed one can return.
export function dueNow(state, now) {
  const today = dateKey(now);
  const { reminderTimes, repeatHours } = state.settings;
  const minutesSince = (k, time) => (now - fromKey(k, time)) / 60000;

  function round(time) {
    const since = minutesSince(today, time);
    if (since < 0) return -1;
    if (!repeatHours) return 0;
    const step = repeatHours * 60;
    const untilQuiet = (fromKey(today, QUIET_FROM) - fromKey(today, time)) / 60000;
    return Math.max(0, Math.min(Math.floor(since / step), Math.ceil(untilQuiet / step) - 1));
  }

  const appointments = state.appointments
    .filter((a) => {
      const m = minutesSince(a.date, a.time);
      return m >= -APPOINTMENT_LEAD_MIN && m <= 0;
    })
    .sort(byTime)
    .map((a) => ({ key: `${a.date}:${a.id}:${a.time}`, kind: 'appointment', title: a.title, time: a.time }));

  const left = itemsOn(state, today).filter((i) => !isDone(state, today, i.id));
  const timed = left.filter((i) => i.time && round(i.time) >= 0)
    .map((i) => ({ key: `${today}:${i.id}:${i.time}:${round(i.time)}`, kind: 'item', title: i.title, time: i.time, part: partOf(i) }));
  const parts = PARTS.flatMap(([part, name]) => {
    const count = left.filter((i) => !i.time && i.part === part).length;
    const time = reminderTimes[part];
    return count && round(time) >= 0
      ? [{ key: `${today}:${part}:${time}:${round(time)}`, kind: 'part', title: name, count, part }] : [];
  });
  // Weekly goals only remind when asked to, and stop once the week's count is reached.
  const goalsLeft = weeklyItems(state, today).filter((i) => i.remind
    && !isDone(state, today, i.id) && weekCount(state, today, i.id) < i.times);
  const goals = PARTS.flatMap(([part, name]) => {
    const count = goalsLeft.filter((i) => i.part === part).length;
    const time = reminderTimes[part];
    return count && round(time) >= 0
      ? [{ key: `${today}:week-${part}:${time}:${round(time)}`, kind: 'part', title: `${name} weekly goals`, count }] : [];
  });
  return [...appointments, ...timed, ...parts, ...goals];
}

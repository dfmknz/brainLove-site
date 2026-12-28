// Builds an iCalendar file (RFC 5545), which Google, Apple and Outlook calendars can all import.
// Times carry no time zone, so 8 AM stays 8 AM wherever the calendar is used.
import { DAY_NAMES, PARTS, dateKey, describe, fromKey, isWeekly, partOf, weekKeys } from './schedule.js';

const CODES = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const compact = (key) => key.replaceAll('-', '');
const stamp = (d) => `${compact(dateKey(d))}T${[d.getHours(), d.getMinutes()].map((n) => String(n).padStart(2, '0')).join('')}00`;
const text = (s) => String(s).replace(/[\\;,]/g, '\\$&').replace(/\r?\n/g, '\\n');
const addMinutes = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes() + n);

// Lines may hold at most 75 bytes. Longer ones continue on the next line after a space.
function fold(line) {
  const bytes = new TextEncoder();
  let out = '';
  let size = 0;
  for (const char of line) {
    const n = bytes.encode(char).length;
    if (size + n > 75) { out += '\r\n '; size = 1; }
    out += char;
    size += n;
  }
  return out;
}

const alarm = (minutes, title) => ['BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(title)}`, `TRIGGER:-PT${minutes}M`, 'END:VALARM'];

// options: appointments, plan ('none' | 'parts' | 'items'), weeks (0 = no end), alerts
export function buildCalendar(state, options, now) {
  const today = dateKey(now);
  const made = now.toISOString().replace(/[-:]|\.\d+/g, '');
  const last = options.weeks && dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + options.weeks * 7 - 1));
  const events = [];
  const add = (uid, lines) => events.push(['BEGIN:VEVENT', `UID:${uid}@brainlove`, `DTSTAMP:${made}`, ...lines, 'END:VEVENT']);

  if (options.appointments) {
    for (const a of state.appointments) {
      const start = fromKey(a.date, a.time);
      add(a.id, [
        `DTSTART:${stamp(start)}`, `DTEND:${stamp(a.end ? fromKey(a.date, a.end) : addMinutes(start, 60))}`,
        `SUMMARY:${text(a.title)}`, ...(a.place ? [`LOCATION:${text(a.place)}`] : []),
        ...(options.alerts ? alarm(60, a.title) : []),
      ]);
    }
  }

  // Plan entries show as free time, so they don't block the person's calendar.
  function addPlan(uid, title, days, time, minutes, notes) {
    let start = fromKey(today, time);
    while (!days.includes(start.getDay())) start = addMinutes(start, 1440);
    if (last && dateKey(start) > last) return;
    add(uid, [
      `DTSTART:${stamp(start)}`, `DTEND:${stamp(addMinutes(start, minutes))}`,
      `RRULE:FREQ=WEEKLY;BYDAY=${days.map((d) => CODES[d]).join(',')}${last ? `;UNTIL=${compact(last)}T235959` : ''}`,
      `SUMMARY:${text(title)}`, ...(notes ? [`DESCRIPTION:${text(notes)}`] : []), 'TRANSP:TRANSPARENT',
      ...(options.alerts ? alarm(0, title) : []),
    ]);
  }

  if (options.plan !== 'none') {
    const times = state.settings.reminderTimes;
    const daily = state.items.filter((i) => !isWeekly(i));
    const separate = daily.filter((i) => options.plan === 'items' || i.time);
    for (const i of separate) addPlan(i.id, i.title, i.days, i.time || times[partOf(i)], 15);

    // One entry per part of the day. Days with the same list share an entry.
    if (options.plan === 'parts') {
      for (const [part, name] of PARTS) {
        const lists = new Map();
        DAY_NAMES.forEach((_, day) => {
          const list = daily.filter((i) => !i.time && i.part === part && i.days.includes(day)).map((i) => `- ${i.title}`).join('\n');
          if (list) lists.set(list, [...(lists.get(list) ?? []), day]);
        });
        for (const [list, days] of lists) addPlan(`plan-${part}-${days.join('')}`, `BrainLove: ${name}`, days, times[part], 15, list);
      }
    }

    const goals = state.items.filter(isWeekly);
    if (goals.length) {
      const sunday = weekKeys(today)[0];
      add('plan-week', [
        `DTSTART;VALUE=DATE:${compact(sunday)}`, `RRULE:FREQ=WEEKLY;BYDAY=SU${last ? `;UNTIL=${compact(last)}` : ''}`,
        'SUMMARY:BrainLove: goals for this week', `DESCRIPTION:${text(goals.map((i) => `- ${i.title}: ${describe(i).toLowerCase()}`).join('\n'))}`,
        'TRANSP:TRANSPARENT',
      ]);
    }
  }

  if (!events.length) return null;
  return ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BrainLove//Recovery plan//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'X-WR-CALNAME:BrainLove', ...events.flat(), 'END:VCALENDAR'].map(fold).join('\r\n') + '\r\n';
}

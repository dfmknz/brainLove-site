// Wires the pages together: routing, clicks, forms and reminders.
import { CATEGORIES, EXAMPLE_PLAN } from './catalog.js';
import { buildCalendar } from './ics.js';
import { dateKey, dueNow, fromKey } from './schedule.js';
import * as store from './store.js';
import * as views from './views.js';

const { state } = store;
const $ = (selector) => document.querySelector(selector);
const main = $('#main');
const dialog = $('#dialog');
const PAGES = { today: 'Today', plan: 'My plan', calendar: 'Calendar', learn: 'Learn', reminders: 'Reminders', settings: 'Settings' };

const now = new Date();
const ui = { open: {}, year: now.getFullYear(), month: now.getMonth(), selected: dateKey(now) };
let shownDay = ui.selected;
const notified = new Set();

const page = () => {
  const [name] = location.hash.slice(1).split('/');
  return Object.hasOwn(PAGES, name) ? name : 'today';
};
const notificationState = () => ('Notification' in window ? Notification.permission : 'unsupported');

function render() {
  const focused = document.activeElement?.id;
  const current = page();
  const welcome = !state.started && current !== 'learn'; // Learn pages can be read without a plan.
  document.documentElement.dataset.theme = state.settings.theme;
  document.body.classList.toggle('new', welcome);
  document.title = welcome ? 'BrainLove' : `${PAGES[current]} | BrainLove`;
  $('#nav').innerHTML = state.started
    ? Object.entries(PAGES).map(([id, name]) => `<a href="#${id}" ${id === current ? 'aria-current="page"' : ''}>${name}</a>`).join('')
    : '';
  main.innerHTML = (store.canSave ? '' : '<p class="notice">This browser is blocking storage, so your changes will be lost when you close the page.</p>')
    + (welcome ? views.welcome() : views[current](state, current === 'settings' ? notificationState() : ui, location.hash.split('/')[1]));
  const heading = current === 'learn' && main.querySelector('h1')?.textContent;
  if (heading) document.title = `${heading} | BrainLove`;
  if (focused && focused !== 'main') document.getElementById(focused)?.focus({ preventScroll: true });
  remind();
}

function commit() {
  store.save();
  render();
}

async function notify(title, body) {
  if (notificationState() !== 'granted') return;
  const options = { body, icon: 'img/mark.png', tag: 'brainlove-reminder', renotify: true };
  const worker = await navigator.serviceWorker?.getRegistration();
  if (worker?.active) await worker.showNotification(title, options);
  else new Notification(title, options);
}

function currentReminders() {
  if (!state.started || !state.settings.reminders) return [];
  return dueNow(state, new Date()).filter((d) => !state.dismissed.includes(d.key));
}

let stripHtml = '';
function remind() {
  const due = currentReminders();
  const html = views.reminderStrip(due);
  // Only touch the page when something changed, so screen readers don't repeat it.
  if (html !== stripHtml) $('#reminder').innerHTML = stripHtml = html;

  const fresh = due.filter((d) => !notified.has(d.key));
  fresh.forEach((d) => notified.add(d.key));
  if (fresh.length && document.hidden) {
    notify('Time for your plan', fresh.map((d) => (d.kind === 'part' ? `${d.title}: ${d.count} left` : d.title)).join('\n'));
  }
}

function tickClock() {
  const key = dateKey(new Date());
  if (key !== shownDay && !dialog.open) {
    if (ui.selected === shownDay) ui.selected = key;
    shownDay = key;
    ui.open = {};
    render();
  } else remind();
}

function start(useExample) {
  state.started = true;
  if (useExample) EXAMPLE_PLAN.forEach(store.addItem);
  store.save();
  if (location.hash === (useExample ? '#today' : '#plan')) render();
  else location.hash = useExample ? 'today' : 'plan';
}

function openDialog(html) {
  dialog.innerHTML = html;
  dialog.showModal();
}

const actions = {
  'start-own': () => start(false),
  'start-example': () => start(true),
  'add-example': () => { EXAMPLE_PLAN.forEach(store.addItem); commit(); },
  'edit-item': ({ id }) => openDialog(views.itemDialog(state.items.find((i) => i.id === id))),
  'remove-item': ({ id }) => { store.removeItem(id); dialog.close(); commit(); },
  'add-appointment': () => openDialog(views.appointmentDialog({ date: ui.selected })),
  'edit-appointment': ({ id }) => openDialog(views.appointmentDialog(state.appointments.find((a) => a.id === id))),
  'remove-appointment': ({ id }) => {
    state.appointments = state.appointments.filter((a) => a.id !== id);
    dialog.close();
    commit();
  },
  export: () => openDialog(views.exportDialog(state)),
  'print-month': () => { dialog.close(); window.print(); },
  'close-dialog': () => dialog.close(),
  'select-day': ({ date }) => {
    ui.selected = date;
    showMonthOf(date);
    render();
  },
  month: ({ step }) => {
    const d = new Date(ui.year, ui.month + Number(step), 1);
    ui.selected = dateKey(d);
    showMonthOf(ui.selected);
    render();
  },
  'month-today': () => { ui.selected = dateKey(new Date()); showMonthOf(ui.selected); render(); },
  'allow-notifications': async () => {
    if (await Notification.requestPermission() === 'granted') notify('Notifications are on', 'This is how your reminders will look.');
    render();
  },
  'test-notification': () => notify('BrainLove', 'This is how your reminders will look.'),
  'reminder-show': () => {
    currentReminders().forEach((d) => { if (d.part) ui.open[`part-${d.part}`] = true; });
    if (page() === 'today') render();
    else location.hash = 'today';
  },
  'reminder-later': () => {
    store.dismiss(currentReminders().map((d) => d.key));
    commit();
  },
  reset: () => {
    if (!confirm('Delete your plan, appointments and history from this browser? This cannot be undone.')) return;
    store.reset();
    ui.open = {};
    location.hash = 'today';
    render();
  },
};

function showMonthOf(key) {
  const d = fromKey(key);
  ui.year = d.getFullYear();
  ui.month = d.getMonth();
}

const forms = {
  custom(form, data) {
    const title = data.get('title').trim();
    if (!title) return;
    const id = store.newId();
    store.addItem({ id, title, category: form.dataset.category, part: 'morning' });
    commit();
    // It's saved as a daily morning item already; this lets them choose their own schedule.
    actions['edit-item']({ id });
  },
  item(form, data) {
    const item = state.items.find((i) => i.id === form.dataset.id);
    const title = data.get('title').trim();
    const days = data.getAll('days').map(Number);
    const weekly = data.get('mode') === 'weekly';
    if (!title) return 'Give it a name.';
    if (!weekly && !days.length) return 'Choose at least one day.';
    item.title = title;
    item.part = data.get('part');
    if (weekly) {
      item.times = Number(data.get('times'));
      item.remind = data.has('remind');
      if (item.part === 'daily') item.part = 'evening'; // Daily habits have set days.
      delete item.days;
      delete item.time;
    } else {
      item.days = days;
      if (data.get('time')) item.time = data.get('time');
      else delete item.time;
      delete item.times;
      delete item.remind;
    }
    commit();
  },
  export(form, data) {
    const file = buildCalendar(state, {
      appointments: data.has('appointments'), plan: data.get('plan'), weeks: Number(data.get('weeks')), alerts: data.has('alerts'),
    }, new Date());
    if (!file) return 'There is nothing to export yet. Choose appointments or your daily plan.';
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([file], { type: 'text/calendar;charset=utf-8' }));
    link.download = `brainlove-${dateKey(new Date())}.ics`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 60000);
  },
  appointment(form, data) {
    const entry = Object.fromEntries(['title', 'date', 'time', 'end', 'place'].map((k) => [k, data.get(k).trim()]));
    if (!entry.title) return 'Give it a name.';
    if (entry.end && entry.end <= entry.time) return 'The end time needs to be after the start time.';
    const existing = state.appointments.find((a) => a.id === form.dataset.id);
    if (existing) Object.assign(existing, entry);
    else state.appointments.push({ id: store.newId(), ...entry });
    ui.selected = entry.date;
    showMonthOf(entry.date);
    commit();
  },
};

document.addEventListener('click', (e) => {
  const button = e.target.closest('[data-action]');
  if (button) actions[button.dataset.action]?.(button.dataset);
});

document.addEventListener('change', ({ target }) => {
  const { tick, date, pick, setting, reminderTime } = target.dataset;
  if (tick) store.toggleDone(date, tick);
  else if (setting) state.settings[setting] = target.type === 'radio' ? target.value : target.checked;
  else if (reminderTime) {
    if (!target.value) target.value = state.settings.reminderTimes[reminderTime];
    state.settings.reminderTimes[reminderTime] = target.value;
    // Don't redraw here: it would interrupt typing the rest of the time.
    store.save();
    remind();
    return;
  } else if ('repeat' in target.dataset) state.settings.repeatHours = Number(target.value);
  else if (pick) {
    if (!target.checked) store.removeItem(pick);
    else {
      const category = CATEGORIES.find((c) => c.items.some(([id]) => id === pick));
      const [id, title, part, times] = category.items.find(([itemId]) => itemId === pick);
      store.addItem({ id, title, part, times, category: category.id });
    }
  } else return;
  commit();
});

document.addEventListener('submit', (e) => {
  const form = e.target;
  if (!forms[form.dataset.form]) return;
  e.preventDefault();
  const problem = forms[form.dataset.form](form, new FormData(form));
  if (problem) {
    const error = form.querySelector('.error');
    error.textContent = problem;
    error.scrollIntoView({ block: 'nearest' });
  } else if (dialog.contains(form)) dialog.close();
});

// Remember which groups are open. The toggle event doesn't bubble, so capture it.
document.addEventListener('toggle', ({ target }) => {
  if (target.isConnected && target.dataset?.open) ui.open[target.dataset.open] = target.open;
}, true);

$('.skip').addEventListener('click', (e) => { e.preventDefault(); main.focus(); });
window.addEventListener('hashchange', () => { render(); window.scrollTo(0, 0); main.focus({ preventScroll: true }); });
document.addEventListener('visibilitychange', () => { if (!document.hidden) tickClock(); });
store.onOtherTabChange(() => { if (!dialog.open) render(); });
navigator.serviceWorker?.register('sw.js').catch(() => { /* reminders still show on the page */ });
navigator.serviceWorker?.addEventListener('message', (e) => { if (e.data === 'show-reminders') actions['reminder-show'](); });
setInterval(tickClock, 20000);
render();

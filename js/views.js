// Turns state into HTML. No event handling here.
import { CATEGORIES, NEUROCHEMISTRY } from './catalog.js';
import { EVIDENCE, ITEM_TOPICS, REFERENCES, TOPICS } from './library.js';
import {
  DAY_NAMES, PARTS, appointmentsOn, dateKey, describe, fromKey, isDone, isWeekly, itemsOn, monthGrid, partOf, weekCount, weeklyItems,
} from './schedule.js';

export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const formatTime = (t) => fromKey('2000-01-01', t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
const formatDay = (key) => fromKey(key).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });

export const currentPart = (now) => (now.getHours() < 12 ? 'morning' : now.getHours() < 17 ? 'afternoon' : 'evening');

function tick(state, key, item, detail, scope) {
  const future = key > dateKey(new Date());
  return `<li><label class="tick">
    <input type="checkbox" id="${scope}-${esc(item.id)}" data-tick="${esc(item.id)}" data-date="${key}"
      ${isDone(state, key, item.id) ? 'checked' : ''} ${future ? 'disabled' : ''}>
    <span class="tick-title">${esc(item.title)}</span>${detail ? `<span class="detail">${esc(detail)}</span>` : ''}
  </label></li>`;
}

function weeklyList(state, key, scope) {
  const items = weeklyItems(state, key);
  if (!items.length) return '';
  return `<ul class="ticks">${items.map((i) =>
    tick(state, key, i, `${weekCount(state, key, i.id)} of ${i.times} this week`, scope)).join('')}</ul>`;
}

function appointmentList(list) {
  return `<ul class="appointments">${list.map((a) => `<li>
    <span class="appt-time">${formatTime(a.time)}${a.end ? ` – ${formatTime(a.end)}` : ''}</span>
    <span class="appt-title">${esc(a.title)}${a.place ? `<span class="detail">${esc(a.place)}</span>` : ''}</span>
    <button class="quiet" data-action="edit-appointment" data-id="${esc(a.id)}" aria-label="Edit ${esc(a.title)}">Edit</button>
  </li>`).join('')}</ul>`;
}

export function welcome() {
  return `<section class="welcome">
    <img src="img/logo.png" alt="BrainLove logo: a head in profile holding a glowing heart, cradled by a hand" width="260" height="260">
    <h1>A recovery plan that is yours</h1>
    <p>Choose what helps you, then follow it one day at a time. Your plan stays on this device.</p>
    <div class="actions">
      <button class="primary" data-action="start-own">Build my own plan</button>
      <button data-action="start-example">Start from the example plan</button>
    </div>
    <p class="detail">The example includes supplements, peptides and therapies. Confirm each one with your clinician and remove whatever doesn't apply to you.</p>
  </section>`;
}

export function today(state, ui) {
  const now = new Date();
  const key = dateKey(now);
  const items = itemsOn(state, key);
  const appointments = appointmentsOn(state, key);
  const weekly = weeklyList(state, key, 'week');
  const done = items.filter((i) => isDone(state, key, i.id)).length;

  if (!state.items.length && !appointments.length) {
    return `<h1>${formatDay(key)}</h1><div class="empty"><p>Your plan is empty. Add a few things to see them here each day.</p>
      <a class="button primary" href="#plan">Choose what to add</a></div>`;
  }
  const parts = PARTS.map(([id, name]) => {
    const list = items.filter((i) => partOf(i) === id);
    if (!list.length) return '';
    const count = list.filter((i) => isDone(state, key, i.id)).length;
    const open = ui.open[`part-${id}`] ?? (id === currentPart(now) || id === 'daily');
    return `<details class="group" data-open="part-${id}" ${open ? 'open' : ''}>
      <summary><h2>${name}</h2><span class="detail">${count} of ${list.length} done</span></summary>
      <ul class="ticks">${list.map((i) => tick(state, key, i, i.time && formatTime(i.time), 'today')).join('')}</ul>
    </details>`;
  }).join('');

  return `<h1>${formatDay(key)}</h1>
    <p class="lead">${items.length ? `${done} of ${items.length} done. ` : ''}Go at your own pace. Rest counts, too.</p>
    ${appointments.length ? `<section><h2>Appointments</h2>${appointmentList(appointments)}</section>` : ''}
    ${parts}
    ${weekly ? `<section><h2>Any day this week</h2><p class="detail">Tick one when you do it today.</p>${weekly}</section>` : ''}`;
}

export function plan(state, ui) {
  const mine = new Map(state.items.map((i) => [i.id, i]));
  const sections = CATEGORIES.map((c) => {
    const own = state.items.filter((i) => i.category === c.id);
    const listed = new Set(c.items.map(([id]) => id));
    const rows = [
      ...c.items.map(([id, title]) => ({ id, title: mine.get(id)?.title ?? title, item: mine.get(id) })),
      ...own.filter((i) => !listed.has(i.id)).map((i) => ({ id: i.id, title: i.title, item: i })),
    ];
    return `<details class="group" data-open="cat-${c.id}" ${ui.open[`cat-${c.id}`] ? 'open' : ''}>
      <summary><h2>${c.name}</h2><span class="detail">${own.length ? `${own.length} in your plan` : 'None yet'}</span></summary>
      <p class="why">${c.why}</p>
      ${c.note ? `<div class="notice"><h3>${c.note.title}</h3><p>${c.note.text}</p></div>` : ''}
      <ul class="picks">${rows.map(({ id, title, item }) => `<li>
        <label class="tick"><input type="checkbox" id="pick-${esc(id)}" data-pick="${esc(id)}" ${item ? 'checked' : ''}>
          <span class="tick-title">${esc(title)}</span>
          ${item && describe(item, formatTime) ? `<span class="detail">${esc(describe(item, formatTime))}</span>` : ''}</label>
        ${ITEM_TOPICS[id] ? `<a class="button quiet" href="${learnLink(id)}" aria-label="Why it matters: ${esc(title)}">Why?</a>` : ''}
        ${item ? `<button class="quiet" data-action="edit-item" data-id="${esc(id)}" aria-label="Edit ${esc(title)}">Edit</button>` : ''}
      </li>`).join('')}</ul>
      <form class="inline" data-form="custom" data-category="${c.id}">
        <label for="custom-${c.id}">${c.prompt}</label>
        <div><input id="custom-${c.id}" name="title" maxlength="120" required autocomplete="off"><button>Add</button></div>
      </form>
    </details>`;
  }).join('');

  return `<h1>My plan</h1>
    <p class="lead">Tick anything you want in your plan, or write your own. Use Edit to set your own schedule, and Why? to read how something may help your brain.</p>
    ${state.items.length ? '' : `<p><button data-action="add-example">Use the example plan</button></p>`}
    ${sections}
    <section class="chem"><h2>Why these habits help</h2>
      <p>Healthy neuroplasticity is supported by balanced brain chemistry. Consistent daily habits help regulate it over time.</p>
      <dl>${NEUROCHEMISTRY.map(([name, role, by]) => `<div><dt>${name}</dt><dd>${role}</dd><dd class="detail">Supported by: ${by.toLowerCase()}</dd></div>`).join('')}</dl>
    </section>`;
}

// Combined items, such as a peptide stack, open a short list of their parts.
const learnLink = (itemId) => `#learn/${ITEM_TOPICS[itemId].join('+')}`;
const topicLink = (id) => `<li><a class="topic" href="#learn/${id}"><span class="tick-title">${esc(TOPICS[id].title)}</span>
  <span class="detail">${EVIDENCE[TOPICS[id].evidence]?.label ?? 'Why it happens and what may help'}</span></a></li>`;

export function learn(state, ui, path) {
  const ids = (path ?? '').split('+').filter((id) => Object.hasOwn(TOPICS, id));
  if (ids.length === 1) return topicPage(ids[0]);
  if (ids.length) {
    return `<p><a href="#learn">All topics</a></p><h1>What's in this one</h1><p class="lead">This combines several things. Each has its own page.</p>
      <ul class="topics">${ids.map(topicLink).join('')}</ul>`;
  }
  const groups = [{ id: 'symptoms', name: 'Common symptoms' }, ...CATEGORIES].map((c) => {
    const list = Object.keys(TOPICS).filter((id) => TOPICS[id].category === c.id);
    return list.length ? `<section><h2>${c.name}</h2><ul class="topics">${list.map(topicLink).join('')}</ul></section>` : '';
  }).join('');
  return `<h1>Learn</h1>
    <p class="lead">One page on each recommendation and on common symptoms: how the brain is involved, what studies found after brain injury, and links to the research.</p>
    <details class="group" data-open="evidence" ${ui.open.evidence ? 'open' : ''}><summary><h2>How to read the evidence labels</h2></summary>
      <dl>${Object.values(EVIDENCE).map((e) => `<dt>${e.label}</dt><dd>${e.meaning}</dd>`).join('')}</dl></details>
    ${groups}`;
}

function topicPage(id) {
  const t = TOPICS[id];
  const e = EVIDENCE[t.evidence];
  const symptom = t.category === 'symptoms';
  const part = (title, text) => (text ? `<h2>${title}</h2><p>${esc(text)}</p>` : '');
  return `<article class="reading"><p><a href="#learn">All topics</a></p>
    <h1>${esc(t.title)}</h1>
    ${e ? `<p class="evidence"><strong>${e.label}.</strong> ${e.meaning}</p>` : ''}
    ${part('What it is', t.what)}
    ${part('How it works', t.works)}
    ${part('What it does in the body', t.body)}
    ${part(symptom ? 'Why it happens' : t.works ? 'How it could help the brain' : 'How it may affect the brain', t.brain)}
    ${part(t.works ? 'What research has found so far' : 'What studies found after brain injury', t.injury)}
    ${part(symptom ? 'When to get help' : 'Before you try it', t.care)}
    ${t.related ? `<h2>Related pages</h2><ul class="topics">${t.related.map(topicLink).join('')}</ul>` : ''}
    <h2>Read the research</h2>
    <ul class="refs">${t.refs.map((pmid) => {
      const [author, year, journal, title] = REFERENCES[pmid];
      return `<li><a href="https://pubmed.ncbi.nlm.nih.gov/${pmid}/" target="_blank" rel="noopener">${esc(title)}</a>
        <span class="detail">${esc(author)} and others, ${esc(journal)}, ${esc(year)}</span></li>`;
    }).join('')}</ul>
    <p class="detail">Links open PubMed, the US National Library of Medicine's research database, in a new tab. This page is a summary for learning. It is not medical advice.</p>
  </article>`;
}

export function calendar(state, ui) {
  const todayKey = dateKey(new Date());
  const { year, month, selected } = ui;
  const title = new Date(year, month, 1).toLocaleDateString([], { month: 'long', year: 'numeric' });
  const cells = monthGrid(year, month).map((d) => {
    const key = dateKey(d);
    const items = itemsOn(state, key);
    const appts = appointmentsOn(state, key);
    const done = items.filter((i) => isDone(state, key, i.id)).length;
    const label = [formatDay(key), appts.length && `${appts.length} appointment${appts.length > 1 ? 's' : ''}`,
      items.length && `${done} of ${items.length} done`].filter(Boolean).join(', ');
    return `<button class="day${d.getMonth() === month ? '' : ' outside'}${key === todayKey ? ' today' : ''}" id="day-${key}"
      data-action="select-day" data-date="${key}" aria-pressed="${key === selected}" aria-label="${esc(label)}">
      <span class="num">${d.getDate()}</span>
      ${appts.slice(0, 2).map((a) => `<span class="chip">${esc(a.title)}</span>`).join('')}
      ${appts.length > 2 ? `<span class="more">+${appts.length - 2} more</span>` : ''}
      ${items.length ? `<span class="count">${key > todayKey ? `${items.length} planned` : `${done}/${items.length}`}</span>` : ''}
    </button>`;
  }).join('');

  const items = itemsOn(state, selected);
  const appts = appointmentsOn(state, selected);
  const weekly = weeklyList(state, selected, 'calweek');
  return `<div class="cal-head"><h1>${title}</h1>
      <div class="actions"><button id="prev" data-action="month" data-step="-1" aria-label="Previous month">‹</button>
      <button id="this" data-action="month-today">Today</button>
      <button id="next" data-action="month" data-step="1" aria-label="Next month">›</button>
      <button id="export" data-action="export">Export</button></div></div>
    <div class="cal">
      <div class="month"><div class="weekdays" aria-hidden="true">${DAY_NAMES.map((d) => `<span>${d}</span>`).join('')}</div>
        <div class="days">${cells}</div></div>
      <section class="day-panel" aria-label="Selected day"><h2>${formatDay(selected)}</h2>
        <button class="primary" data-action="add-appointment">Add appointment</button>
        ${appts.length ? appointmentList(appts) : '<p class="detail">No appointments.</p>'}
        ${items.length ? `<h3>Plan</h3><ul class="ticks">${items.map((i) => tick(state, selected, i, i.time && formatTime(i.time), 'cal')).join('')}</ul>` : ''}
        ${weekly ? `<h3>Any day this week</h3>${weekly}` : ''}
      </section>
      ${printedAppointments(state, year, month)}
    </div>`;
}

// Only shown on paper, where nobody can tap a day to see its details.
function printedAppointments(state, year, month) {
  const list = state.appointments.filter((a) => a.date.startsWith(dateKey(new Date(year, month, 1)).slice(0, 8)))
    .sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  return list.length ? `<section class="print-only"><h2>Appointments</h2><ul>${list.map((a) => `<li><strong>${formatDay(a.date)}, ${formatTime(a.time)}${a.end ? ` – ${formatTime(a.end)}` : ''}</strong>
    ${esc(a.title)}${a.place ? ` (${esc(a.place)})` : ''}</li>`).join('')}</ul></section>` : '';
}

export function exportDialog(state) {
  const count = state.appointments.length;
  const radio = (value, label, detail = '') => `<label class="radio"><input type="radio" name="plan" value="${value}" ${value === 'parts' ? 'checked' : ''}>
    <span>${label}${detail && `<span class="detail block">${detail}</span>`}</span></label>`;
  return `<form method="dialog" data-form="export">
    <h2 id="dialog-title">Export your calendar</h2>
    <p>Download a file you can open in Google Calendar, Apple Calendar or Outlook.</p>
    <fieldset><legend>Appointments</legend>
      <label class="radio"><input type="checkbox" name="appointments" ${count ? 'checked' : 'disabled'}> ${count ? `Include my appointments (${count})` : 'No appointments yet'}</label></fieldset>
    <fieldset><legend>Daily plan</legend>
      ${radio('parts', 'One entry for each part of the day', 'Your list is inside each entry. Keeps your calendar tidy.')}
      ${radio('items', 'A separate entry for everything', 'This can add many entries to each day.')}
      ${radio('none', 'Leave it out')}
      <label class="field export-plan">Repeat for <select name="weeks"><option value="4">4 weeks</option><option value="13" selected>3 months</option><option value="52">1 year</option><option value="0">No end date</option></select></label></fieldset>
    <label class="radio"><input type="checkbox" name="alerts" checked> Add alerts</label>
    <p class="detail">Google Calendar may ignore these and use its own alert settings.</p>
    <details class="group"><summary><h3>How to add the file</h3></summary>
      <dl><dt>Google Calendar</dt><dd>On a computer, open Settings, then Import &amp; export, and choose the file.</dd>
        <dt>iPhone, iPad or Mac</dt><dd>Open the file and choose Add.</dd>
        <dt>Outlook</dt><dd>Open the file, or choose Add calendar, then Upload from file.</dd></dl>
      <p class="detail">Import it into a new, separate calendar if you can. That makes it easy to remove later.</p></details>
    <p class="detail">The file is a copy, so later changes here won't show up in your other calendar. It can include health details, and anyone who can see that calendar can read them. Printing gives you the month you have open, with its appointments.</p>
    <p class="error" role="alert"></p>
    <div class="actions"><button class="primary" value="save">Download file</button><button type="button" data-action="print-month">Print or save as PDF</button>
      <button type="button" class="quiet" data-action="close-dialog">Cancel</button></div>
  </form>`;
}

export function reminders(state) {
  const s = state.settings;
  const sections = PARTS.map(([part, name]) => {
    const list = state.items.filter((i) => !isWeekly(i) && partOf(i) === part);
    return `<section class="slot"><div class="slot-head"><h2>${name}</h2>
        <label>Remind me at <input type="time" id="time-${part}" data-reminder-time="${part}" value="${esc(s.reminderTimes[part])}" required></label></div>
      ${list.length ? `<ul class="picks">${list.map((i) => `<li><span class="tick-title">${esc(i.title)}
          ${describe(i, formatTime) ? `<span class="detail">${esc(describe(i, formatTime))}</span>` : ''}</span>
        <button class="quiet" data-action="edit-item" data-id="${esc(i.id)}" aria-label="Edit ${esc(i.title)}">Edit</button></li>`).join('')}</ul>`
        : '<p class="detail">Nothing here yet.</p>'}
    </section>`;
  }).join('');
  const goals = state.items.filter(isWeekly);
  const partName = Object.fromEntries(PARTS);
  return `<h1>Reminders</h1>
    <p class="lead">You get one reminder for each part of the day, and one evening check-in for your daily habits. Use Edit to move something to another group, or to give it its own time.</p>
    ${s.reminders ? '' : '<p class="notice">Reminders are turned off. You can turn them on in <a href="#settings">Settings</a>.</p>'}
    <label class="repeat">If something isn't ticked off, remind me again
      <select id="repeat" data-repeat>${[[2, 'every 2 hours'], [3, 'every 3 hours'], [4, 'every 4 hours'], [0, 'never']].map(([v, t]) =>
        `<option value="${v}" ${v === s.repeatHours ? 'selected' : ''}>${t}</option>`).join('')}</select></label>
    <p class="detail">Reminders don't repeat from 10 PM on.</p>
    ${sections}
    ${goals.length ? `<section class="slot"><h2>Any day this week</h2>
      <p class="detail">Use Edit to choose days for these, or to be reminded until you reach the goal.</p>
      <ul class="picks">${goals.map((i) => `<li><span class="tick-title">${esc(i.title)}
        <span class="detail">${esc(describe(i, formatTime))}, ${i.remind ? `${partName[i.part].toLowerCase()} reminder` : 'no reminder'}</span></span>
        <button class="quiet" data-action="edit-item" data-id="${esc(i.id)}" aria-label="Edit ${esc(i.title)}">Edit</button></li>`).join('')}</ul></section>` : ''}`;
}

export function settings(state, notificationState) {
  const s = state.settings;
  const browser = {
    default: '<button data-action="allow-notifications">Turn on notifications</button><p class="detail">Reminders pop up on your screen, even while you use another tab or app.</p>',
    granted: '<button data-action="test-notification">Send a test notification</button><p class="detail">Notifications are on.</p>',
    denied: '<p class="detail">Notifications are blocked. You can allow them in your browser\'s settings for this site.</p>',
    unsupported: '<p class="detail">This browser can\'t show notifications here. On an iPhone or iPad, use Share, then Add to Home Screen, and open BrainLove from there.</p>',
  }[notificationState];
  const themes = [['auto', 'Match my device'], ['light', 'Light'], ['dark', 'Dark']];
  return `<h1>Settings</h1>
    <section><h2 id="appearance">Appearance</h2>
      <div class="part-picks" role="radiogroup" aria-labelledby="appearance">${themes.map(([id, name]) => `<label class="radio"><input type="radio" name="theme" id="theme-${id}"
        data-setting="theme" value="${id}" ${s.theme === id ? 'checked' : ''}> ${name}</label>`).join('')}</div>
      <p class="detail">Dark can be easier on the eyes if bright light bothers you.</p>
    </section>
    <section><h2>Reminders</h2>
      <label class="tick"><input type="checkbox" id="set-reminders" data-setting="reminders" ${s.reminders ? 'checked' : ''}>
        <span class="tick-title">Remind me on this site</span><span class="detail">For each part of the day, and one hour before appointments.</span></label>
      ${s.reminders ? `${browser}<p class="detail">Keep BrainLove open in a tab. Reminders can\'t reach you once it is closed.</p>` : ''}
      <p><a href="#reminders">Change reminder times</a></p>
    </section>
    <section><h2>Your data</h2>
      <p>Your plan, appointments and history are saved only in this browser. Clearing your browser data deletes them.</p>
      <button class="danger" data-action="reset">Delete everything and start over</button>
    </section>`;
}

export function reminderStrip(due) {
  if (!due.length) return '';
  const line = (d) => (d.kind === 'part' ? `<strong>${d.title}:</strong> ${d.count} left`
    : `<strong>${esc(d.title)}</strong> ${d.kind === 'appointment' ? 'starts' : ''} at ${formatTime(d.time)}`);
  const more = due.length > 4 ? `<li>and ${due.length - 4} more</li>` : '';
  return `<div class="strip"><ul>${due.slice(0, 4).map((d) => `<li>${line(d)}</li>`).join('')}${more}</ul>
    <div class="actions"><button data-action="reminder-show">Show my list</button>
    <button data-action="reminder-later">Not now</button></div></div>`;
}

export function itemDialog(item) {
  const weekly = isWeekly(item);
  return `<form method="dialog" data-form="item" data-id="${esc(item.id)}">
    <h2 id="dialog-title">Edit plan item</h2>
    <label class="field">Name<input name="title" value="${esc(item.title)}" maxlength="120" required></label>
    <fieldset><legend>How often</legend>
      <label class="radio"><input type="radio" name="mode" value="days" ${weekly ? '' : 'checked'}> On the days I choose</label>
      <div class="mode-days"><div class="day-picks">${DAY_NAMES.map((d, i) => `<label><input type="checkbox" name="days" value="${i}"
        ${!weekly && item.days.includes(i) ? 'checked' : ''}><span>${d}</span></label>`).join('')}</div>
        <p class="detail">Alternating two things? Give each one its own days.</p></div>
      <label class="radio"><input type="radio" name="mode" value="weekly" ${weekly ? 'checked' : ''}> A number of times a week, on any days</label>
      <div class="mode-weekly"><label class="field">Times a week<input type="number" name="times" min="1" max="7" value="${item.times ?? 3}" required></label>
        <label class="radio"><input type="checkbox" name="remind" ${item.remind ? 'checked' : ''}> Remind me each day until I reach it</label>
        <p class="detail">If this alternates with something else, choose days instead, so you aren't reminded of both on the same day.</p></div>
    </fieldset>
    <fieldset class="when"><legend>Reminder</legend>
      <div class="part-picks">${PARTS.map(([id, name]) => `<label class="radio${id === 'daily' ? ' mode-days' : ''}"><input type="radio" name="part" value="${id}"
        ${(partOf(item) ?? 'morning') === id ? 'checked' : ''}> ${name}</label>`).join('')}</div>
      <div class="mode-days"><label class="field">Exact time (optional)<input type="time" name="time" value="${esc(item.time)}"></label>
        <p class="detail">Choose Daily habits for things you follow all day. With an exact time, something gets its own reminder. Without one, it's part of the reminder you chose above.</p></div>
    </fieldset>
    <p class="error" role="alert"></p>
    <div class="actions"><button class="primary" value="save">Save</button><button type="button" data-action="close-dialog">Cancel</button>
      <button type="button" class="danger" data-action="remove-item" data-id="${esc(item.id)}">Remove from plan</button></div>
  </form>`;
}

export function appointmentDialog(a) {
  return `<form method="dialog" data-form="appointment" data-id="${esc(a.id ?? '')}">
    <h2 id="dialog-title">${a.id ? 'Edit appointment' : 'Add appointment'}</h2>
    <label class="field">What is it?<input name="title" value="${esc(a.title)}" maxlength="120" required></label>
    <label class="field">Date<input type="date" name="date" value="${esc(a.date)}" required></label>
    <div class="pair"><label class="field">Starts<input type="time" name="time" value="${esc(a.time ?? '09:00')}" required></label>
    <label class="field">Ends (optional)<input type="time" name="end" value="${esc(a.end)}"></label></div>
    <label class="field">Place or notes (optional)<input name="place" value="${esc(a.place)}" maxlength="200"></label>
    <p class="error" role="alert"></p>
    <div class="actions"><button class="primary" value="save">Save</button><button type="button" data-action="close-dialog">Cancel</button>
      ${a.id ? `<button type="button" class="danger" data-action="remove-appointment" data-id="${esc(a.id)}">Delete</button>` : ''}</div>
  </form>`;
}

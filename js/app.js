/* ---------- Storage ---------- */
const KEYS = { tasks: 'taskflow.tasks', notes: 'taskflow.notes', sections: 'taskflow.sections', theme: 'taskflow.theme' };
const DEFAULT_SECTIONS = ['Study', 'Project', 'Personal'];

function load(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback; // storage blocked or damaged data
  }
}

function save(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // The app still works; changes just won't survive a refresh.
  }
}

const asList = value => (Array.isArray(value) ? value : []);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2);

/* ---------- Dates (local time, stored as YYYY-MM-DD) ---------- */
const toKey = date => [date.getFullYear(), date.getMonth() + 1, date.getDate()]
  .map(n => String(n).padStart(2, '0')).join('-');
const fromKey = key => new Date(key + 'T00:00:00');
const addDays = (date, n) => new Date(date.getFullYear(), date.getMonth(), date.getDate() + n);
const weekStart = date => addDays(date, -((date.getDay() + 6) % 7)); // Monday
const format = (date, options) => date.toLocaleDateString('en-GB', options);

/* ---------- State ---------- */
let tasks = asList(load(KEYS.tasks, [])).filter(t => t && typeof t.id === 'string' && typeof t.text === 'string');
let notes = asList(load(KEYS.notes, [])).filter(n => n && typeof n.id === 'string' && typeof n.title === 'string');
let sections = asList(load(KEYS.sections, DEFAULT_SECTIONS)).filter(s => typeof s === 'string');
let theme = load(KEYS.theme, 'dark') === 'light' ? 'light' : 'dark';

let today = toKey(new Date());
const state = {
  view: 'week', selected: today, month: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
  section: 'All', status: 'all', editTask: null, editNote: null, postpone: null,
};

const view = document.getElementById('view');

/* ---------- Helpers ---------- */
// Builds an element. Text is always inserted as text, never as HTML.
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else if (name.includes('-')) node.setAttribute(name, value);
    else node[name] = value;
  }
  node.append(...children.filter(child => child != null && child !== false));
  return node;
}

const button = (text, className, onclick, extra = {}) =>
  el('button', { type: 'button', textContent: text, className, onclick, ...extra });

const chip = (text, pressed, onclick) => button(text, 'chip', onclick, { 'aria-pressed': String(pressed) });

// A task's day decides what you can do with it. Tasks with no date are always open.
const isPast = task => Boolean(task.date) && task.date < today;
const isFuture = task => Boolean(task.date) && task.date > today;

const tasksOn = key => tasks.filter(t => t.date === key);

// Colour state for one day: all done, partly done, missed, or still ahead.
function dayState(key) {
  const all = tasksOn(key);
  const done = all.filter(t => t.done).length;
  let name = 'open';
  if (all.length && done === all.length) name = 'ok';
  else if (done) name = 'part';
  else if (all.length && key <= today) name = 'bad';
  return { total: all.length, done, name };
}

function commit() {
  save(KEYS.tasks, tasks);
  save(KEYS.notes, notes);
  save(KEYS.sections, sections);
  render();
}

/* ---------- Tasks ---------- */
function postponeTo(task, date) {
  task.date = date;
  task.postponed = true;
  state.postpone = null;
  commit();
}

// Options shown under a task after pressing the clock button.
function postponeMenu(task) {
  // Count from today if the task has no date or is already overdue.
  const from = fromKey(task.date && task.date > today ? task.date : today);
  const earliest = isFuture(task) ? toKey(addDays(from, 1)) : today;
  const picker = el('input', {
    type: 'date', min: earliest, 'aria-label': 'Postpone to a chosen date',
    onchange() { if (picker.value >= earliest) postponeTo(task, picker.value); },
  });
  return el('div', { className: 'postpone' },
    el('span', { textContent: 'Postpone to:' }),
    isPast(task) && button('Today', 'chip', () => postponeTo(task, today)),
    button(isFuture(task) ? '+1 day' : 'Tomorrow', 'chip', () => postponeTo(task, toKey(addDays(from, 1)))),
    button('+1 week', 'chip', () => postponeTo(task, toKey(addDays(from, 7)))),
    picker,
    button('Cancel', 'chip', () => { state.postpone = null; render(); }));
}

function taskForm(date) {
  const text = el('input', { className: 'grow', placeholder: 'Add a task…', maxLength: 120, required: true, id: 'new-task', 'aria-label': 'New task' });
  const day = el('input', { type: 'date', value: date, min: today, 'aria-label': 'Date (optional)' });
  const section = el('select', { 'aria-label': 'Section' },
    ...['General', ...sections].map(name => el('option', { textContent: name, value: name })));
  if (sections.includes(state.section)) section.value = state.section;

  return el('form', {
    className: 'add',
    onsubmit(event) {
      event.preventDefault();
      if (!text.value.trim() || (day.value && day.value < today)) return;
      tasks.unshift({ id: newId(), text: text.value.trim(), done: false, date: day.value, section: section.value });
      commit();
      document.getElementById('new-task').focus();
    },
  }, text, day, section, el('button', { type: 'submit', className: 'btn', textContent: 'Add' }));
}

function taskItem(task) {
  const past = isPast(task);
  const future = isFuture(task);
  if (state.editTask === task.id && !past) {
    const text = el('input', { value: task.text, maxLength: 120, required: true, className: 'grow', 'aria-label': 'Task name' });
    const day = el('input', { type: 'date', value: task.date || '', min: today, 'aria-label': 'Date' });
    const close = () => { state.editTask = null; render(); };
    const form = el('form', {
      onsubmit(event) {
        event.preventDefault();
        if (!text.value.trim() || isPast(task) || (day.value && day.value < today)) return;
        task.text = text.value.trim();
        task.date = day.value;
        state.editTask = null;
        commit();
      },
      onkeydown(event) { if (event.key === 'Escape') close(); },
    }, text, day, el('button', { type: 'submit', className: 'btn', textContent: 'Save' }), button('Cancel', 'chip', close));
    queueMicrotask(() => text.focus());
    return el('li', { className: 'task' }, form);
  }

  const id = 'task-' + task.id;
  const meta = [task.section || 'General', task.date ? format(fromKey(task.date), { day: 'numeric', month: 'short' }) : 'No date'];
  if (task.postponed && !task.done) meta.push('⏰ Postponed');
  if (task.done) meta.push('✓ Completed');
  else if (past) meta.push('⚠ Missed: postpone to finish it');
  else if (future) meta.push('🔒 Opens ' + format(fromKey(task.date), { day: 'numeric', month: 'short' }));
  const classes = ['task', task.done && 'done', past && !task.done && 'missed', task.important && 'important'].filter(Boolean).join(' ');
  return el('li', { className: classes },
    el('input', {
      type: 'checkbox', id, checked: Boolean(task.done), disabled: past || future,
      title: past ? 'This day is over' : future ? 'You can complete this on its day' : '',
      onchange() {
        if (isPast(task) || isFuture(task)) return render();
        task.done = !task.done;
        commit();
        document.getElementById(id)?.focus();
      },
    }),
    el('label', { htmlFor: id }, task.text, el('small', { textContent: meta.join(' · ') })),
    el('div', { className: 'actions' },
    !past && button(task.important ? '★ Important' : 'Important', 'action star', () => { task.important = !task.important; commit(); },
      { 'aria-label': 'Important: ' + task.text, 'aria-pressed': String(Boolean(task.important)), title: 'Important' }),
    !task.done && button('Postpone', 'action', () => { state.postpone = state.postpone === task.id ? null : task.id; render(); },
      { 'aria-label': 'Postpone task: ' + task.text, title: 'Postpone' }),
    !past && button('Edit', 'action', () => { state.editTask = task.id; render(); }, { 'aria-label': 'Edit task: ' + task.text }),
    button('Delete', 'action danger', () => { tasks = tasks.filter(t => t !== task); commit(); }, { 'aria-label': 'Delete task: ' + task.text })),
    state.postpone === task.id && !task.done && postponeMenu(task));
}

// Unfinished important tasks come first.
const rank = t => (t.important && !t.done ? 0 : 1);
const taskList = (items, emptyText) => items.length
  ? el('ul', { className: 'list' }, ...[...items].sort((a, b) => rank(a) - rank(b)).map(taskItem))
  : el('p', { className: 'empty', textContent: emptyText });

function dayPanel() {
  const { total, done } = dayState(state.selected);
  return el('section', { className: 'panel' },
    el('div', { className: 'row' },
      el('h2', { textContent: format(fromKey(state.selected), { weekday: 'long', day: 'numeric', month: 'long' }) }),
      el('span', { className: 'muted', textContent: `${done}/${total} done` })),
    state.selected < today
      ? el('p', { className: 'muted', textContent: 'This day is over, so it is read-only. Missed tasks can still be postponed.' })
      : taskForm(state.selected),
    taskList(tasksOn(state.selected), 'No tasks for this day.'));
}

/* ---------- Views ---------- */
function weekView() {
  const start = weekStart(fromKey(state.selected));
  const move = n => { state.selected = toKey(addDays(fromKey(state.selected), n)); render(); };

  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const key = toKey(date);
    const { total, done, name } = dayState(key);
    let summary = 'No tasks';
    if (total) summary = done === total ? 'All tasks done' : `${total - done} ${total - done === 1 ? 'task' : 'tasks'} left`;
    const fill = el('span');
    fill.style.width = total ? (done / total) * 100 + '%' : '0';
    // A missed day shows a full red bar so it is easy to spot.
    if (name === 'bad') fill.style.width = '100%';

    return el('button', {
      type: 'button', className: `day ${name}${key === today ? ' today' : ''}`,
      'aria-pressed': String(key === state.selected),
      onclick() { state.selected = key; render(); },
    },
      el('span', { className: 'date' },
        el('span', { textContent: format(date, { weekday: 'short' }) }),
        el('strong', { textContent: date.getDate() }),
        el('span', { textContent: format(date, { month: 'short' }) })),
      el('span', {}, el('span', { className: 'summary', textContent: summary }), el('span', { className: 'meter' }, fill)),
      el('span', { className: 'muted', textContent: `${done}/${total}` }));
  });

  return el('div', { className: 'columns' },
    el('section', { className: 'week' },
      el('div', { className: 'row' },
        button('‹ Previous', 'chip', () => move(-7)),
        button('Today', 'chip', () => { state.selected = today; render(); }),
        button('Next ›', 'chip', () => move(7))),
      ...days),
    dayPanel());
}

function tasksView() {
  const names = ['All', 'General', ...sections];
  const visible = tasks.filter(t =>
    (state.section === 'All' || (t.section || 'General') === state.section) &&
    (state.status === 'all' || Boolean(t.done) === (state.status === 'done')));

  const name = el('input', { placeholder: 'New section', maxLength: 24, required: true, 'aria-label': 'New section name' });
  const sectionForm = el('form', {
    className: 'add',
    onsubmit(event) {
      event.preventDefault();
      const value = name.value.trim();
      if (!value || names.some(n => n.toLowerCase() === value.toLowerCase())) return;
      sections.push(value);
      state.section = value;
      commit();
    },
  }, name, el('button', { type: 'submit', className: 'chip', textContent: '+ Section' }));

  return el('section', { className: 'panel' },
    el('div', { className: 'row' },
      el('div', { className: 'row' }, ...names.map(n => chip(n, state.section === n, () => { state.section = n; render(); }))),
      sectionForm),
    taskForm(''),
    el('div', { className: 'row' },
      el('div', { className: 'row' }, ...[['all', 'All'], ['active', 'Active'], ['done', 'Completed']]
        .map(([value, label]) => chip(label, state.status === value, () => { state.status = value; render(); }))),
      sections.includes(state.section) && button('Remove section', 'chip', () => {
        tasks.forEach(t => { if (t.section === state.section) t.section = 'General'; });
        sections = sections.filter(s => s !== state.section);
        state.section = 'All';
        commit();
      })),
    taskList(visible, 'No tasks here yet.'));
}

function notesView() {
  const editing = notes.find(n => n.id === state.editNote);
  const title = el('input', { placeholder: 'Note title', maxLength: 80, required: true, value: editing?.title ?? '', 'aria-label': 'Note title' });
  const body = el('textarea', { placeholder: 'Write your note…', rows: 8, maxLength: 5000, value: editing?.body ?? '', 'aria-label': 'Note text' });

  const form = el('form', {
    className: 'panel',
    onsubmit(event) {
      event.preventDefault();
      if (!title.value.trim()) return;
      const data = { title: title.value.trim(), body: body.value.trim() };
      if (editing) Object.assign(editing, data);
      else notes.unshift({ id: newId(), date: today, star: false, ...data });
      state.editNote = null;
      commit();
    },
  },
    el('h2', { textContent: editing ? 'Edit note' : 'New note' }), title, body,
    el('div', { className: 'row' },
      el('button', { type: 'submit', className: 'btn', textContent: 'Save note' }),
      editing && button('Cancel', 'chip', () => { state.editNote = null; render(); })));

  const sorted = [...notes].sort((a, b) => Boolean(b.star) - Boolean(a.star));
  const items = sorted.map(note => el('details', { className: 'note' },
    el('summary', {},
      el('span', { textContent: (note.star ? '★ ' : '') + note.title }),
      el('span', { className: 'muted', textContent: note.date ? format(fromKey(note.date), { day: 'numeric', month: 'short' }) : '' })),
    el('div', {},
      el('p', { className: 'body', textContent: note.body || 'No text.' }),
      button(note.star ? 'Unstar' : 'Star', 'chip', () => { note.star = !note.star; commit(); }), ' ',
      button('Edit', 'chip', () => { state.editNote = note.id; render(); }), ' ',
      button('Delete', 'chip', () => {
        if (!confirm('Delete this note?')) return;
        notes = notes.filter(n => n !== note);
        if (state.editNote === note.id) state.editNote = null;
        commit();
      }))));

  return el('div', { className: 'columns' },
    el('section', { className: 'panel' }, ...(items.length ? items : [el('p', { className: 'empty', textContent: 'No notes yet.' })])),
    form);
}

function calendarView() {
  const first = state.month;
  const count = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
  const blanks = (first.getDay() + 6) % 7;
  const move = n => {
    state.month = new Date(first.getFullYear(), first.getMonth() + n, 1);
    state.selected = toKey(state.month);
    render();
  };

  const cells = Array.from({ length: count }, (_, i) => {
    const key = toKey(new Date(first.getFullYear(), first.getMonth(), i + 1));
    const { total, done, name } = dayState(key);
    return el('button', {
      type: 'button', className: `cell ${name}${key === today ? ' today' : ''}`,
      'aria-pressed': String(key === state.selected),
      'aria-label': `${format(fromKey(key), { day: 'numeric', month: 'long' })}, ${done} of ${total} tasks done`,
      onclick() { state.selected = key; render(); },
    }, String(i + 1), total ? el('sup', { textContent: total }) : null);
  });

  return el('div', { className: 'columns' },
    el('section', { className: 'panel' },
      el('div', { className: 'row' },
        button('‹ Previous', 'chip', () => move(-1), { 'aria-label': 'Previous month' }),
        el('h2', { textContent: format(first, { month: 'long', year: 'numeric' }) }),
        button('Next ›', 'chip', () => move(1), { 'aria-label': 'Next month' })),
      el('div', { className: 'month' },
        ...['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(d => el('b', { textContent: d })),
        ...Array.from({ length: blanks }, () => el('span')),
        ...cells),
      el('p', { className: 'muted', textContent: 'Number colour: teal all done, amber partly done, red missed or not started.' })),
    dayPanel());
}

function settingsView() {
  const exportData = () => {
    const blob = new Blob([JSON.stringify({ tasks, notes, sections }, null, 2)], { type: 'application/json' });
    const link = el('a', { href: URL.createObjectURL(blob), download: `taskflow-backup-${today}.json` });
    link.click();
    URL.revokeObjectURL(link.href);
  };

  return el('section', { className: 'panel' },
    el('h2', { textContent: 'Theme' }),
    el('div', { className: 'row' }, el('div', { className: 'row' }, ...['dark', 'light'].map(name =>
      chip(name === 'dark' ? 'Dark' : 'Light', theme === name, () => { theme = name; save(KEYS.theme, theme); render(); })))),
    el('h2', { textContent: 'Your data' }),
    el('p', { className: 'muted', textContent: 'Everything is saved only in this browser.' }),
    el('div', { className: 'add' },
      button('Download backup', 'btn', exportData),
      button('Clear completed tasks', 'btn', () => { tasks = tasks.filter(t => !t.done); commit(); }),
      button('Delete everything', 'btn danger-btn', () => {
        if (!confirm('Delete all tasks and notes? This cannot be undone.')) return;
        tasks = [];
        notes = [];
        sections = [...DEFAULT_SECTIONS];
        commit();
      })));
}

const VIEWS = {
  week: ['My week', weekView], tasks: ['Tasks', tasksView], notes: ['Notes', notesView],
  calendar: ['Calendar', calendarView], settings: ['Settings', settingsView],
};

/* ---------- Render ---------- */
function render() {
  const [title, build] = VIEWS[state.view];
  const done = tasks.filter(t => t.done).length;
  const progress = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const left = tasks.length - done;

  document.documentElement.dataset.theme = theme;
  document.getElementById('title').textContent = title;
  document.getElementById('subtitle').textContent =
    `${format(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })} · ${left} ${left === 1 ? 'task' : 'tasks'} left`;
  document.getElementById('percent').textContent = progress + '%';
  document.getElementById('overall-bar').style.width = progress + '%';
  document.querySelectorAll('[data-view]').forEach(b => {
    if (b.dataset.view === state.view) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
  });
  view.replaceChildren(build());
}

document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
  state.view = b.dataset.view;
  state.editTask = state.editNote = state.postpone = null;
  render();
}));

// If the app stays open past midnight, apply the new day's rules.
function checkNewDay() {
  const now = toKey(new Date());
  if (now === today) return;
  today = now;
  state.editTask = state.postpone = null;
  render();
}
setInterval(checkNewDay, 60000);
document.addEventListener('visibilitychange', checkNewDay);

render();

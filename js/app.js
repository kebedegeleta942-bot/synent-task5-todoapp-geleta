const STORAGE_KEY = 'taskflow.tasks';

const form = document.getElementById('task-form');
const input = document.getElementById('task-input');
const list = document.getElementById('list');
const empty = document.getElementById('empty');
const left = document.getElementById('left');
const clearButton = document.getElementById('clear');
const percent = document.getElementById('percent');
const bar = document.getElementById('bar');
const filterButtons = document.querySelectorAll('[data-filter]');

let tasks = loadTasks();
let filter = 'all';

/* ---------- Storage ---------- */
function loadTasks() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if (!Array.isArray(saved)) return [];
    return saved.filter(t => t && typeof t.id === 'string' && typeof t.text === 'string');
  } catch {
    return []; // storage blocked or damaged data
  }
}

function saveTasks() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  } catch {
    // The app still works; tasks just won't survive a refresh.
  }
}

/* ---------- Actions ---------- */
function addTask(text) {
  const task = { id: Date.now().toString(36) + Math.random().toString(36).slice(2), text, done: false };
  tasks.unshift(task);
  update(task.id);
}

function toggleTask(id) {
  const task = tasks.find(t => t.id === id);
  if (task) task.done = !task.done;
  update();
}

function deleteTask(id) {
  tasks = tasks.filter(t => t.id !== id);
  update();
}

function update(newId) {
  saveTasks();
  render(newId);
}

/* ---------- View ---------- */
function createItem(task, isNew) {
  const item = document.createElement('li');
  item.className = 'task' + (task.done ? ' done' : '') + (isNew ? ' new' : '');
  item.dataset.id = task.id;

  const checkbox = document.createElement('input');
  checkbox.type = 'checkbox';
  checkbox.id = 'task-' + task.id;
  checkbox.checked = Boolean(task.done);

  const label = document.createElement('label');
  label.htmlFor = checkbox.id;
  label.textContent = task.text; // textContent keeps typed HTML as plain text

  const remove = document.createElement('button');
  remove.type = 'button';
  remove.className = 'delete';
  remove.textContent = '✕';
  remove.setAttribute('aria-label', 'Delete task: ' + task.text);

  item.append(checkbox, label, remove);
  return item;
}

function render(newId) {
  const visible = tasks.filter(t =>
    filter === 'all' || (filter === 'done' ? t.done : !t.done));

  list.replaceChildren(...visible.map(t => createItem(t, t.id === newId)));

  const doneCount = tasks.filter(t => t.done).length;
  const activeCount = tasks.length - doneCount;
  const progress = tasks.length ? Math.round((doneCount / tasks.length) * 100) : 0;

  percent.textContent = progress + '%';
  bar.style.width = progress + '%';
  left.textContent = `${activeCount} ${activeCount === 1 ? 'task' : 'tasks'} left`;
  clearButton.hidden = doneCount === 0;

  const messages = { all: 'No tasks yet. Add your first one above.', active: 'Nothing left to do. Well done!', done: 'No completed tasks yet.' };
  empty.textContent = visible.length ? '' : messages[filter];
}

/* ---------- Events ---------- */
form.addEventListener('submit', event => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  addTask(text);
  form.reset();
  input.focus();
});

list.addEventListener('change', event => {
  const item = event.target.closest('.task');
  if (!item) return;
  toggleTask(item.dataset.id);
  document.getElementById('task-' + item.dataset.id)?.focus();
});

list.addEventListener('click', event => {
  if (!event.target.closest('.delete')) return;
  deleteTask(event.target.closest('.task').dataset.id);
  input.focus();
});

clearButton.addEventListener('click', () => {
  tasks = tasks.filter(t => !t.done);
  update();
});

filterButtons.forEach(button => button.addEventListener('click', () => {
  filter = button.dataset.filter;
  filterButtons.forEach(b => b.setAttribute('aria-pressed', String(b === button)));
  render();
}));

document.getElementById('today').textContent =
  new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });

render();

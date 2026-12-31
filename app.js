const $ = (id) => document.getElementById(id);
const PER_TIER = 3;
const KEY = 'sweet-code';
const MESSAGES = {
  bad_code: "That's not our passcode 🥺",
  locked: 'Too many tries. Please wait 15 minutes.',
  bad_photo: "That picture didn't work. Try another one.",
  full: 'The cake is full! 🎂',
  goal_locked: '2027 is over, so our goal is sealed 💌',
  not_found: 'That memory is already gone. Refresh the page.',
};

let code = '';
let data = null;
let current = null; // memory open in the viewer or editor
let newPhoto = null;
let draftId = null;
const photos = new Map();

async function api(action, extra = {}) {
  if (!window.SWEET_API) throw new Error('Almost ready! Add the Apps Script link in config.js.');
  let result;
  try {
    const res = await fetch(window.SWEET_API, { method: 'POST', body: JSON.stringify({ action, code, ...extra }) });
    result = await res.json();
  } catch {
    throw new Error("Couldn't reach our cake. Check the internet and try again.");
  }
  if (!result.ok) throw new Error(MESSAGES[result.error] || 'Something went wrong. Try again.');
  return result;
}

// Apps Script limits simultaneous requests, so pictures load a few at a time.
const queue = [];
let loading = 0;
function getPhoto(id) {
  if (!photos.has(id)) {
    const promise = new Promise((resolve, reject) => {
      queue.push(() => api('photo', { id }).then((r) => resolve(r.photo), reject));
      pump();
    });
    promise.catch(() => photos.delete(id));
    photos.set(id, promise);
  }
  return photos.get(id);
}
function pump() {
  while (loading < 3 && queue.length) {
    loading++;
    queue.shift()().finally(() => { loading--; pump(); });
  }
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function topper(item) {
  const button = el('button', 'topper');
  button.type = 'button';
  const pic = el('span', 'pic', '🍓');
  button.append(pic, el('span', 'name', item.title));
  button.onclick = () => openViewer(item);
  getPhoto(item.id).then((src) => {
    const img = el('img');
    img.src = src;
    img.alt = '';
    pic.replaceChildren(img);
  }, () => {});
  return button;
}

// The oldest memories sit in the bottom tier; new tiers appear on top.
function renderCake() {
  const { items } = data;
  const tiers = [];
  for (let i = 0; i < items.length || !i; i += PER_TIER) {
    const tier = el('div', 'tier');
    const slice = items.slice(i, i + PER_TIER);
    if (slice.length) tier.append(...slice.map(topper));
    else tier.append(el('p', 'empty', 'Add our first sweet memory 💗'));
    tiers.unshift(tier);
  }
  // Upper tiers are narrower, but not so narrow that pictures get tiny.
  tiers.forEach((tier, i) => { tier.style.width = `${Math.max(78, 96 - (tiers.length - 1 - i) * 6)}%`; });
  $('tiers').replaceChildren(...tiers);
  $('count').textContent = items.length
    ? `${items.length} sweet ${items.length === 1 ? 'thing' : 'things'} we did 💗`
    : '';
}

function renderGoal(editing) {
  const { goal, goalLocked } = data;
  const showForm = !goalLocked && (!goal || editing);
  $('goal-form').hidden = !showForm;
  $('goal-view').hidden = showForm || !goal;
  $('goal-view').textContent = goal ? goal.text : '';
  $('goal-edit').hidden = showForm || goalLocked;
  if (showForm) $('goal-text').value = goal ? goal.text : '';
  if (goalLocked) $('goal-hint').textContent = goal ? 'Time capsule opened! Did we do it? 🥹' : 'No goal was saved for 2027.';
  else $('goal-hint').textContent = goal ? "Saved! We'll get an email about it on January 1, 2028 💌" : '';
}

async function open() {
  data = await api('open');
  $('names').textContent = data.names;
  $('note').textContent = data.note;
  $('gate').hidden = true;
  $('app').hidden = false;
  renderCake();
  renderGoal();
}

// Disables the button while a request runs and shows any error next to it.
async function busy(button, message, task) {
  button.disabled = true;
  message.textContent = '';
  try {
    await task();
  } catch (err) {
    message.textContent = err.message;
  } finally {
    button.disabled = false;
  }
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').textContent = ''; }, 4000);
}

function hearts() {
  for (let i = 0; i < 18; i++) {
    const heart = el('span', 'heart', ['💗', '💕', '🍓', '🎀'][i % 4]);
    heart.style.left = `${Math.random() * 92}%`;
    heart.style.animationDelay = `${Math.random()}s`;
    heart.onanimationend = () => heart.remove();
    document.body.append(heart);
  }
}

async function shrink(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, 1000 / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = el('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL('image/jpeg', 0.82);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function setPreview(src) {
  $('preview').hidden = !src;
  $('picker-text').hidden = !!src;
  if (src) $('preview').src = src;
}

function openEditor(item) {
  current = item;
  newPhoto = null;
  draftId = item ? item.id : crypto.randomUUID();
  $('editor-form').reset();
  $('editor-msg').textContent = '';
  $('editor-title').textContent = item ? 'Edit memory 🎀' : 'New memory 🍓';
  $('save').textContent = item ? 'Save' : 'Put it on the cake';
  $('title').value = item ? item.title : '';
  setPreview(null);
  if (item) getPhoto(item.id).then((src) => { if (current === item && !newPhoto) setPreview(src); }, () => {});
  $('editor').showModal();
}

function openViewer(item) {
  current = item;
  $('view-title').textContent = item.title;
  $('view-date').textContent = `Added ${new Date(item.created).toLocaleDateString(undefined, { dateStyle: 'long' })}`;
  $('view-msg').textContent = '';
  $('view-img').removeAttribute('src');
  $('view-img').alt = item.title;
  getPhoto(item.id).then(
    (src) => { if (current === item) $('view-img').src = src; },
    (err) => { $('view-msg').textContent = err.message; },
  );
  $('viewer').showModal();
}

$('gate-form').onsubmit = (e) => {
  e.preventDefault();
  code = $('code').value;
  busy(e.target.querySelector('button'), $('gate-msg'), async () => {
    await open();
    localStorage.setItem(KEY, code);
  });
};

$('lock').onclick = () => {
  localStorage.removeItem(KEY);
  location.reload();
};

$('add').onclick = () => openEditor(null);
$('edit').onclick = () => { $('viewer').close(); openEditor(current); };
document.querySelectorAll('[data-close]').forEach((b) => { b.onclick = () => b.closest('dialog').close(); });

$('photo').onchange = async () => {
  const file = $('photo').files[0];
  if (!file) return;
  $('editor-msg').textContent = '';
  $('save').disabled = true;
  try {
    newPhoto = await shrink(file);
    setPreview(newPhoto);
  } catch {
    newPhoto = null;
    setPreview(null);
    $('editor-msg').textContent = MESSAGES.bad_photo;
  }
  $('save').disabled = false;
};

$('editor-form').onsubmit = (e) => {
  e.preventDefault();
  const item = current;
  const title = $('title').value.trim();
  if (!title) return void ($('editor-msg').textContent = 'Give it a cute title 🎀');
  if (!item && !newPhoto) return void ($('editor-msg').textContent = 'Pick a picture first 📷');
  busy($('save'), $('editor-msg'), async () => {
    const { item: saved } = await api(item ? 'update' : 'add', { id: draftId, title, photo: newPhoto });
    if (newPhoto) photos.set(saved.id, Promise.resolve(newPhoto));
    const i = data.items.findIndex((x) => x.id === saved.id);
    if (i < 0) data.items.push(saved);
    else data.items[i] = saved;
    renderCake();
    $('editor').close();
    if (!item) hearts();
  });
};

$('remove').onclick = () => {
  const item = current;
  if (!confirm(`Delete "${item.title}" from our cake?`)) return;
  busy($('remove'), $('view-msg'), async () => {
    await api('delete', { id: item.id });
    data.items = data.items.filter((x) => x.id !== item.id);
    photos.delete(item.id);
    renderCake();
    $('viewer').close();
  });
};

$('goal-edit').onclick = () => renderGoal(true);
$('goal-form').onsubmit = (e) => {
  e.preventDefault();
  const button = e.target.querySelector('button');
  const text = $('goal-text').value.trim();
  if (!text) return;
  button.disabled = true;
  api('setGoal', { text }).then(({ goal }) => {
    data.goal = goal;
    renderGoal();
    hearts();
  }, (err) => toast(err.message)).finally(() => { button.disabled = false; });
};

// Remember this device so we only type the passcode once.
const saved = localStorage.getItem(KEY);
if (saved) {
  code = saved;
  $('code').value = saved;
  busy($('gate-form').querySelector('button'), $('gate-msg'), open);
}

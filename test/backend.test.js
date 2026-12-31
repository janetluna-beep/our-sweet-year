const test = require('node:test');
const assert = require('node:assert/strict');
const { fakeGoogle } = require('./fake-google');

const code = 'strawberry';
const photo = 'data:image/jpeg;base64,/9j/4AAQ';

function ready() {
  const g = fakeGoogle({ PASSCODE: code, EMAILS: 'a@example.com, b@example.com', SITE_URL: 'https://example.com/' });
  g.context.setup();
  g.send = (action, extra) => g.call({ action, code, ...extra });
  return g;
}

test('wrong passcode is rejected and repeated guesses lock the site', () => {
  const g = ready();
  for (let i = 0; i < 10; i++) assert.equal(g.call({ action: 'open', code: 'nope' }).error, 'bad_code');
  assert.equal(g.send('open').error, 'locked');
});

test('add, retry, edit and delete a memory', () => {
  const g = ready();
  const id = 'memory-0001';
  assert.ok(g.send('add', { id, title: '=1+1', photo }).ok);
  g.send('add', { id, title: '=1+1', photo });
  assert.deepEqual(g.send('open').items.map((i) => i.title), ['=1+1']);
  assert.equal(g.send('photo', { id }).photo, photo);

  g.send('update', { id, title: 'Trip', photo });
  assert.equal(g.send('open').items[0].title, 'Trip');
  assert.equal(g.state.files.get('file-1').trashed, true);

  assert.ok(g.send('delete', { id }).ok);
  assert.deepEqual(g.send('open').items, []);
  assert.equal(g.state.files.get('file-2').trashed, true);
});

test('bad input is refused', () => {
  const g = ready();
  assert.equal(g.send('add', { id: 'memory-0001', title: 'x', photo: 'data:text/html;base64,AAAA' }).error, 'bad_photo');
  assert.equal(g.send('add', { id: 'memory-0001', title: ' ', photo }).error, 'bad_request');
  assert.equal(g.send('toString').error, 'bad_request');
});

test('reminder is emailed to both once, only from 2028', () => {
  const g = ready();
  g.send('setGoal', { text: 'Visit Japan' });
  g.state.today = '2027-12-31';
  g.context.sendReminder();
  assert.equal(g.state.mails.length, 0);

  g.state.today = '2028-01-01';
  g.context.sendReminder();
  g.context.sendReminder();
  assert.equal(g.state.mails.length, 1);
  assert.equal(g.state.mails[0].to, 'a@example.com,b@example.com');
  assert.match(g.state.mails[0].body, /Visit Japan/);
  assert.equal(g.send('setGoal', { text: 'Changed' }).error, 'goal_locked');
});

test('running setup again keeps data and a single daily trigger', () => {
  const g = ready();
  g.send('setGoal', { text: 'Save up' });
  g.context.setup();
  assert.equal(g.state.triggers.length, 1);
  assert.equal(g.send('open').goal.text, 'Save up');
});

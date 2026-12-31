// Loads the real Code.gs with in-memory stand-ins for the Google services it uses.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

function fakeGoogle(properties = {}) {
  const state = {
    props: { ...properties },
    cache: {},
    files: new Map(),
    sheets: new Map(),
    mails: [],
    triggers: [],
    today: '2026-12-31',
  };
  // Sheets stores "'text" as plain "text".
  const cell = (v) => (typeof v === 'string' ? v.replace(/^'/, '') : v);

  function sheet(name) {
    const rows = [];
    const api = {
      rows,
      setName(n) {
        state.sheets.delete(name);
        state.sheets.set((name = n), api);
        return api;
      },
      appendRow: (r) => rows.push(r.map(cell)),
      deleteRow: (n) => rows.splice(n - 1, 1),
      getDataRange: () => ({ getValues: () => rows.map((r) => [...r]) }),
      getRange: (row, col) => ({
        setValues(values) {
          values.forEach((v, i) => {
            const target = (rows[row - 1 + i] ||= []);
            v.forEach((x, j) => (target[col - 1 + j] = cell(x)));
          });
        },
      }),
    };
    state.sheets.set(name, api);
    return api;
  }

  const spreadsheet = {
    getId: () => 'sheet-id',
    getSheets: () => [state.sheets.get('Sheet1')],
    insertSheet: sheet,
    getSheetByName: (n) => state.sheets.get(n),
  };

  const file = (id) => ({
    getId: () => id,
    getBlob: () => state.files.get(id).blob,
    setTrashed: (v) => (state.files.get(id).trashed = v),
  });

  let nextFile = 1;
  const context = {
    console,
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => state.props[k] ?? null,
        setProperty: (k, v) => (state.props[k] = v),
      }),
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => state.cache[k] ?? null,
        put: (k, v) => (state.cache[k] = v),
      }),
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    SpreadsheetApp: {
      create: () => (sheet('Sheet1'), spreadsheet),
      openById: () => spreadsheet,
      flush() {},
    },
    DriveApp: {
      createFolder: () => ({ getId: () => 'folder-id' }),
      getFolderById: () => ({
        createFile(blob) {
          const id = 'file-' + nextFile++;
          state.files.set(id, { blob, trashed: false });
          return file(id);
        },
      }),
      getFileById: file,
    },
    Utilities: {
      newBlob: (bytes) => ({ getBytes: () => bytes }),
      base64Decode: (s) => [...Buffer.from(s, 'base64')],
      base64Encode: (b) => Buffer.from(b).toString('base64'),
      formatDate: () => state.today,
    },
    Session: { getScriptTimeZone: () => 'UTC' },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ text, setMimeType() { return this; } }),
    },
    MailApp: { sendEmail: (m) => state.mails.push(m) },
    ScriptApp: {
      getProjectTriggers: () => [...state.triggers],
      deleteTrigger: (t) => state.triggers.splice(state.triggers.indexOf(t), 1),
      newTrigger(handler) {
        const builder = {
          timeBased: () => builder,
          everyDays: () => builder,
          atHour: () => builder,
          create: () => state.triggers.push({ getHandlerFunction: () => handler }),
        };
        return builder;
      },
    },
  };

  vm.createContext(context);
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../apps-script/Code.gs'), 'utf8'), context);

  const call = (body) => JSON.parse(context.doPost({ postData: { contents: JSON.stringify(body) } }).text);
  return { state, context, call };
}

module.exports = { fakeGoogle };

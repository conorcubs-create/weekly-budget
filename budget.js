const encoder = new TextEncoder();
const decoder = new TextDecoder();
const iterations = 600000;
export const maxFile = 4 * 1024 * 1024;
export const blank = () => ({version:1, entries:[], bills:[], goals:[], paid:[], contributions:[]});

const encode = bytes => btoa(Array.from(new Uint8Array(bytes), n => String.fromCharCode(n)).join(''));
const decode = text => Uint8Array.from(atob(text), c => c.charCodeAt(0));

export async function derive(passphrase, salt = encode(crypto.getRandomValues(new Uint8Array(16)))) {
  const material = await crypto.subtle.importKey('raw', encoder.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const key = await crypto.subtle.deriveKey(
    {name:'PBKDF2', hash:'SHA-256', salt:decode(salt), iterations}, material,
    {name:'AES-GCM', length:256}, false, ['encrypt','decrypt']);
  return {key, salt};
}

export async function seal(data, session) {
  validate(data);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ciphertext = await crypto.subtle.encrypt({name:'AES-GCM', iv}, session.key,
    encoder.encode(JSON.stringify(data)));
  const backup = JSON.stringify({format:'weekly-budget', version:1, salt:session.salt,
    iv:encode(iv), data:encode(ciphertext)});
  if (backup.length > maxFile) throw new Error('The budget is too large to save. Remove some records.');
  return backup;
}

export async function unlock(raw, passphrase) {
  if (raw.length > maxFile) throw new Error('Backup exceeds the size limit.');
  let envelope;
  try {
    envelope = JSON.parse(raw);
    if (envelope.format !== 'weekly-budget' || envelope.version !== 1 ||
        typeof envelope.salt !== 'string' || envelope.salt.length !== 24 ||
        typeof envelope.iv !== 'string' || envelope.iv.length !== 16 ||
        typeof envelope.data !== 'string' || decode(envelope.salt).length !== 16 ||
        decode(envelope.iv).length !== 12 || decode(envelope.data).length < 16) throw Error();
  } catch {
    throw new Error('Choose an encrypted Weekly Budget version 1 backup.');
  }
  const session = await derive(passphrase, envelope.salt);
  let data;
  try {
    const bytes = await crypto.subtle.decrypt({name:'AES-GCM', iv:decode(envelope.iv)},
      session.key, decode(envelope.data));
    data = JSON.parse(decoder.decode(bytes));
  } catch {
    throw new Error('The passphrase is incorrect or the backup is damaged.');
  }
  validate(data);
  return {session, data};
}

const day = 86400000;
const iso = time => new Date(time).toISOString().slice(0,10);
const timestamp = date => Date.parse(date + 'T00:00:00Z');
const validDate = date => typeof date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
  date >= '1900-01-01' && date <= '9998-12-31' && Number.isFinite(timestamp(date)) && iso(timestamp(date)) === date;
export const shift = (date, days) => iso(timestamp(date) + days * day);
export function monday(date) {
  return shift(date, -((new Date(timestamp(date)).getUTCDay() + 6) % 7));
}
export const intervalNames = {weekly:'Weekly', biweekly:'Every two weeks', monthly:'Monthly', yearly:'Yearly'};

function due(bill, date) {
  if (date < bill.date) return false;
  if (bill.repeat === 'weekly' || bill.repeat === 'biweekly') {
    const period = bill.repeat === 'weekly' ? 7 : 14;
    return (timestamp(date) - timestamp(bill.date)) % (period * day) === 0;
  }
  const [year, month, number] = date.split('-').map(Number);
  const [, firstMonth, firstDay] = bill.date.split('-').map(Number);
  return (bill.repeat === 'monthly' || firstMonth === month) &&
    number === Math.min(firstDay, new Date(Date.UTC(year, month, 0)).getUTCDate());
}

export function weekData(data, start, end = shift(start,6)) {
  const inWeek = item => item.date >= start && item.date <= end;
  const paid = data.paid.filter(inWeek);
  const paidKeys = new Set(paid.map(item => item.bill + ':' + item.date));
  const days = (timestamp(end) - timestamp(start)) / day + 1;
  const upcoming = Array.from({length:days}, (_,i) => shift(start,i)).flatMap(date =>
    data.bills.filter(bill => due(bill,date) && !paidKeys.has(bill.id + ':' + date))
      .map(bill => ({...bill,date})));
  const entries = data.entries.filter(inWeek);
  const contributions = data.contributions.filter(inWeek);
  const income = sum(entries.filter(item => item.kind === 'income'));
  const expenses = sum(entries.filter(item => item.kind === 'expense')) + sum(paid) + sum(upcoming);
  const savings = sum(contributions);
  return {entries, paid, upcoming, contributions, income, expenses, savings, remaining:income-expenses-savings};
}

export const sum = list => list.reduce((total, item) => total + item.amount, 0);
const name = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 100;
const id = value => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const amount = value => Number.isInteger(value) && value > 0 && value <= 999999999;
function validate(data) {
  const rules = {
    entries: r => validDate(r.date) && ['income','expense'].includes(r.kind),
    bills: r => validDate(r.date) && Object.hasOwn(intervalNames,r.repeat),
    goals: () => true,
    paid: r => validDate(r.date) && id(r.bill),
    contributions: r => validDate(r.date) && id(r.goal)
  };
  if (data?.version !== 1) throw new Error('Unsupported budget format.');
  const ids = new Set();
  const paidDates = new Set();
  for (const [key,test] of Object.entries(rules)) {
    if (!Array.isArray(data[key])) throw new Error('The backup contains invalid budget records.');
    for (const row of data[key]) {
      if (!row || !id(row.id) || ids.has(row.id) || !name(row.name) || !amount(row.amount) || !test(row))
        throw new Error('The backup contains invalid budget records.');
      ids.add(row.id);
      if (key === 'paid') {
        const occurrence = row.bill + ':' + row.date;
        if (paidDates.has(occurrence)) throw new Error('The backup contains duplicate bill payments.');
        paidDates.add(occurrence);
      }
    }
  }
}

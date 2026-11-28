import {blank, derive, seal, unlock, maxFile, monday, shift, intervalNames, weekData, sum} from './budget.js';

const $ = id => document.getElementById(id);
const storageKey = 'weekly-budget:v1:' + new URL('./',location.href).pathname;
const currency = new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'});
const money = cents => currency.format(cents / 100);
const order = (a,b) => a.date.localeCompare(b.date);
const localToday = () => {
  const now = new Date();
  return [now.getFullYear(),now.getMonth()+1,now.getDate()].map(n => String(n).padStart(2,'0')).join('-');
};
const access = $('access');
const password = access.elements.password;
const confirmation = access.elements.confirmation;
const incomeForm = $('income-form');
const monthName = new Intl.DateTimeFormat('en-US',{month:'long',year:'numeric',timeZone:'UTC'});
let snapshot = null;
let session;
let data;
let busy = false;
let restoreFile;
let editingIncome;
let incomeCard;

function read() {
  return localStorage.getItem(storageKey);
}

async function write(next, key = session) {
  const encrypted = await seal(next,key);
  await navigator.locks.request(storageKey, () => {
    if (read() !== snapshot) throw new Error('This budget changed in another tab. Lock and unlock before trying again.');
    localStorage.setItem(storageKey, encrypted);
  });
  snapshot = encrypted;
  data = next;
}

async function run(operation) {
  if (busy) return;
  busy = true;
  const buttons = [...document.querySelectorAll('button')];
  buttons.forEach(button => {button.disabled = true;});
  $('notice').textContent = '';
  try {
    await operation();
  } catch (error) {
    $('notice').textContent = error.name === 'QuotaExceededError' ?
      'Browser storage is full. Your previous budget is still saved.' : error.message;
  } finally {
    busy = false;
    buttons.forEach(button => {button.disabled = false;});
  }
}

function gate() {
  const exists = read() !== null;
  $('gate-title').textContent = restoreFile ? 'Restore backup' : exists ? 'Unlock your budget' : 'Create your budget';
  $('access-button').textContent = restoreFile ? 'Restore and unlock' : exists ? 'Unlock' : 'Create budget';
  $('confirmation').hidden = exists || Boolean(restoreFile);
  confirmation.required = !exists && !restoreFile;
  password.minLength = confirmation.required ? 12 : 1;
  password.autocomplete = confirmation.required ? 'new-password' : 'current-password';
  $('gate-help').textContent = restoreFile ? 'Enter the passphrase from this backup. Restore replaces the budget on this browser.' :
    exists ? 'Your encrypted budget is saved in this browser.' :
      'Use at least 12 characters. Keep your passphrase somewhere safe. It cannot be recovered.';
  $('cancel-restore').hidden = !restoreFile;
  $('gate').hidden = false;
  $('budget').hidden = true;
  $('lock').hidden = true;
}

function show() {
  $('gate').hidden = true;
  $('budget').hidden = false;
  $('lock').hidden = false;
  const today = localToday();
  const dates = [...data.entries,...data.paid,...data.contributions,...data.bills].map(item => item.date).sort();
  const [first,last] = monthBounds(today);
  const plannedDates = [...dates,...weekData(data,first,last).upcoming.map(item => item.date)].sort();
  const currentMonth = plannedDates.filter(date => date >= first && date <= last);
  const currentWeek = monday(today);
  const startingDate = currentMonth.some(date => date >= currentWeek && date <= shift(currentWeek,6)) ? today :
    currentMonth.find(date => date >= today) ?? currentMonth.at(-1) ??
    plannedDates.find(date => date >= today) ?? plannedDates.at(-1) ?? today;
  selectDate(startingDate);
}

function clearPrivateView() {
  data = undefined;
  session = undefined;
  snapshot = null;
  $('income-panel').hidden = true;
  incomeCard = undefined;
  for (const id of ['totals','week-entries','week-label','month-totals','month-weeks',
    'income-month','income-entries','bills','goals','history']) $(id).replaceChildren();
  for (const id of ['entry','bill','goal','access']) $(id).reset();
  $('week').value = localToday();
  $('entry').elements.date.value = localToday();
  $('bill').elements.date.value = localToday();
  resetIncome(localToday());
}

access.addEventListener('submit', event => {
  event.preventDefault();
  void run(async () => {
    snapshot = read();
    const passphrase = password.value;
    try {
      if (restoreFile) {
        const result = await unlock(await restoreFile.text(), passphrase);
        if (snapshot !== null && !confirm('Replace the budget saved in this browser with this backup?')) return;
        await write(result.data,result.session);
        session = result.session;
        restoreFile = undefined;
      } else if (snapshot === null) {
        if (passphrase.length < 12 || passphrase !== confirmation.value)
          throw new Error('Use at least 12 characters and enter the same passphrase twice.');
        const key = await derive(passphrase);
        await write(blank(),key);
        session = key;
      } else {
        ({data,session} = await unlock(snapshot,passphrase));
      }
      show();
    } finally {
      access.reset();
    }
  });
});

function lock() {
  restoreFile = undefined;
  clearPrivateView();
  gate();
  $('notice').textContent = '';
  password.focus();
}

$('lock').addEventListener('click', () => {if (!busy) lock();});
$('cancel-restore').addEventListener('click', () => {if (!busy) lock();});
for (const id of ['import','restore']) {
  $(id).addEventListener('change', () => {
    const file = $(id).files[0];
    $(id).value = '';
    if (!file || busy) return;
    if (file.size > maxFile) {
      $('notice').textContent = 'Backup exceeds the 4 MiB size limit.';
      return;
    }
    lock();
    restoreFile = file;
    gate();
  });
}
$('export').addEventListener('click', () => {
  if (busy || !snapshot) return;
  if (read() !== snapshot) {
    $('notice').textContent = 'This budget changed in another tab. Lock and unlock to download the latest backup.';
    return;
  }
  const url = URL.createObjectURL(new Blob([snapshot],{type:'application/json'}));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'weekly-budget-backup.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
});
addEventListener('storage', event => {
  if (event.key === storageKey || event.key === null) {
    if (data) $('notice').textContent = 'This budget changed in another tab. Lock and unlock to see the latest version.';
    else if (!busy) gate();
  }
});

function element(tag,text) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  return node;
}

function change(edit, afterSave = () => {}) {
  void run(async () => {
    const next = structuredClone(data);
    edit(next);
    await write(next);
    afterSave();
    render();
  });
}

function button(label,action) {
  const node = element('button',label);
  node.type = 'button';
  node.addEventListener('click',action);
  return node;
}

function record(list,label,actionLabel,action) {
  const row = element('li');
  row.append(element('span',label));
  if (action) row.append(button(actionLabel,action));
  list.append(row);
}

function remove(collection,item,message,afterSave) {
  return () => {
    if (busy || !confirm(message)) return;
    change(next => {next[collection] = next[collection].filter(row => row.id !== item.id);},afterSave);
  };
}

function add(collection,item,afterSave) {
  change(next => next[collection].push({id:crypto.randomUUID(),...item}),afterSave);
}

for (const [id,collection] of [['entry','entries'],['bill','bills'],['goal','goals']]) {
  const form = $(id);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const fields = new FormData(form);
    const item = {name:fields.get('name').trim(),amount:Math.round(Number(fields.get('amount'))*100)};
    if (id === 'entry') item.kind = 'expense';
    for (const key of ['date','repeat']) {
      if (fields.has(key)) item[key] = fields.get(key);
    }
    add(collection,item,() => {
      form.reset();
      if (item.date) form.elements.date.value = item.date;
      if (id === 'entry') selectDate(item.date,false);
    });
  });
}

$('week').addEventListener('change', () => {
  if (!data || !$('week').value || !$('week').validity.valid) return;
  selectDate($('week').value);
});

$('month').addEventListener('change', () => {
  const month = $('month').value;
  if (!data || !/^\d{4}-(0[1-9]|1[0-2])$/.test(month) ||
    month < '1900-01' || month > '9998-12') return;
  selectDate(month + '-01');
});

function setIncomeOpen(open) {
  $('income-panel').hidden = !open;
  incomeCard.setAttribute('aria-expanded',String(open));
  if (!open) {
    resetIncome($('week').value);
    incomeCard.focus();
  }
}
$('income-close').addEventListener('click', () => setIncomeOpen(false));

function resetIncome(date) {
  editingIncome = undefined;
  incomeForm.reset();
  incomeForm.elements.date.value = date;
  $('income-save').textContent = 'Add income';
  $('income-cancel').hidden = true;
}

function selectDate(date, redraw = true) {
  $('week').value = date;
  $('month').value = date.slice(0,7);
  $('entry').elements.date.value = date;
  if (editingIncome || !incomeForm.elements.name.value) resetIncome(date);
  if (redraw) render();
}

$('income-cancel').addEventListener('click', () => resetIncome($('week').value));
incomeForm.addEventListener('submit', event => {
  event.preventDefault();
  const fields = new FormData(incomeForm);
  const item = {kind:'income',name:fields.get('name').trim(),date:fields.get('date'),
    amount:Math.round(Number(fields.get('amount'))*100)};
  const saved = () => {
    resetIncome(item.date);
    selectDate(item.date,false);
  };
  if (editingIncome) {
    const id = editingIncome;
    change(next => {
      next.entries = next.entries.map(entry => entry.id === id ? {...entry,...item} : entry);
    },saved);
  } else {
    add('entries',item,saved);
  }
});

function summary(list, totals, manageIncome = false) {
  list.replaceChildren();
  for (const [label,total] of [['Income',totals.income],['Expenses & bills',totals.expenses],
    ['Recorded savings',totals.savings],
    [totals.remaining < 0 ? 'Planned shortfall' : 'Available to save',Math.abs(totals.remaining)]]) {
    const editable = manageIncome && label === 'Income';
    const tile = editable ? button('',() => setIncomeOpen($('income-panel').hidden)) : element('div');
    tile.className = 'summary-tile';
    tile.append(element('span',label),element('strong',money(total)));
    if (editable) {
      tile.append(element('span','Manage income'));
      tile.setAttribute('aria-controls','income-panel');
      tile.setAttribute('aria-expanded',String(!$('income-panel').hidden));
      incomeCard = tile;
    }
    list.append(tile);
  }
}

function monthBounds(date) {
  const first = date.slice(0,7) + '-01';
  return [first,shift(shift(first,32).slice(0,7) + '-01',-1)];
}

function renderMonth(chosen, start) {
  const [first,last] = monthBounds(chosen);
  summary($('month-totals'),weekData(data,first,last),true);
  const weeks = $('month-weeks');
  weeks.replaceChildren();
  for (let date = monday(first); date <= last; date = shift(date,7)) {
    const weekStart = date < first ? first : date;
    const weekEnd = shift(date,6) > last ? last : shift(date,6);
    const option = button(weekStart.slice(-2) + '–' + weekEnd.slice(-2),
      () => {
        if (date === start) return;
        selectDate(weekStart);
        weeks.querySelector('[aria-pressed="true"]').focus();
      });
    option.setAttribute('aria-label','Week of ' + weekStart + ' through ' + weekEnd);
    option.setAttribute('aria-pressed',String(date === start));
    weeks.append(option);
  }
  const label = monthName.format(new Date(first + 'T00:00:00Z'));
  const incomes = data.entries.filter(item => item.kind === 'income' && item.date >= first && item.date <= last)
    .sort(order);
  $('income-month').textContent = label + ' income · ' + money(sum(incomes));
  const list = $('income-entries');
  list.replaceChildren();
  if (!incomes.length) record(list,'No income entered for this month.');
  for (const item of incomes) {
    const row = element('li');
    row.append(element('span',item.date + ' · ' + item.name + ' · ' + money(item.amount)));
    const actions = element('div');
    actions.className = 'row-actions';
    actions.append(button('Edit',() => {
      editingIncome = item.id;
      incomeForm.elements.name.value = item.name;
      incomeForm.elements.date.value = item.date;
      incomeForm.elements.amount.value = (item.amount / 100).toFixed(2);
      $('income-save').textContent = 'Save income';
      $('income-cancel').hidden = false;
      incomeForm.elements.name.focus();
    }),button('Remove',remove('entries',item,'Remove income for ' + item.name + '?',() => {
      if (editingIncome === item.id) resetIncome(chosen);
    })));
    row.append(actions);
    list.append(row);
  }
}

function render() {
  const chosen = $('week').validity.valid && $('week').value || localToday();
  const start = monday(chosen);
  const week = weekData(data,start);
  $('week-label').textContent = start + ' to ' + shift(start,6);
  summary($('totals'),week);
  renderMonth(chosen,start);
  const rows = [
    ...week.entries.filter(item => item.kind === 'expense')
      .map(item => ({item,type:item.kind,collection:'entries'})),
    ...week.paid.map(item => ({item,type:'Bill paid',collection:'paid'})),
    ...week.upcoming.map(item => ({item,type:'Bill due'})),
    ...week.contributions.map(item => ({item,type:'Savings',collection:'contributions'}))
  ].sort((a,b) => order(a.item,b.item));
  $('week-entries').replaceChildren();
  if (!rows.length) record($('week-entries'),'No entries or bills this week.');
  for (const {item,type,collection} of rows) {
    const label = item.date + ' · ' + item.name + ' · ' + money(item.amount) + ' · ' + type;
    if (!collection) {
      record($('week-entries'),label,'Mark paid',() => add('paid',
        {bill:item.id,name:item.name,date:item.date,amount:item.amount}));
    } else {
      const action = collection === 'paid' ? 'Undo payment' : 'Remove';
      record($('week-entries'),label,action,remove(collection,item,action + ' for ' + item.name + '?'));
    }
  }

  $('bills').replaceChildren();
  if (!data.bills.length) record($('bills'),'No recurring bills.');
  for (const bill of [...data.bills].sort(order)) {
    record($('bills'),bill.name + ' · ' + money(bill.amount) + ' · ' + intervalNames[bill.repeat] +
      ' from ' + bill.date,'Remove',remove('bills',bill,'Remove this schedule? Saved payments stay in history.'));
  }

  $('goals').replaceChildren();
  if (!data.goals.length) $('goals').append(element('p','No savings goals.'));
  for (const goal of data.goals) {
    const card = element('article');
    const saved = sum(data.contributions.filter(item => item.goal === goal.id));
    const progress = element('progress');
    progress.max = goal.amount;
    progress.value = Math.min(saved,goal.amount);
    progress.setAttribute('aria-label','Progress for ' + goal.name);
    const form = element('form');
    const label = element('label','Contribution (USD)');
    const input = element('input');
    Object.assign(input,{type:'number',min:'0.01',max:'9999999.99',step:'0.01',required:true});
    label.append(input);
    const dateLabel = element('label','Date');
    const date = element('input');
    Object.assign(date,{type:'date',min:'1900-01-01',max:'9998-12-31',value:chosen,required:true});
    dateLabel.append(date);
    form.append(label,dateLabel,element('button','Record contribution'));
    form.addEventListener('submit',event => {
      event.preventDefault();
      add('contributions',{goal:goal.id,name:goal.name,date:date.value,amount:Math.round(Number(input.value)*100)});
    });
    const deleteGoal = button('Remove goal',remove('goals',goal,'Remove this goal? Saved contributions stay in history.'));
    deleteGoal.className = 'secondary';
    card.append(element('h3',goal.name),element('p',money(saved) + ' saved of ' + money(goal.amount)),
      progress,form,deleteGoal);
    $('goals').append(card);
  }

  const history = [
    ...data.entries.map(item => ({...item,type:item.kind})),
    ...data.paid.map(item => ({...item,type:'Bill paid'})),
    ...data.contributions.map(item => ({...item,type:'Savings'}))
  ].sort((a,b) => order(b,a));
  $('history').replaceChildren();
  if (!history.length) record($('history'),'No recorded activity.');
  for (const item of history) {
    record($('history'),item.date + ' · ' + item.name + ' · ' + money(item.amount) + ' · ' + item.type);
  }
}

if (!crypto.subtle || !navigator.locks || !('serviceWorker' in navigator)) {
  $('gate').hidden = true;
  $('offline').textContent = 'Open on HTTPS or localhost in a supported browser.';
  $('notice').textContent = 'This browser context cannot support encrypted budget storage and offline access.';
} else {
  try {
    clearPrivateView();
    gate();
  } catch {
    $('gate').hidden = true;
    $('notice').textContent = 'Browser storage is unavailable. Allow site data to use this budget.';
  }
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
    .then(() => { $('offline').textContent = 'Ready for offline use'; })
    .catch(() => { $('offline').textContent = 'Offline setup failed. Reload while connected to retry.'; });
}

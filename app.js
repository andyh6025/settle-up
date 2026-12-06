import { computeBalances, settleUp } from './settle.js';

const STORAGE_KEY = 'settle-up-state';

const AVATAR_COLORS = [
  '#ef4444', '#f97316', '#10b981', '#0ea5e9',
  '#6366f1', '#a855f7', '#ec4899', '#14b8a6',
];
const CONFETTI_COLORS = ['#6c5ce7', '#ff6bcb', '#feca57', '#1dd1a1', '#48dbfb', '#ff6b6b'];

const els = {
  personForm: document.querySelector('#person-form'),
  nameInput: document.querySelector('#name-input'),
  nameError: document.querySelector('#name-error'),
  roster: document.querySelector('#roster'),
  rosterEmpty: document.querySelector('#roster-empty'),
  rosterError: document.querySelector('#roster-error'),
  expenseForm: document.querySelector('#expense-form'),
  expenseFields: document.querySelector('#expense-fields'),
  expenseHint: document.querySelector('#expense-hint'),
  description: document.querySelector('#expense-description'),
  amount: document.querySelector('#expense-amount'),
  payer: document.querySelector('#expense-payer'),
  participantList: document.querySelector('#participant-list'),
  expenseError: document.querySelector('#expense-error'),
  expenseList: document.querySelector('#expense-list'),
  expenseEmpty: document.querySelector('#expense-empty'),
  balancesList: document.querySelector('#balances-list'),
  balancesEmpty: document.querySelector('#balances-empty'),
  settleList: document.querySelector('#settle-list'),
  settleEmpty: document.querySelector('#settle-empty'),
};

// Canvas used only for the confetti celebration.
const confettiCanvas = document.createElement('canvas');
confettiCanvas.className = 'confetti';
confettiCanvas.setAttribute('aria-hidden', 'true');
document.body.append(confettiCanvas);

let participantInputs = [];
let newestId = null; // the item that should "pop" in on the next render
let state = loadState();

function emptyState() {
  return { version: 1, people: [], expenses: [] };
}

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyState();

    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.people)) return emptyState();

    const people = parsed.people.filter(
      (person) =>
        person &&
        typeof person.id === 'string' &&
        typeof person.name === 'string'
    );
    const ids = new Set(people.map((person) => person.id));

    const expenses = (Array.isArray(parsed.expenses) ? parsed.expenses : [])
      .filter(
        (expense) =>
          expense &&
          typeof expense.id === 'string' &&
          typeof expense.description === 'string' &&
          Number.isSafeInteger(expense.amountCents) &&
          expense.amountCents > 0 &&
          typeof expense.payerId === 'string' &&
          ids.has(expense.payerId) &&
          Array.isArray(expense.participantIds)
      )
      .map((expense) => ({
        ...expense,
        participantIds: expense.participantIds.filter((id) => ids.has(id)),
      }))
      .filter((expense) => expense.participantIds.length > 0);

    return { version: 1, people, expenses };
  } catch {
    return emptyState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function makeId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `x-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function parseAmountToCents(raw) {
  const value = raw.trim();
  if (!value) return null;

  const valid = /^\$?(?:\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{1,2}))?$/.test(value);
  if (!valid) return null;

  const [whole, fraction = ''] = value.replace(/[$,]/g, '').split('.');
  const cents = Number(whole) * 100 + Number((fraction + '00').slice(0, 2));

  if (!Number.isSafeInteger(cents) || cents <= 0) return null;
  return cents;
}

function formatCents(cents) {
  return (cents / 100).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
}

function showError(element, message) {
  element.textContent = message;
  element.hidden = false;
}

function clearError(element) {
  element.textContent = '';
  element.hidden = true;
}

// A colored circle with the person's first initial. The color comes from the
// name, so the same person always gets the same color.
function makeAvatar(name) {
  const el = document.createElement('span');
  el.className = 'avatar';
  el.setAttribute('aria-hidden', 'true');
  el.textContent = (name.trim()[0] || '?').toUpperCase();

  let hash = 0;
  for (const ch of name.toLowerCase()) {
    hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  }
  el.style.backgroundColor = AVATAR_COLORS[hash % AVATAR_COLORS.length];
  return el;
}

function launchConfetti() {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  confettiCanvas.width = width * dpr;
  confettiCanvas.height = height * dpr;

  const ctx = confettiCanvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const pieces = Array.from({ length: 150 }, () => ({
    x: width / 2 + (Math.random() - 0.5) * 200,
    y: height * 0.35,
    vx: (Math.random() - 0.5) * 14,
    vy: Math.random() * -12 - 4,
    size: 6 + Math.random() * 6,
    color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
    rotation: Math.random() * Math.PI,
    spin: (Math.random() - 0.5) * 0.4,
  }));

  let frame = 0;
  function tick() {
    ctx.clearRect(0, 0, width, height);

    for (const p of pieces) {
      p.vy += 0.35; // gravity
      p.vx *= 0.99; // air drag
      p.x += p.vx;
      p.y += p.vy;
      p.rotation += p.spin;

      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rotation);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 2, p.size, p.size * 0.6);
      ctx.restore();
    }

    frame += 1;
    if (frame < 180) {
      requestAnimationFrame(tick);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
  }
  tick();
}

function renderRoster() {
  els.roster.replaceChildren();

  for (const person of state.people) {
    const item = document.createElement('li');
    item.className = 'roster-item';
    if (person.id === newestId) item.classList.add('is-new');

    const name = document.createElement('span');
    name.className = 'roster-name';
    name.textContent = person.name;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn-remove';
    remove.dataset.id = person.id;
    remove.textContent = 'Remove';
    remove.setAttribute('aria-label', `Remove ${person.name}`);

    item.append(makeAvatar(person.name), name, remove);
    els.roster.append(item);
  }

  els.rosterEmpty.hidden = state.people.length > 0;
}

function renderExpenseControls() {
  els.payer.replaceChildren();
  for (const person of state.people) {
    const option = document.createElement('option');
    option.value = person.id;
    option.textContent = person.name;
    els.payer.append(option);
  }

  els.participantList.replaceChildren();
  participantInputs = [];
  for (const person of state.people) {
    const label = document.createElement('label');
    label.className = 'check';

    const box = document.createElement('input');
    box.type = 'checkbox';
    box.value = person.id;
    box.checked = true;

    const name = document.createElement('span');
    name.textContent = person.name;

    label.append(box, name);
    els.participantList.append(label);
    participantInputs.push(box);
  }

  const noPeople = state.people.length === 0;
  els.expenseFields.disabled = noPeople;
  els.expenseHint.hidden = !noPeople;
}

function renderExpenses() {
  els.expenseList.replaceChildren();

  const names = new Map(state.people.map((person) => [person.id, person.name]));

  for (const expense of state.expenses) {
    const item = document.createElement('li');
    item.className = 'expense-item';
    if (expense.isPayment) item.classList.add('is-payment');
    if (expense.id === newestId) item.classList.add('is-new');

    const top = document.createElement('div');
    top.className = 'expense-top';

    const description = document.createElement('span');
    description.className = 'expense-desc';
    description.textContent = expense.isPayment
      ? `\u{1F4B8} ${expense.description}`
      : expense.description;

    const amount = document.createElement('span');
    amount.className = 'expense-amount';
    amount.textContent = formatCents(expense.amountCents);

    top.append(description, amount);

    const payerName = names.get(expense.payerId) ?? 'Unknown';
    const shared = expense.participantIds
      .map((id) => names.get(id))
      .filter(Boolean)
      .join(', ');

    const meta = document.createElement('p');
    meta.className = 'expense-meta';
    meta.textContent = expense.isPayment
      ? `${payerName} paid back ${shared}`
      : `Paid by ${payerName} · Shared by ${shared}`;

    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'btn-remove';
    remove.dataset.id = expense.id;
    remove.textContent = 'Delete';
    remove.setAttribute('aria-label', `Delete ${expense.description}`);

    item.append(top, meta, remove);
    els.expenseList.append(item);
  }

  els.expenseEmpty.hidden = state.expenses.length > 0;
}

function renderBalances() {
  const hasExpenses = state.expenses.length > 0;
  els.balancesList.replaceChildren();
  els.balancesEmpty.hidden = hasExpenses;
  if (!hasExpenses) return;

  const balances = computeBalances(state.people, state.expenses);
  // The biggest balance fills its bar completely; the others scale from it.
  const biggest = Math.max(1, ...balances.map((b) => Math.abs(b.balanceCents)));

  for (const balance of balances) {
    const item = document.createElement('li');
    item.className = 'balance-item';

    const name = document.createElement('span');
    name.className = 'balance-name';
    name.textContent = balance.name;

    const amount = document.createElement('span');
    amount.className = 'balance-amount';

    const status = document.createElement('span');
    status.className = 'balance-status';

    const track = document.createElement('div');
    track.className = 'balance-track';
    const fill = document.createElement('div');
    fill.className = 'balance-fill';
    track.append(fill);

    if (balance.balanceCents > 0) {
      amount.classList.add('positive');
      fill.classList.add('positive');
      amount.textContent = `+${formatCents(balance.balanceCents)}`;
      status.textContent = 'is owed';
    } else if (balance.balanceCents < 0) {
      amount.classList.add('negative');
      fill.classList.add('negative');
      amount.textContent = `-${formatCents(-balance.balanceCents)}`;
      status.textContent = 'owes';
    } else {
      amount.classList.add('settled');
      amount.textContent = formatCents(0);
      status.textContent = 'is settled up \u2728';
    }

    item.append(makeAvatar(balance.name), name, amount, status, track);
    els.balancesList.append(item);

    // Set the width one frame later so the bar animates from empty.
    const percent = (Math.abs(balance.balanceCents) / biggest) * 100;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        fill.style.width = `${percent}%`;
      });
    });
  }
}

function renderSettleUp() {
  const transfers = settleUp(state.people, state.expenses);

  els.settleList.replaceChildren();
  els.settleEmpty.hidden = transfers.length > 0;

  if (transfers.length === 0) {
    els.settleEmpty.textContent =
      state.expenses.length === 0
        ? 'Nothing to settle yet.'
        : '\u{1F389} All settled up!';
    return;
  }

  for (const transfer of transfers) {
    const item = document.createElement('li');
    item.className = 'transfer-item';

    const text = document.createElement('span');
    text.className = 'transfer-text';
    text.append(
      makeAvatar(transfer.fromName),
      `${transfer.fromName} pays ${transfer.toName}`
    );

    const amount = document.createElement('span');
    amount.className = 'transfer-amount';
    amount.textContent = formatCents(transfer.amountCents);

    const paid = document.createElement('button');
    paid.type = 'button';
    paid.className = 'btn-paid';
    paid.dataset.from = transfer.fromName;
    paid.dataset.to = transfer.toName;
    paid.dataset.cents = String(transfer.amountCents);
    paid.textContent = 'Mark as paid \u2713';
    paid.setAttribute(
      'aria-label',
      `Mark ${transfer.fromName} paying ${transfer.toName} ${formatCents(transfer.amountCents)} as paid`
    );

    item.append(text, amount, paid);
    els.settleList.append(item);
  }
}

function render() {
  renderRoster();
  renderExpenseControls();
  renderExpenses();
  renderBalances();
  renderSettleUp();
  newestId = null;
}

function addPerson(rawName) {
  const name = rawName.trim();

  if (!name) {
    showError(els.nameError, 'Enter a name.');
    els.nameInput.setAttribute('aria-invalid', 'true');
    els.nameInput.focus();
    return;
  }

  const duplicate = state.people.some(
    (person) => person.name.toLowerCase() === name.toLowerCase()
  );

  if (duplicate) {
    showError(els.nameError, `${name} is already on the list.`);
    els.nameInput.setAttribute('aria-invalid', 'true');
    els.nameInput.focus();
    return;
  }

  const person = { id: makeId(), name };
  state.people.push(person);
  newestId = person.id;
  saveState();
  render();
  clearError(els.nameError);
  clearError(els.rosterError);
  els.nameInput.removeAttribute('aria-invalid');
  els.personForm.reset();
  els.nameInput.focus();
}

function removePerson(id) {
  const used = state.expenses.some(
    (expense) =>
      expense.payerId === id || expense.participantIds.includes(id)
  );

  if (used) {
    const person = state.people.find((candidate) => candidate.id === id);
    showError(
      els.rosterError,
      `${person ? person.name : 'That roommate'} is on an expense. Delete it first.`
    );
    return;
  }

  state.people = state.people.filter((person) => person.id !== id);
  saveState();
  clearError(els.rosterError);
  render();
}

function addExpense({ description, amount, payerId, participantIds }) {
  const cleanDescription = description.trim();
  if (!cleanDescription) {
    showError(els.expenseError, 'Enter a description.');
    els.description.focus();
    return;
  }

  const amountCents = parseAmountToCents(amount);
  if (amountCents === null) {
    showError(els.expenseError, 'Enter a positive amount like 12.50.');
    els.amount.focus();
    return;
  }

  const payerExists = state.people.some((person) => person.id === payerId);
  if (!payerExists) {
    showError(els.expenseError, 'Choose who paid.');
    return;
  }

  if (participantIds.length === 0) {
    showError(els.expenseError, 'Choose at least one roommate to share it.');
    return;
  }

  const expense = {
    id: makeId(),
    description: cleanDescription,
    amountCents,
    payerId,
    participantIds,
    createdAt: new Date().toISOString(),
  };
  state.expenses.unshift(expense);
  newestId = expense.id;

  saveState();
  clearError(els.expenseError);
  els.description.value = '';
  els.amount.value = '';
  render();
  els.description.focus();
}

function removeExpense(id) {
  state.expenses = state.expenses.filter((expense) => expense.id !== id);
  saveState();
  render();
}

// "Mark as paid" is saved as a small expense: the payer covers the full amount
// and only the person being paid shares it. That cancels out the debt, so the
// balance math in settle.js doesn't need to change.
function markPaid(fromName, toName, amountCents) {
  const from = state.people.find((person) => person.name === fromName);
  const to = state.people.find((person) => person.name === toName);
  if (!from || !to || !Number.isSafeInteger(amountCents) || amountCents <= 0) return;

  const payment = {
    id: makeId(),
    description: `Payment: ${from.name} \u2192 ${to.name}`,
    amountCents,
    payerId: from.id,
    participantIds: [to.id],
    isPayment: true,
    createdAt: new Date().toISOString(),
  };
  state.expenses.unshift(payment);
  newestId = payment.id;

  saveState();
  render();

  if (settleUp(state.people, state.expenses).length === 0) {
    launchConfetti();
  }
}

els.personForm.addEventListener('submit', (event) => {
  event.preventDefault();
  addPerson(els.nameInput.value);
});

els.roster.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-id]');
  if (button) removePerson(button.dataset.id);
});

els.nameInput.addEventListener('input', () => {
  if (!els.nameError.hidden) {
    clearError(els.nameError);
    els.nameInput.removeAttribute('aria-invalid');
  }
});

els.expenseForm.addEventListener('submit', (event) => {
  event.preventDefault();
  addExpense({
    description: els.description.value,
    amount: els.amount.value,
    payerId: els.payer.value,
    participantIds: participantInputs
      .filter((input) => input.checked)
      .map((input) => input.value),
  });
});

els.expenseList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-id]');
  if (!button) return;

  // Play the slide-out animation, then actually delete.
  button.closest('li')?.classList.add('leaving');
  setTimeout(() => removeExpense(button.dataset.id), 200);
});

els.settleList.addEventListener('click', (event) => {
  const button = event.target.closest('button[data-from]');
  if (button) {
    markPaid(button.dataset.from, button.dataset.to, Number(button.dataset.cents));
  }
});

render();

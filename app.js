// ---------- Storage ----------

const STORAGE_KEY = 'cycleCalendarData_v1';

const COLOR_PRESETS = ['#c1567b', '#b23a6b', '#e08a6f', '#a97ca5', '#7c9473'];

const GRADIENT_PRESETS = [
  'linear-gradient(135deg, #f6d9e3, #c1567b)',
  'linear-gradient(135deg, #d8e3f0, #7c93b8)',
  'linear-gradient(135deg, #e8d9f5, #a97ca5)',
  'linear-gradient(135deg, #fbe7c6, #e08a6f)',
  'linear-gradient(135deg, #d9f0e3, #7c9473)',
  'linear-gradient(135deg, #2a2a2a, #0c0c0c)'
];

function defaultData() {
  return {
    onboarded: false,
    accountType: null, // null (legacy/grandfathered) | 'personal' | 'shared'
    profile: { name: '' },
    periods: [],       // [{id, start: 'YYYY-MM-DD', length: number|null}]
    eventRecords: [],   // [{id, title, time: 'HH:MM'|null, startDate, endDate: 'YYYY-MM-DD', recurrence: null|{freq:'daily'|'weekly'|'biweekly', until:'YYYY-MM-DD'}, color: null|'#hex'}]
    inbox: [],           // [{id, title, createdAt}]
    patterns: [],         // [{id, text, dates: ['YYYY-MM-DD', ...], createdAt}]
    mealLogs: [],           // [{id, date: 'YYYY-MM-DD', type: 'text'|'photo', text: string|null, photo: dataURL|null, createdAt}]
    shoppingList: [],        // [{id, title, checked: boolean, createdAt}]
    settings: {
      cycleLengthOverride: null,
      periodLengthOverride: null,
      phaseMode: 'period',   // 'all' | 'period'
      accentColor: COLOR_PRESETS[0],
      calendarMode: 'squares' // 'squares' | 'accordion'
    }
  };
}

// Merges any partial/stored data object onto a fresh default, guarding
// against shapes saved by older versions of the app.
function normalizeData(parsed) {
  const merged = Object.assign(defaultData(), parsed || {}, {
    settings: Object.assign(defaultData().settings, (parsed && parsed.settings) || {}),
    profile: Object.assign(defaultData().profile, (parsed && parsed.profile) || {})
  });
  if (!Array.isArray(merged.patterns)) merged.patterns = [];
  if (!Array.isArray(merged.periods)) merged.periods = [];
  if (!Array.isArray(merged.inbox)) merged.inbox = [];
  if (!Array.isArray(merged.mealLogs)) merged.mealLogs = [];
  if (!Array.isArray(merged.shoppingList)) merged.shoppingList = [];
  if (!Array.isArray(merged.eventRecords)) merged.eventRecords = [];

  // One-time migration from the old per-date event map (pre-span/recurrence
  // schema) into the new flat eventRecords list. Only runs for data saved
  // before this change; already-migrated data has no `events` key.
  if (parsed && parsed.events && typeof parsed.events === 'object' && !Array.isArray(parsed.eventRecords)) {
    for (const [date, items] of Object.entries(parsed.events)) {
      if (!Array.isArray(items)) continue;
      for (const item of items) {
        merged.eventRecords.push({
          id: item.id || uid(),
          title: item.title,
          time: item.time || null,
          startDate: date,
          endDate: date,
          recurrence: null,
          color: null
        });
      }
    }
  }
  delete merged.events;

  // The main calendar's "dots" view was retired in favour of squares/accordion.
  if (merged.settings.calendarMode === 'dots') merged.settings.calendarMode = 'squares';

  return merged;
}

function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultData();
    return normalizeData(JSON.parse(raw));
  } catch (e) {
    console.error('Failed to load data, starting fresh', e);
    return defaultData();
  }
}

function saveData() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
  if (state.user && window.CycleAuth) {
    window.CycleAuth.saveUserDoc(state.user.uid, state.data).catch(err => {
      console.error('Cloud save failed', err);
    });
  }
}

const state = {
  data: loadData(),
  user: null,
  viewYear: null,
  viewMonth: null, // 0-indexed
  activeDayISO: null,
  editingEventId: null,
  pendingEventColor: null,
  pagerAtMonth: false,
  brainDrawerState: 'collapsed',
  pendingPatternDates: new Set(),
  patternPickerYear: null,
  patternPickerMonth: null,
  welcomePeriodDates: new Set(),
  welcomePickerYear: null,
  welcomePickerMonth: null,
  welcomeName: '',
  welcomeAccountType: null,
  previewingSharedHome: false,
  groups: [],
  groupsUnsub: null,
  activeGroupId: null,
  groupEvents: [],
  groupEventsUnsub: null,
  groupViewYear: null,
  groupViewMonth: null,
  groupActiveDayISO: null,
  editingGroupEventId: null,
  pendingCreateGroupColor: null,
  pendingJoinGroupColor: null,
  pendingJoinCode: null,
  groupNotes: [],
  groupNotesUnsub: null,
  groupRecurringDates: new Set(),
  groupRecurringPickerYear: null,
  groupRecurringPickerMonth: null,
  welcomeCycleLength: 28,
  logPeriodSelectedDates: new Set(),
  logPeriodPickerYear: null,
  logPeriodPickerMonth: null,
  editingPeriodId: null,
  logPeriodReturnToSettings: false,
  logPeriodReturnToCycle: false,
  mealDiaryDate: null,
  mealsMode: 'day',
  mealsWeekStart: null,
  drawerTab: 'brain',
  editingMealId: null
};

// ---------- Date helpers ----------

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

function toISO(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function fromISO(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function addDays(date, n) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + n);
  return copy;
}

function diffDays(a, b) {
  const MS = 24 * 60 * 60 * 1000;
  const aMid = new Date(a.getFullYear(), a.getMonth(), a.getDate());
  const bMid = new Date(b.getFullYear(), b.getMonth(), b.getDate());
  return Math.round((aMid - bMid) / MS);
}

function clamp(n, min, max) {
  return Math.max(min, Math.min(max, n));
}

function formatMonthLabel(year, month) {
  return new Date(year, month, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}

function formatDayHeading(iso) {
  return fromISO(iso).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
}

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
  return `${r},${g},${b}`;
}

function colorWithAlpha(hex, alpha) {
  return `rgba(${hexToRgb(hex)},${alpha})`;
}

// ---------- Event records (span + recurrence expansion) ----------

function addEventRecord({ title, time, startDate, endDate, recurrence, color }) {
  const record = {
    id: uid(),
    title,
    time: time || null,
    startDate,
    endDate: endDate || startDate,
    recurrence: recurrence || null,
    color: color || null
  };
  state.data.eventRecords.push(record);
  return record;
}

function stepRecurrenceDate(iso, freq) {
  const d = fromISO(iso);
  if (freq === 'daily') return toISO(addDays(d, 1));
  if (freq === 'weekly') return toISO(addDays(d, 7));
  if (freq === 'biweekly') return toISO(addDays(d, 14));
  return null;
}

// Expands one event record into every concrete {startDate, endDate} span it
// occupies, honoring its recurrence rule (bounded by `until`, required on
// every recurring record so this always terminates).
function expandOccurrences(record) {
  const spanLen = diffDays(fromISO(record.endDate), fromISO(record.startDate));
  const occurrences = [{ startDate: record.startDate, endDate: record.endDate }];
  if (record.recurrence && record.recurrence.freq && record.recurrence.until) {
    let cursor = record.startDate;
    for (let guard = 0; guard < 366; guard++) {
      const nextStart = stepRecurrenceDate(cursor, record.recurrence.freq);
      if (!nextStart || nextStart > record.recurrence.until) break;
      occurrences.push({ startDate: nextStart, endDate: toISO(addDays(fromISO(nextStart), spanLen)) });
      cursor = nextStart;
    }
  }
  return occurrences;
}

// Flattens all event records onto a single date, including any day of a
// multi-day span and any recurrence occurrence that covers it.
function getEventsForDate(iso) {
  const results = [];
  for (const record of state.data.eventRecords) {
    for (const occ of expandOccurrences(record)) {
      if (iso >= occ.startDate && iso <= occ.endDate) {
        results.push({
          id: record.id,
          title: record.title,
          time: record.time,
          color: record.color,
          occStart: occ.startDate,
          occEnd: occ.endDate,
          isSpanStart: iso === occ.startDate,
          isSpanEnd: iso === occ.endDate,
          isMultiDay: occ.startDate !== occ.endDate
        });
        break;
      }
    }
  }
  return results;
}

// ---------- Cycle logic ----------

function getSortedPeriods() {
  return [...state.data.periods]
    .map(p => ({ ...p, startDate: fromISO(p.start) }))
    .sort((a, b) => a.startDate - b.startDate);
}

function getAvgCycleLength() {
  const override = state.data.settings.cycleLengthOverride;
  if (override) return override;
  const periods = getSortedPeriods();
  if (periods.length < 2) return 28;
  let total = 0, count = 0;
  for (let i = 1; i < periods.length; i++) {
    const gap = diffDays(periods[i].startDate, periods[i - 1].startDate);
    if (gap > 10 && gap < 90) { total += gap; count++; }
  }
  return count ? Math.round(total / count) : 28;
}

function getAvgPeriodLength() {
  const override = state.data.settings.periodLengthOverride;
  if (override) return override;
  const lengths = state.data.periods.map(p => p.length).filter(Boolean);
  if (!lengths.length) return 5;
  return Math.round(lengths.reduce((a, b) => a + b, 0) / lengths.length);
}

function getPhaseColorHex(phase) {
  if (phase === 'menstrual') return state.data.settings.accentColor;
  const map = {
    follicular: getComputedStyle(document.documentElement).getPropertyValue('--phase-follicular').trim(),
    ovulatory: getComputedStyle(document.documentElement).getPropertyValue('--phase-ovulatory').trim(),
    luteal: getComputedStyle(document.documentElement).getPropertyValue('--phase-luteal').trim()
  };
  return map[phase] || '#b7b0be';
}

const PHASE_INFO = {
  menstrual: { label: 'Menstrual', tag: 'Bleeding days', blurb: 'Bleeding days. Energy is often lowest here — a good stretch for rest and lighter plans.', food: 'Favour iron-rich, warming foods like leafy greens, legumes, and bone broth to help replenish what you’re losing.' },
  follicular: { label: 'Follicular', tag: 'Energy rising', blurb: 'Energy tends to rise. Often a good window for starting new projects and social plans.', food: 'Lean into light, fresh foods — lean proteins, sprouted grains, and citrus — to match your rising energy.' },
  ovulatory: { label: 'Ovulatory', tag: 'Peak energy', blurb: 'Around your estimated ovulation. Energy and confidence often peak — good for big or high-stakes plans.', food: 'Reach for fibre-rich, antioxidant foods like raw vegetables and berries to support your peak energy.' },
  luteal: { label: 'Luteal', tag: 'Post-ovulation', blurb: 'Post-ovulation. Energy can gradually dip and PMS symptoms may build — good stretch to protect downtime.', food: 'Choose complex carbs and magnesium-rich foods — whole grains, nuts, dark chocolate — to help steady mood and blood sugar.' },
  unknown: { label: 'Unknown', tag: 'No data yet', blurb: 'Log a period start date to see your estimated phase here.', food: 'Log a period to get cycle-synced food suggestions here.' }
};

function getCycleInfo(dateISO) {
  const periods = getSortedPeriods();
  const avgCycle = getAvgCycleLength();
  const avgPeriod = getAvgPeriodLength();
  const dateObj = fromISO(dateISO);

  if (periods.length === 0) {
    return { phase: 'unknown', cycleDay: null, isPeriodDay: false, isPredicted: true };
  }

  let idx = -1;
  for (let i = 0; i < periods.length; i++) {
    if (periods[i].startDate <= dateObj) idx = i;
  }

  let cycleStartDate, periodLengthForCycle, nextStartDate, isPredicted, periodConfirmed;

  periodConfirmed = idx !== -1;

  if (idx === -1) {
    isPredicted = true;
    cycleStartDate = periods[0].startDate;
    while (cycleStartDate > dateObj) cycleStartDate = addDays(cycleStartDate, -avgCycle);
    periodLengthForCycle = avgPeriod;
    nextStartDate = addDays(cycleStartDate, avgCycle);
  } else {
    cycleStartDate = periods[idx].startDate;
    periodLengthForCycle = periods[idx].length || avgPeriod;
    if (idx + 1 < periods.length) {
      nextStartDate = periods[idx + 1].startDate;
      isPredicted = false;
    } else {
      nextStartDate = addDays(cycleStartDate, avgCycle);
      isPredicted = true;
    }
  }

  let effectiveCycleLength = diffDays(nextStartDate, cycleStartDate);
  if (effectiveCycleLength < periodLengthForCycle + 3) effectiveCycleLength = avgCycle;

  let cycleDay = diffDays(dateObj, cycleStartDate) + 1;

  let guard = 0;
  while (cycleDay > effectiveCycleLength && guard < 60) {
    cycleStartDate = nextStartDate;
    nextStartDate = addDays(cycleStartDate, avgCycle);
    periodLengthForCycle = avgPeriod;
    effectiveCycleLength = avgCycle;
    cycleDay = diffDays(dateObj, cycleStartDate) + 1;
    isPredicted = true;
    periodConfirmed = false;
    guard++;
  }
  guard = 0;
  while (cycleDay < 1 && guard < 60) {
    cycleStartDate = addDays(cycleStartDate, -avgCycle);
    cycleDay = diffDays(dateObj, cycleStartDate) + 1;
    isPredicted = true;
    periodConfirmed = false;
    guard++;
  }

  const ovulationDay = clamp(effectiveCycleLength - 14, periodLengthForCycle + 2, effectiveCycleLength - 2);
  const ovulatoryStart = Math.max(periodLengthForCycle + 1, ovulationDay - 2);
  const ovulatoryEnd = Math.min(effectiveCycleLength - 1, ovulationDay + 1);

  let phase;
  if (cycleDay <= periodLengthForCycle) phase = 'menstrual';
  else if (cycleDay < ovulatoryStart) phase = 'follicular';
  else if (cycleDay <= ovulatoryEnd) phase = 'ovulatory';
  else phase = 'luteal';

  return {
    phase,
    cycleDay,
    isPeriodDay: cycleDay <= periodLengthForCycle,
    isPredicted,
    periodConfirmed: periodConfirmed && cycleDay <= periodLengthForCycle,
    periodLength: periodLengthForCycle,
    ovulatoryStart,
    ovulatoryEnd,
    effectiveCycleLength,
    nextPeriodDate: toISO(addDays(cycleStartDate, effectiveCycleLength))
  };
}

const CALENDAR_MODE_NEXT_LABEL = { squares: 'Week view', accordion: 'Month view' };

function updateCalendarMode() {
  const btn = document.getElementById('btn-expand-view');
  const mode = state.data.settings.calendarMode;
  btn.classList.toggle('active', mode === 'accordion');
  btn.title = CALENDAR_MODE_NEXT_LABEL[mode];

  document.getElementById('month-nav-wrap').classList.toggle('hidden', mode === 'accordion');
  document.getElementById('week-nav-wrap').classList.toggle('hidden', mode !== 'accordion');
  document.getElementById('squares-grid-wrap').classList.toggle('hidden', mode !== 'squares');
  document.getElementById('accordion-wrap').classList.toggle('hidden', mode !== 'accordion');
}

// ---------- Rendering: calendar ----------

function applyPhaseClasses(cell, info, phaseMode) {
  if (info.isPeriodDay) {
    cell.classList.add('is-period');
    if (!info.periodConfirmed) cell.classList.add('is-predicted');
  } else if (phaseMode === 'all' && info.phase !== 'unknown') {
    cell.classList.add(`is-${info.phase}`);
  }
}

function hasPatternForDate(iso) {
  return state.data.patterns.some(p => p.dates.includes(iso));
}

// Shared builder for plain "pick a date" month grids (onboarding, log period,
// pattern picker). Unlike renderMonth/renderWeek, these have no events/plans —
// just phase tinting for context and a selectable day.
function renderDatePickerGrid(gridEl, year, month, { isSelected, onDayClick }) {
  gridEl.innerHTML = '';
  const firstOfMonth = new Date(year, month, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISO(new Date());
  const phaseMode = state.data.settings.phaseMode;

  for (let i = 0; i < startWeekday; i++) {
    const cell = document.createElement('div');
    cell.className = 'day-cell empty';
    gridEl.appendChild(cell);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(year, month, day);
    const iso = toISO(dateObj);
    const info = getCycleInfo(iso);

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'day-cell';
    cell.setAttribute('aria-label', dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }));
    if (iso === todayISO) cell.classList.add('today');
    if (isSelected(iso)) cell.classList.add('selected');
    applyPhaseClasses(cell, info, phaseMode);

    const circle = document.createElement('div');
    circle.className = 'day-num-circle';
    circle.textContent = String(day);
    cell.appendChild(circle);

    cell.addEventListener('click', () => onDayClick(iso));
    gridEl.appendChild(cell);
  }
}

function renderMonth() {
  const { viewYear, viewMonth } = state;
  document.getElementById('month-label').textContent = formatMonthLabel(viewYear, viewMonth);

  renderSquares();
  renderAccordion();
}

// ---------- Rendering: week view ----------

function getWeekStart(date) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  d.setDate(d.getDate() - d.getDay());
  return d;
}

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatWeekLabel(weekStart) {
  const weekEnd = addDays(weekStart, 6);
  const sameMonth = weekStart.getMonth() === weekEnd.getMonth();
  const startStr = `${MONTH_SHORT[weekStart.getMonth()]} ${weekStart.getDate()}`;
  const endStr = sameMonth
    ? `${weekEnd.getDate()}, ${weekEnd.getFullYear()}`
    : `${MONTH_SHORT[weekEnd.getMonth()]} ${weekEnd.getDate()}, ${weekEnd.getFullYear()}`;
  return `${startStr} – ${endStr}`;
}

// ---------- Rendering: squares view ----------

function renderSquares() {
  const { viewYear, viewMonth } = state;
  const grid = document.getElementById('squares-grid');
  grid.innerHTML = '';

  const firstOfMonth = new Date(viewYear, viewMonth, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
  const todayISO = toISO(new Date());

  for (let i = 0; i < startWeekday; i++) {
    const cell = document.createElement('div');
    cell.className = 'square-cell empty';
    grid.appendChild(cell);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const dateObj = new Date(viewYear, viewMonth, day);
    const iso = toISO(dateObj);

    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'square-cell';
    cell.setAttribute('aria-label', dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' }));
    if (iso === todayISO) cell.classList.add('today');

    const num = document.createElement('span');
    num.className = 'square-num';
    num.textContent = String(day);
    cell.appendChild(num);

    if (hasPatternForDate(iso)) {
      const line = document.createElement('div');
      line.className = 'pattern-line';
      cell.appendChild(line);
    }

    const dayEvents = getEventsForDate(iso);
    if (dayEvents.length) {
      const peek = document.createElement('span');
      peek.className = 'square-peek';
      if (dayEvents.length === 1) {
        peek.textContent = dayEvents[0].title;
        if (dayEvents[0].color) peek.style.color = dayEvents[0].color;
      } else {
        peek.textContent = `${dayEvents.length} plans`;
      }
      cell.appendChild(peek);
    }

    cell.addEventListener('click', () => openDayModal(iso));
    grid.appendChild(cell);
  }
}

// ---------- Rendering: accordion (week, expanded) view ----------

function getEventOccurrencesInRange(startISO, endISO) {
  const results = [];
  for (const record of state.data.eventRecords) {
    for (const occ of expandOccurrences(record)) {
      if (occ.endDate < startISO || occ.startDate > endISO) continue;
      if (occ.startDate === occ.endDate) continue;
      results.push({ id: record.id, title: record.title, color: record.color, occStart: occ.startDate, occEnd: occ.endDate });
    }
  }
  return results;
}

function renderAccordion() {
  if (!state.viewWeekStart) state.viewWeekStart = getWeekStart(new Date());
  const weekStart = state.viewWeekStart;
  document.getElementById('week-label').textContent = formatWeekLabel(weekStart);

  const list = document.getElementById('accordion-list');
  list.innerHTML = '';
  const todayISO = toISO(new Date());
  const weekDays = [];

  for (let i = 0; i < 7; i++) {
    const dateObj = addDays(weekStart, i);
    const iso = toISO(dateObj);
    weekDays.push(iso);
    const isToday = iso === todayISO;
    const dayEvents = getEventsForDate(iso).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));

    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'accordion-row' + (isToday ? ' expanded' : '');
    row.dataset.iso = iso;

    const head = document.createElement('div');
    head.className = 'accordion-row-head';
    head.innerHTML = `
      <span class="accordion-day-name">${dateObj.toLocaleDateString(undefined, { weekday: 'long' })}</span>
      <span class="accordion-day-date">${dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
    `;
    row.appendChild(head);

    if (dayEvents.length) {
      const itemsList = document.createElement('div');
      itemsList.className = 'accordion-items';
      dayEvents.forEach(ev => {
        const item = document.createElement('div');
        item.className = 'accordion-item';
        item.innerHTML = `<span class="accordion-item-time">${ev.time || 'Anytime'}</span><span>${ev.color ? `<span class="dot" style="background:${ev.color};display:inline-block;margin-right:6px;"></span>` : ''}${escapeHtml(ev.title)}</span>`;
        itemsList.appendChild(item);
      });
      row.appendChild(itemsList);
    } else if (!isToday) {
      const ghost = document.createElement('p');
      ghost.className = 'accordion-ghost';
      ghost.textContent = 'No plans yet — tap to add';
      row.appendChild(ghost);
    }

    row.addEventListener('click', () => openDayModal(iso));
    list.appendChild(row);
  }

  positionAccordionEventBars(weekDays);
}

function positionAccordionEventBars(weekDays) {
  const list = document.getElementById('accordion-list');
  list.querySelectorAll('.accordion-event-bar, .accordion-event-label').forEach(el => el.remove());

  const startISO = weekDays[0], endISO = weekDays[weekDays.length - 1];
  const occurrences = getEventOccurrencesInRange(startISO, endISO);

  occurrences.forEach((occ, idx) => {
    const visibleStart = occ.occStart < startISO ? startISO : occ.occStart;
    const visibleEnd = occ.occEnd > endISO ? endISO : occ.occEnd;
    const startRow = list.querySelector(`[data-iso="${visibleStart}"]`);
    const endRow = list.querySelector(`[data-iso="${visibleEnd}"]`);
    if (!startRow || !endRow) return;

    const top = startRow.offsetTop + 14;
    const height = (endRow.offsetTop + endRow.offsetHeight - 14) - top;
    const leftOffset = idx * 7;

    const bar = document.createElement('div');
    bar.className = 'accordion-event-bar';
    bar.style.top = top + 'px';
    bar.style.height = Math.max(0, height) + 'px';
    bar.style.left = (4 + leftOffset) + 'px';
    bar.style.background = occ.color || 'var(--text-faint)';
    list.appendChild(bar);

    const label = document.createElement('div');
    label.className = 'accordion-event-label';
    label.style.top = top + 'px';
    label.style.height = Math.max(0, height) + 'px';
    label.style.left = (9 + leftOffset) + 'px';
    label.style.color = occ.color || 'var(--text-faint)';
    label.textContent = occ.title;
    list.appendChild(label);
  });
}

// ---------- Rendering: home (greeting) screen ----------

function getGreeting(date) {
  const h = date.getHours();
  if (h < 5) return 'Good evening';
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

function ordinalSuffix(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return 'th';
  switch (n % 10) {
    case 1: return 'st';
    case 2: return 'nd';
    case 3: return 'rd';
    default: return 'th';
  }
}

function formatGreetDate(date) {
  const weekday = date.toLocaleDateString(undefined, { weekday: 'long' });
  const month = date.toLocaleDateString(undefined, { month: 'long' });
  const day = date.getDate();
  return `${weekday} ${day}${ordinalSuffix(day)} ${month}`;
}

function renderHomeScreen() {
  const now = new Date();
  const todayISO = toISO(now);
  const nowMinutes = now.getHours() * 60 + now.getMinutes();

  document.getElementById('greet-eyebrow').textContent = getGreeting(now);
  document.getElementById('greet-date').textContent = formatGreetDate(now);

  const info = getCycleInfo(todayISO);
  const phaseEl = document.getElementById('greet-phase');
  const phaseTextEl = document.getElementById('greet-phase-text');
  const statNumEl = document.getElementById('greet-stat-num');
  const statLabelEl = document.getElementById('greet-stat-label');
  if (info.phase === 'unknown' || !info.cycleDay) {
    phaseEl.style.color = 'var(--text-faint)';
    phaseTextEl.textContent = info.phase === 'unknown' ? 'No cycle data yet' : PHASE_INFO[info.phase].label;
    statNumEl.textContent = '';
    statLabelEl.classList.add('hidden');
  } else {
    phaseEl.style.color = getPhaseColorHex(info.phase);
    phaseTextEl.textContent = PHASE_INFO[info.phase].label;
    statNumEl.textContent = info.cycleDay;
    statNumEl.style.color = getPhaseColorHex(info.phase);
    statLabelEl.classList.remove('hidden');
  }

  document.getElementById('agenda-label').textContent = `${now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' })} · To do today`;

  const items = getEventsForDate(todayISO).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
  const list = document.getElementById('home-agenda-list');
  if (!items.length) {
    list.innerHTML = `<li><button type="button" class="agenda-empty" data-open-today>Nothing planned today &mdash; tap to add</button></li>`;
  } else {
    list.innerHTML = items.map(ev => {
      let isPast = false;
      if (ev.time) {
        const [h, m] = ev.time.split(':').map(Number);
        isPast = (h * 60 + m) < nowMinutes;
      }
      return `
        <li class="${isPast ? 'is-past' : ''}"><button type="button" data-open-today><span class="agenda-time">${ev.time || 'Anytime'}</span><span>${ev.color ? `<span class="dot" style="background:${ev.color};display:inline-block;margin-right:7px;"></span>` : ''}${escapeHtml(ev.title)}</span></button></li>
      `;
    }).join('');
  }

  renderHomePinboard();
}

// Deterministic per-item tilt (not Math.random) so a bubble's angle stays
// stable across re-renders instead of jittering to a new angle each time.
function stableAngleForId(id) {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return (Math.abs(hash) % 7) - 3;
}

function renderHomePinboard() {
  const items = state.data.inbox;
  const section = document.getElementById('pinboard-section');
  const board = document.getElementById('home-brain-pinboard');
  section.classList.toggle('hidden', !items.length);
  if (!items.length) { board.innerHTML = ''; return; }
  board.innerHTML = items.map((item, i) => `
    <button type="button" class="brain-bubble" data-pop-inbox="${item.id}" style="--tilt:${stableAngleForId(item.id)}deg; --bubble-delay:${Math.min(i, 8) * 0.05}s;">${escapeHtml(item.title)}</button>
  `).join('');
}

// ---------- Today/Month pager ----------

function syncPagerHeight() {
  const viewport = document.getElementById('pager-viewport');
  const page = document.getElementById(state.pagerAtMonth ? 'page-month' : 'page-today');
  if (viewport && page) viewport.style.height = page.scrollHeight + 'px';
}

function goToPage(name) {
  state.pagerAtMonth = name === 'month';
  document.getElementById('pager').classList.toggle('at-month', state.pagerAtMonth);
  syncPagerHeight();
}

// ---------- Pattern log ----------

function openPatternsModal(iso) {
  state.pendingPatternDates = new Set([iso || toISO(new Date())]);
  document.getElementById('pattern-date-picker').classList.add('hidden');
  document.getElementById('btn-pattern-pick-date').textContent = '+ Add another day ▾';
  renderPatternSelectedDays();
  renderPatternList();
  showModal('modal-patterns');
}

function sortedPendingDates() {
  return [...state.pendingPatternDates].sort();
}

function shortDateLabel(iso) {
  return fromISO(iso).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
}

function renderPatternSelectedDays() {
  const list = document.getElementById('pattern-selected-days');
  const dates = sortedPendingDates();
  const hint = document.getElementById('pattern-selection-hint');
  hint.classList.toggle('hidden', dates.length > 0);

  if (!dates.length) {
    list.innerHTML = '';
    return;
  }

  list.innerHTML = dates.map(iso => {
    const info = getCycleInfo(iso);
    const phaseData = PHASE_INFO[info.phase];
    const tagLine = info.cycleDay
      ? `${phaseData.label} ; Day ${info.cycleDay} ; ${phaseData.tag}`
      : `${phaseData.label} ; ${phaseData.tag}`;
    return `
      <li data-iso="${iso}">
        <span><strong>${shortDateLabel(iso)}</strong> <span class="selected-day-tag">${tagLine}</span></span>
        <button type="button" data-remove-day="${iso}" aria-label="Remove day">&times;</button>
      </li>
    `;
  }).join('');
}

function formatPatternEntryDates(dates) {
  const sorted = [...dates].sort();
  if (sorted.length === 1) return shortDateLabel(sorted[0]);
  if (sorted.length <= 3) return sorted.map(d => fromISO(d).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })).join(', ');
  return `${sorted.length} days`;
}

function renderPatternList() {
  const list = document.getElementById('pattern-list');
  const activeDates = sortedPendingDates();
  const items = state.data.patterns.filter(p => p.dates.some(d => activeDates.includes(d)));

  if (!items.length) {
    list.innerHTML = '<li style="justify-content:center;color:var(--text-muted);font-style:italic;">Nothing logged for this day yet</li>';
    return;
  }
  list.innerHTML = items.map(p => `
    <li data-id="${p.id}">
      <span>${escapeHtml(p.text)}<br><span class="selected-day-tag">${formatPatternEntryDates(p.dates)}</span></span>
      <button class="event-remove" data-remove-pattern="${p.id}" aria-label="Remove">&times;</button>
    </li>
  `).join('');
}

function addPatternEntry(text) {
  if (!state.pendingPatternDates.size) return;
  state.data.patterns.push({ id: uid(), text, dates: sortedPendingDates(), createdAt: toISO(new Date()) });
  saveData();
  renderPatternList();
  renderMonth();
}

function removePatternEntry(id) {
  state.data.patterns = state.data.patterns.filter(p => p.id !== id);
  saveData();
  renderPatternList();
  renderMonth();
}

function togglePendingPatternDate(iso) {
  if (state.pendingPatternDates.has(iso)) {
    state.pendingPatternDates.delete(iso);
  } else {
    state.pendingPatternDates.add(iso);
  }
  renderPatternSelectedDays();
  renderPatternList();
  renderPatternPicker();
}

function renderPatternPicker() {
  document.getElementById('pattern-picker-label').textContent = formatMonthLabel(state.patternPickerYear, state.patternPickerMonth);
  renderDatePickerGrid(document.getElementById('pattern-calendar-grid'), state.patternPickerYear, state.patternPickerMonth, {
    isSelected: (iso) => state.pendingPatternDates.has(iso),
    onDayClick: (iso) => togglePendingPatternDate(iso)
  });
}

// ---------- Meal diary ----------

function getMealsForDate(iso) {
  return state.data.mealLogs
    .filter(m => m.date === iso)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

function addMealEntry({ date, type, text, photo }) {
  state.data.mealLogs.push({
    id: uid(),
    date,
    type,
    text: text || null,
    photo: photo || null,
    createdAt: new Date().toISOString()
  });
}

// Downscales and JPEG-compresses a picked photo before it's stored, so meal
// photos don't balloon localStorage/Firestore document size over time.
function compressImageFile(file, maxDim, quality) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width > height) { height = Math.round(height * maxDim / width); width = maxDim; }
          else { width = Math.round(width * maxDim / height); height = maxDim; }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        canvas.getContext('2d').drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = reject;
      img.src = e.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function resetMealForm() {
  state.editingMealId = null;
  document.getElementById('meal-text-input').value = '';
  document.getElementById('meal-text-submit').textContent = 'Add';
  document.getElementById('meal-edit-actions').classList.add('hidden');
}

function startEditingMeal(id) {
  const meal = state.data.mealLogs.find(m => m.id === id);
  if (!meal || meal.type !== 'text') return;
  state.editingMealId = id;
  document.getElementById('meal-text-input').value = meal.text;
  document.getElementById('meal-text-submit').textContent = 'Save';
  document.getElementById('meal-edit-actions').classList.remove('hidden');
  document.getElementById('meal-text-input').focus();
}

function renderMealDiary() {
  const iso = state.mealDiaryDate;
  const dateObj = fromISO(iso);
  const todayISO = toISO(new Date());
  document.getElementById('meals-day-label').textContent = dateObj.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  document.getElementById('btn-meals-today').classList.toggle('hidden', iso === todayISO);

  const info = getCycleInfo(iso);
  const phaseData = PHASE_INFO[info.phase];
  const phaseLine = document.getElementById('meals-phase-line');
  phaseLine.style.color = info.phase === 'unknown' ? 'var(--text-faint)' : getPhaseColorHex(info.phase);
  phaseLine.innerHTML = `<span class="dot"></span>${phaseData.label}${info.cycleDay ? ` &middot; Day ${info.cycleDay}` : ''}`;
  document.getElementById('meals-food-suggestion').textContent = phaseData.food;

  const meals = getMealsForDate(iso);
  const list = document.getElementById('meals-list');
  if (!meals.length) {
    list.innerHTML = '<li class="meal-entry-empty">Nothing logged for this day yet</li>';
  } else {
    list.innerHTML = meals.map(m => {
      if (m.type === 'photo') {
        return `<li class="meal-entry"><img class="meal-entry-photo" src="${m.photo}" alt="Meal photo" /><span class="meal-entry-text" style="flex:1;cursor:default;">Photo</span><button type="button" class="event-remove" data-remove-meal="${m.id}" aria-label="Delete">&times;</button></li>`;
      }
      return `<li class="meal-entry"><button type="button" class="meal-entry-text" data-edit-meal="${m.id}">${escapeHtml(m.text)}</button><button type="button" class="event-remove" data-remove-meal="${m.id}" aria-label="Delete">&times;</button></li>`;
    }).join('');
  }

  resetMealForm();
}

function setMealsMode(mode) {
  state.mealsMode = mode;
  document.querySelectorAll('#meals-mode-toggle .mode-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.mode === mode));
  document.getElementById('meals-day-view').classList.toggle('hidden', mode !== 'day');
  document.getElementById('meals-week-view').classList.toggle('hidden', mode !== 'week');
  if (mode === 'week') {
    if (!state.mealsWeekStart) state.mealsWeekStart = getWeekStart(fromISO(state.mealDiaryDate || toISO(new Date())));
    renderMealsWeek();
  }
}

// Mirrors the calendar's accordion week view (same row/markup classes) but
// lists meal-diary entries per day instead of calendar events.
function renderMealsWeek() {
  const weekStart = state.mealsWeekStart;
  document.getElementById('meals-week-label').textContent = formatWeekLabel(weekStart);

  const list = document.getElementById('meals-week-list');
  list.innerHTML = '';
  const todayISO = toISO(new Date());
  const phaseMode = state.data.settings.phaseMode;

  for (let i = 0; i < 7; i++) {
    const dateObj = addDays(weekStart, i);
    const iso = toISO(dateObj);
    const info = getCycleInfo(iso);
    const isToday = iso === todayISO;
    const meals = getMealsForDate(iso);

    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'accordion-row' + (isToday ? ' expanded' : '');
    applyPhaseClasses(row, info, phaseMode);

    const head = document.createElement('div');
    head.className = 'accordion-row-head';
    head.innerHTML = `
      <span class="accordion-day-name">${dateObj.toLocaleDateString(undefined, { weekday: 'long' })}</span>
      <span class="accordion-day-date">${dateObj.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
    `;
    row.appendChild(head);

    if (isToday) {
      const phaseData = PHASE_INFO[info.phase];
      const phaseLine = document.createElement('p');
      phaseLine.className = 'accordion-phase';
      phaseLine.style.color = getPhaseColorHex(info.phase);
      phaseLine.innerHTML = `<span class="dot"></span>${phaseData.label}`;
      row.appendChild(phaseLine);
    }

    if (meals.length) {
      const itemsList = document.createElement('div');
      itemsList.className = 'accordion-items';
      meals.forEach(m => {
        const item = document.createElement('div');
        item.className = 'accordion-item';
        item.innerHTML = m.type === 'photo'
          ? `<img src="${m.photo}" alt="Meal photo" style="width:30px;height:30px;border-radius:7px;object-fit:cover;flex-shrink:0;" /><span>Photo</span>`
          : `<span>${escapeHtml(m.text)}</span>`;
        itemsList.appendChild(item);
      });
      row.appendChild(itemsList);
    } else {
      const ghost = document.createElement('p');
      ghost.className = 'accordion-ghost';
      ghost.textContent = 'Nothing logged — tap to add';
      row.appendChild(ghost);
    }

    row.addEventListener('click', () => {
      state.mealDiaryDate = iso;
      setMealsMode('day');
      renderMealDiary();
    });
    list.appendChild(row);
  }
}

// ---------- Rendering: day modal ----------

function openDayModal(iso) {
  state.activeDayISO = iso;
  state.editingEventId = null;
  document.getElementById('day-modal-date').textContent = formatDayHeading(iso);

  const info = getCycleInfo(iso);
  const banner = document.getElementById('day-modal-phase');
  const phaseData = PHASE_INFO[info.phase];
  banner.style.background = colorWithAlpha(getPhaseColorHex(info.phase), 0.18);
  banner.innerHTML = `<strong>${phaseData.label}${info.cycleDay ? ` &middot; Day ${info.cycleDay}` : ''}</strong><br>${phaseData.blurb}${info.isPredicted ? '<br><em>Estimated from your averages.</em>' : ''}`;

  resetEventForm();

  showModal('modal-day');
  renderDayTimeline(iso);
}

const TIMELINE_ROW_HEIGHT = 44;

function formatHourLabel(h) {
  const period = h < 12 ? 'AM' : 'PM';
  const hour12 = h % 12 === 0 ? 12 : h % 12;
  return `${hour12} ${period}`;
}

function resetEventForm() {
  state.editingEventId = null;
  state.pendingEventColor = null;
  document.getElementById('event-title').value = '';
  document.getElementById('event-time').value = '';
  document.getElementById('event-form-submit').textContent = 'Add';
  document.getElementById('edit-actions').classList.add('hidden');

  const iso = state.activeDayISO;
  const endInput = document.getElementById('event-end-date');
  endInput.value = iso;
  endInput.min = iso;
  document.getElementById('event-recurrence').value = '';
  const untilInput = document.getElementById('event-recur-until');
  untilInput.value = '';
  untilInput.required = false;
  untilInput.min = iso;
  document.getElementById('event-recur-until-row').classList.add('hidden');
  document.getElementById('event-options').classList.add('hidden');
  renderEventColorSwatches();
}

function renderEventColorSwatches() {
  const container = document.getElementById('event-color-swatches');
  const selected = state.pendingEventColor;
  const noneBtn = `<button type="button" class="color-swatch none${!selected ? ' selected' : ''}" data-color="" aria-label="No colour, use the app accent"></button>`;
  const presetBtns = COLOR_PRESETS.map(hex => `
    <button type="button" class="color-swatch${hex === selected ? ' selected' : ''}" style="background:${hex}" data-color="${hex}" aria-label="Choose colour"></button>
  `).join('');
  container.innerHTML = noneBtn + presetBtns;
}

function renderDayTimeline(iso) {
  const container = document.getElementById('day-timeline');
  const items = getEventsForDate(iso);
  const timed = items.filter(ev => ev.time);
  const anytime = items.filter(ev => !ev.time);

  const anytimeHtml = `
    <div class="day-timeline-anytime">
      <span class="anytime-label">Anytime</span>
      ${anytime.length ? anytime.map(ev => `<button type="button" class="anytime-chip" data-edit-event="${ev.id}"${ev.color ? ` style="background:${ev.color};border-color:${ev.color};color:#fff;"` : ''}>${escapeHtml(ev.title)}</button>`).join('') : '<span class="hint" style="margin:0;">Nothing without a set time</span>'}
    </div>
  `;

  const hourRows = [];
  for (let h = 0; h < 24; h++) {
    hourRows.push(`<div class="timeline-hour-row" data-hour="${h}"><span class="timeline-hour-label">${formatHourLabel(h)}</span></div>`);
  }

  const chips = timed.map(ev => {
    const [h, m] = ev.time.split(':').map(Number);
    const top = (h + m / 60) * TIMELINE_ROW_HEIGHT;
    const colorStyle = ev.color ? `background:${ev.color};` : '';
    return `<div class="timeline-event-chip" style="top:${top}px;${colorStyle}" data-edit-event="${ev.id}"><span class="chip-time">${ev.time}</span>${escapeHtml(ev.title)}</div>`;
  }).join('');

  container.innerHTML = `
    ${anytimeHtml}
    <div class="day-timeline-scroll" id="day-timeline-scroll">
      <div class="day-timeline-inner" style="height:${24 * TIMELINE_ROW_HEIGHT}px;">
        ${hourRows.join('')}
        ${chips}
      </div>
    </div>
  `;

  const scrollEl = document.getElementById('day-timeline-scroll');
  const earliestHour = timed.length ? Math.min(...timed.map(ev => Number(ev.time.split(':')[0]))) : 7;
  scrollEl.scrollTop = Math.max(0, earliestHour - 1) * TIMELINE_ROW_HEIGHT;
}

function startEditingEvent(iso, id) {
  const ev = state.data.eventRecords.find(e => e.id === id);
  if (!ev) return;
  state.editingEventId = id;
  document.getElementById('event-title').value = ev.title;
  document.getElementById('event-time').value = ev.time || '';
  document.getElementById('event-form-submit').textContent = 'Save';
  document.getElementById('edit-actions').classList.remove('hidden');

  const endInput = document.getElementById('event-end-date');
  endInput.value = ev.endDate;
  endInput.min = ev.startDate;
  document.getElementById('event-recurrence').value = ev.recurrence ? ev.recurrence.freq : '';
  const untilInput = document.getElementById('event-recur-until');
  const untilRow = document.getElementById('event-recur-until-row');
  if (ev.recurrence) {
    untilInput.value = ev.recurrence.until;
    untilInput.min = ev.endDate;
    untilInput.required = true;
    untilRow.classList.remove('hidden');
  } else {
    untilInput.value = '';
    untilInput.required = false;
    untilRow.classList.add('hidden');
  }

  state.pendingEventColor = ev.color || null;
  renderEventColorSwatches();

  const hasExtras = ev.endDate !== ev.startDate || !!ev.recurrence || !!ev.color;
  document.getElementById('event-options').classList.toggle('hidden', !hasExtras);

  document.getElementById('event-title').focus();
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

// ---------- Brain (inbox) ----------

function updateDrawerCount() {
  const count = document.getElementById('brain-drawer-count');
  if (state.drawerTab === 'shopping') {
    const left = state.data.shoppingList.filter(i => !i.checked).length;
    count.textContent = left ? `${left} to get` : (state.data.shoppingList.length ? 'All done' : 'Nothing here yet');
  } else {
    const n = state.data.inbox.length;
    count.textContent = n ? `${n} unsorted` : 'Nothing here yet';
  }
}

function setDrawerTab(tab) {
  state.drawerTab = tab;
  document.querySelectorAll('.drawer-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.tab === tab));
  document.getElementById('inbox-list').classList.toggle('hidden', tab !== 'brain');
  document.getElementById('shopping-list').classList.toggle('hidden', tab !== 'shopping');
  document.getElementById('inbox-input').placeholder = tab === 'shopping' ? 'Add an item...' : 'Add something...';
  document.getElementById('drawer-hint').textContent = tab === 'shopping'
    ? 'Build your list, check items off as you grab them.'
    : "Jot it down. Give it a date when you're ready.";
  updateDrawerCount();
}

function renderInbox() {
  const list = document.getElementById('inbox-list');
  const items = state.data.inbox;
  if (!items.length) {
    list.innerHTML = '<li class="inbox-empty">Nothing here yet</li>';
  } else {
    list.innerHTML = items.map(item => `
      <li data-id="${item.id}">
        <span class="inbox-title">${escapeHtml(item.title)}</span>
        <input type="date" class="inbox-date-input" data-assign="${item.id}" />
        <button data-inbox-schedule="${item.id}" title="Give this a date" aria-label="Give this a date">&#128197;</button>
        <button data-inbox-remove="${item.id}" title="Delete" aria-label="Delete">&times;</button>
      </li>
    `).join('');
  }
  updateDrawerCount();
}

function addInboxItem(title) {
  state.data.inbox.push({ id: uid(), title, createdAt: toISO(new Date()) });
  saveData();
  renderInbox();
  renderHomePinboard();
}

function removeInboxItem(id) {
  state.data.inbox = state.data.inbox.filter(i => i.id !== id);
  saveData();
  renderInbox();
  renderHomePinboard();
}

function assignInboxItemToDate(id, iso) {
  const item = state.data.inbox.find(i => i.id === id);
  if (!item || !iso) return;
  addEventRecord({ title: item.title, time: null, startDate: iso, endDate: iso });
  state.data.inbox = state.data.inbox.filter(i => i.id !== id);
  saveData();
  renderInbox();
  renderMonth();
  renderHomeScreen();
}

// ---------- Shopping list ----------

function renderShoppingList() {
  const list = document.getElementById('shopping-list');
  const items = state.data.shoppingList;
  if (!items.length) {
    list.innerHTML = '<li class="inbox-empty">Nothing here yet</li>';
  } else {
    list.innerHTML = items.map(item => `
      <li data-id="${item.id}" class="shopping-item${item.checked ? ' is-checked' : ''}">
        <button type="button" class="shopping-check" data-toggle-shopping="${item.id}" aria-label="Mark as bought">${item.checked ? '&#10003;' : ''}</button>
        <span class="inbox-title">${escapeHtml(item.title)}</span>
        <button data-shopping-remove="${item.id}" title="Delete" aria-label="Delete">&times;</button>
      </li>
    `).join('');
  }
  updateDrawerCount();
}

function addShoppingItem(title) {
  state.data.shoppingList.push({ id: uid(), title, checked: false, createdAt: toISO(new Date()) });
  saveData();
  renderShoppingList();
}

function toggleShoppingItem(id) {
  const item = state.data.shoppingList.find(i => i.id === id);
  if (!item) return;
  item.checked = !item.checked;
  saveData();
  renderShoppingList();
}

function removeShoppingItem(id) {
  state.data.shoppingList = state.data.shoppingList.filter(i => i.id !== id);
  saveData();
  renderShoppingList();
}

// ---------- Modals ----------

function showModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function hideModal(id) {
  document.getElementById(id).classList.add('hidden');
}

// ---------- Accent colour ----------

function applyAccentColor() {
  document.documentElement.style.setProperty('--accent', state.data.settings.accentColor);
}

function renderColorSwatches(containerId) {
  const container = document.getElementById(containerId);
  container.innerHTML = COLOR_PRESETS.map(hex => `
    <button type="button" class="color-swatch${hex === state.data.settings.accentColor ? ' selected' : ''}" style="background:${hex}" data-color="${hex}" aria-label="Choose accent colour"></button>
  `).join('');
}

function renderAllColorSwatches() {
  renderColorSwatches('color-swatches');
  renderColorSwatches('welcome-color-swatches');
}

// ---------- Cycle wheel ----------

// Smooth curve through an ordered list of {x,y} points (Catmull-Rom,
// converted to cubic beziers) — passes through every point given, unlike an
// approximating spline, so it stays accurate at exact day markers.
function smoothPathThroughPoints(points) {
  if (points.length < 2) return '';
  let d = `M ${points[0].x} ${points[0].y}`;
  for (let i = 0; i < points.length - 1; i++) {
    const p0 = points[i - 1] || points[i];
    const p1 = points[i];
    const p2 = points[i + 1];
    const p3 = points[i + 2] || p2;
    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = p1.y + (p2.y - p0.y) / 6;
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = p2.y - (p3.y - p1.y) / 6;
    d += ` C ${cp1x} ${cp1y}, ${cp2x} ${cp2y}, ${p2.x} ${p2.y}`;
  }
  return d;
}

function phaseForCycleDay(day, info) {
  if (day <= info.periodLength) return 'menstrual';
  if (day < info.ovulatoryStart) return 'follicular';
  if (day <= info.ovulatoryEnd) return 'ovulatory';
  return 'luteal';
}

// A purely illustrative "energy" curve shaped by the same phase boundaries
// used everywhere else (no real hormone data) — low through menstrual,
// rising through follicular, peaking at ovulation, easing down through
// luteal. One key point per phase transition, smoothstep-eased between them.
function computeDailyEnergyLevels(info) {
  const L = info.effectiveCycleLength;
  const peakDay = Math.round((info.ovulatoryStart + info.ovulatoryEnd) / 2);
  const lutealMidDay = info.ovulatoryEnd + Math.round((L - info.ovulatoryEnd) / 2);

  const rawAnchors = [
    { day: 1, level: 38 },
    { day: Math.max(1, info.periodLength), level: 20 },
    { day: Math.max(info.periodLength + 1, info.ovulatoryStart - 1), level: 52 },
    { day: clamp(peakDay, info.ovulatoryStart, info.ovulatoryEnd), level: 96 },
    { day: Math.min(L, info.ovulatoryEnd + 1), level: 70 },
    { day: Math.min(L, lutealMidDay), level: 48 },
    { day: L, level: 28 }
  ];
  const anchors = [];
  for (const a of rawAnchors) {
    if (!anchors.length || a.day > anchors[anchors.length - 1].day) anchors.push(a);
  }
  if (anchors[anchors.length - 1].day < L) anchors.push({ day: L, level: 28 });

  const levels = [];
  for (let day = 1; day <= L; day++) {
    let segIdx = 0;
    while (segIdx < anchors.length - 2 && day > anchors[segIdx + 1].day) segIdx++;
    const a = anchors[segIdx];
    const b = anchors[segIdx + 1] || a;
    let level = a.level;
    if (a.day !== b.day) {
      const t = clamp((day - a.day) / (b.day - a.day), 0, 1);
      const tSmooth = t * t * (3 - 2 * t);
      level = a.level + (b.level - a.level) * tSmooth;
    }
    levels.push(level);
  }
  return levels;
}

// Interactive animated line chart: the curve is purely illustrative (shape
// follows phase boundaries, not real hormone measurements), but every point
// on it maps to a real cycle day — tapping anywhere scrubs the caption below
// to that day's phase, and it draws itself in on open.
function renderCycleLineChart() {
  const today = new Date();
  const todayISO = toISO(today);
  const info = getCycleInfo(todayISO);
  const svg = document.getElementById('cycle-linechart');
  const headline = document.getElementById('next-period-headline');

  document.getElementById('stat-cycle-length').textContent = `${getAvgCycleLength()} days`;
  document.getElementById('stat-period-length').textContent = `${getAvgPeriodLength()} days`;

  state.cycleCalYear = today.getFullYear();
  state.cycleCalMonth = today.getMonth();
  renderCycleMiniCalendar();

  if (info.phase === 'unknown') {
    svg.innerHTML = '';
    document.getElementById('linechart-day').textContent = '—';
    document.getElementById('linechart-phase').textContent = '';
    document.getElementById('cycle-blurb').textContent = PHASE_INFO.unknown.blurb;
    headline.textContent = 'Log a period to see predictions';
    return;
  }

  const L = info.effectiveCycleLength;
  const levels = computeDailyEnergyLevels(info);

  const width = 300, height = 140, marginX = 10, marginTop = 16, marginBottom = 14;
  const chartH = height - marginTop - marginBottom;
  const xScale = (day) => marginX + (L === 1 ? 0 : ((day - 1) / (L - 1)) * (width - marginX * 2));
  const yScale = (level) => marginTop + chartH - (level / 100) * chartH;

  const points = levels.map((level, i) => ({ x: xScale(i + 1), y: yScale(level) }));
  const pathD = smoothPathThroughPoints(points);

  const segments = [
    { phase: 'menstrual', from: 1, to: info.periodLength },
    { phase: 'follicular', from: info.periodLength + 1, to: info.ovulatoryStart - 1 },
    { phase: 'ovulatory', from: info.ovulatoryStart, to: info.ovulatoryEnd },
    { phase: 'luteal', from: info.ovulatoryEnd + 1, to: L }
  ].filter(seg => seg.to >= seg.from);

  const bandsHtml = segments.map(seg => {
    const x1 = xScale(seg.from) - (seg.from === 1 ? marginX : 2);
    const x2 = xScale(seg.to) + (seg.to === L ? marginX : 2);
    return `<rect x="${x1}" y="${marginTop}" width="${Math.max(0, x2 - x1)}" height="${chartH}" fill="${getPhaseColorHex(seg.phase)}" opacity="0.14" />`;
  }).join('');

  const todayPoint = points[clamp(info.cycleDay, 1, L) - 1];

  svg.innerHTML = `
    ${bandsHtml}
    <path id="linechart-path" d="${pathD}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
    <line x1="${todayPoint.x}" y1="${marginTop}" x2="${todayPoint.x}" y2="${marginTop + chartH}" stroke="var(--text-faint)" stroke-width="1" stroke-dasharray="3,3" />
    <circle id="linechart-scrub-dot" cx="${todayPoint.x}" cy="${todayPoint.y}" r="5" fill="var(--surface-solid)" stroke-width="2.5" />
  `;

  const path = document.getElementById('linechart-path');
  const pathLen = path.getTotalLength();
  path.style.strokeDasharray = `${pathLen}`;
  path.style.strokeDashoffset = `${pathLen}`;
  // Force a reflow so the browser registers the starting offset before the
  // transition below kicks in, otherwise it jumps straight to the end state.
  path.getBoundingClientRect();
  path.style.transition = 'stroke-dashoffset 1.1s cubic-bezier(0.22, 0.8, 0.2, 1)';
  requestAnimationFrame(() => { path.style.strokeDashoffset = '0'; });

  function updateCaption(day) {
    const d = clamp(day, 1, L);
    const phase = phaseForCycleDay(d, info);
    document.getElementById('linechart-day').textContent = d === info.cycleDay ? 'Today' : `Day ${d}`;
    document.getElementById('linechart-phase').textContent = PHASE_INFO[phase].label;
    document.getElementById('cycle-blurb').textContent = PHASE_INFO[phase].blurb;
    const dot = document.getElementById('linechart-scrub-dot');
    const pt = points[d - 1];
    if (dot && pt) {
      dot.setAttribute('cx', pt.x);
      dot.setAttribute('cy', pt.y);
      dot.setAttribute('stroke', getPhaseColorHex(phase));
    }
  }
  updateCaption(info.cycleDay);

  function handlePointer(evt) {
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const clientX = evt.touches ? evt.touches[0].clientX : evt.clientX;
    const svgX = ((clientX - rect.left) / rect.width) * width;
    const day = clamp(Math.round(((svgX - marginX) / (width - marginX * 2)) * (L - 1)) + 1, 1, L);
    updateCaption(day);
  }
  svg.onclick = handlePointer;
  svg.ontouchstart = handlePointer;

  const daysAway = diffDays(fromISO(info.nextPeriodDate), fromISO(todayISO));
  if (daysAway > 1) headline.textContent = `Period in ${daysAway} days`;
  else if (daysAway === 1) headline.textContent = 'Period in 1 day';
  else if (daysAway === 0) headline.textContent = 'Period due today';
  else headline.textContent = 'Period may have started';
}

// Tapping a day here is always about period logging (this calendar lives
// entirely under My Cycle) — tapping inside an already-logged period opens
// it for editing, tapping anywhere else starts a new period anchored there.
function renderCycleMiniCalendar() {
  document.getElementById('cyclecal-label').textContent = formatMonthLabel(state.cycleCalYear, state.cycleCalMonth);
  renderDatePickerGrid(document.getElementById('cyclecal-grid'), state.cycleCalYear, state.cycleCalMonth, {
    isSelected: () => false,
    onDayClick: (iso) => {
      const match = getSortedPeriods().find(p => {
        const length = p.length || getAvgPeriodLength();
        const end = toISO(addDays(p.startDate, length - 1));
        return iso >= p.start && iso <= end;
      });
      state.logPeriodReturnToSettings = false;
      state.logPeriodReturnToCycle = true;
      hideModal('modal-cycle');
      openLogPeriodModal(match || null, match ? undefined : iso);
    }
  });
}

// ---------- Settings ----------

// Sets overrides only when the given values differ from what would be
// auto-calculated from period history; otherwise clears the override so
// the value keeps adapting as more periods get logged.
function applySettingsValues(cycleLen, periodLen) {
  state.data.settings.cycleLengthOverride = null;
  state.data.settings.periodLengthOverride = null;
  const rawCycle = getAvgCycleLength();
  const rawPeriod = getAvgPeriodLength();
  state.data.settings.cycleLengthOverride = (cycleLen && cycleLen !== rawCycle) ? cycleLen : null;
  state.data.settings.periodLengthOverride = (periodLen && periodLen !== rawPeriod) ? periodLen : null;
}

function renderSettings() {
  document.getElementById('setting-cycle-length').value = getAvgCycleLength();
  renderPeriodHistory();
  renderAllColorSwatches();
  const name = state.data.profile && state.data.profile.name;
  const email = state.user && state.user.email;
  document.getElementById('account-info').textContent = [name, email].filter(Boolean).join(' · ') || 'Signed in';
}

function formatPeriodRange(p) {
  const startLabel = fromISO(p.start).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  if (!p.length || p.length <= 1) return `${startLabel} &middot; 1 day`;
  const endLabel = addDays(fromISO(p.start), p.length - 1).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  return `${startLabel} &ndash; ${endLabel} &middot; ${p.length} days`;
}

function renderPeriodHistory() {
  const list = document.getElementById('period-history-list');
  const periods = getSortedPeriods().reverse();
  if (!periods.length) {
    list.innerHTML = '<li><button type="button" class="period-history-edit" data-add-period="true" style="text-align:center;width:100%;">Update your cycle dates</button></li>';
    return;
  }
  list.innerHTML = periods.map(p => `
    <li data-id="${p.id}">
      <button type="button" class="period-history-edit" data-edit-period="${p.id}">${formatPeriodRange(p)}</button>
      <button class="event-remove" data-remove-period="${p.id}" aria-label="Remove">&times;</button>
    </li>
  `).join('');
}

// ---------- Period logging ----------

function logPeriod(startISO, length) {
  state.data.periods.push({ id: uid(), start: startISO, length: length || null });
  saveData();
  renderMonth();
}

function renderLogPeriodPicker() {
  document.getElementById('log-period-picker-label').textContent = formatMonthLabel(state.logPeriodPickerYear, state.logPeriodPickerMonth);
  renderDatePickerGrid(document.getElementById('log-period-calendar-grid'), state.logPeriodPickerYear, state.logPeriodPickerMonth, {
    isSelected: (iso) => state.logPeriodSelectedDates.has(iso),
    onDayClick: (iso) => toggleLogPeriodDate(iso)
  });
}

function toggleLogPeriodDate(iso) {
  if (state.logPeriodSelectedDates.has(iso)) {
    state.logPeriodSelectedDates.delete(iso);
  } else {
    state.logPeriodSelectedDates.add(iso);
  }
  renderLogPeriodPicker();
  renderLogPeriodSummary();
}

function renderLogPeriodSummary() {
  const summary = document.getElementById('log-period-selection-summary');
  const dates = [...state.logPeriodSelectedDates].sort();
  if (!dates.length) {
    summary.textContent = 'Tap the days your period lasted, above.';
    return;
  }
  const range = dates.length > 1
    ? `${shortDateLabel(dates[0])} – ${shortDateLabel(dates[dates.length - 1])}`
    : shortDateLabel(dates[0]);
  summary.textContent = `${dates.length} day${dates.length === 1 ? '' : 's'} selected (${range})`;
}

// Flo-style logging: starting a new period pre-selects the whole predicted
// window (today/anchor day plus the average period length) instead of a
// single day, so day one just needs confirming/trimming rather than tapping
// one by one. Editing an existing period still starts from its real length.
function openLogPeriodModal(period, anchorISO) {
  const heading = document.getElementById('log-period-heading');
  const editActions = document.getElementById('log-period-edit-actions');

  if (period) {
    state.editingPeriodId = period.id;
    const length = period.length || getAvgPeriodLength();
    const startDate = fromISO(period.start);
    state.logPeriodSelectedDates = new Set(Array.from({ length }, (_, i) => toISO(addDays(startDate, i))));
    heading.textContent = 'Edit period';
    editActions.classList.remove('hidden');
  } else {
    state.editingPeriodId = null;
    const predictedLength = getAvgPeriodLength();
    const startDate = fromISO(anchorISO || toISO(new Date()));
    state.logPeriodSelectedDates = new Set(Array.from({ length: predictedLength }, (_, i) => toISO(addDays(startDate, i))));
    heading.textContent = 'Log a period';
    editActions.classList.add('hidden');
  }

  const anchor = fromISO([...state.logPeriodSelectedDates].sort()[0]);
  state.logPeriodPickerYear = anchor.getFullYear();
  state.logPeriodPickerMonth = anchor.getMonth();
  renderLogPeriodPicker();
  renderLogPeriodSummary();
  showModal('modal-log-period');
}

function closeLogPeriodModal() {
  hideModal('modal-log-period');
  renderPeriodHistory();
  renderSettings();
  if (state.logPeriodReturnToSettings) {
    state.logPeriodReturnToSettings = false;
    showModal('modal-settings');
  } else if (state.logPeriodReturnToCycle) {
    state.logPeriodReturnToCycle = false;
    renderCycleLineChart();
    showModal('modal-cycle');
  }
}

// ---------- Welcome wizard (signup / login) ----------

function showWelcomeStep(stepId) {
  document.querySelectorAll('.welcome-step').forEach(el => el.classList.add('hidden'));
  document.getElementById(stepId).classList.remove('hidden');
}

function showLoading() {
  document.getElementById('welcome-loading').classList.remove('hidden');
}

function hideLoading() {
  document.getElementById('welcome-loading').classList.add('hidden');
}

function renderWelcomePicker() {
  document.getElementById('welcome-picker-label').textContent = formatMonthLabel(state.welcomePickerYear, state.welcomePickerMonth);
  renderDatePickerGrid(document.getElementById('welcome-calendar-grid'), state.welcomePickerYear, state.welcomePickerMonth, {
    isSelected: (iso) => state.welcomePeriodDates.has(iso),
    onDayClick: (iso) => handleWelcomePeriodDayClick(iso)
  });
}

// First tap on an empty selection auto-fills a 5-day guess from that date;
// after that, every tap just toggles that single day on/off.
function handleWelcomePeriodDayClick(iso) {
  if (state.welcomePeriodDates.size === 0) {
    const start = fromISO(iso);
    for (let i = 0; i < 5; i++) state.welcomePeriodDates.add(toISO(addDays(start, i)));
  } else if (state.welcomePeriodDates.has(iso)) {
    state.welcomePeriodDates.delete(iso);
  } else {
    state.welcomePeriodDates.add(iso);
  }
  renderWelcomePicker();
  renderWelcomeSelectionSummary();
}

function renderWelcomeSelectionSummary() {
  const summary = document.getElementById('welcome-selection-summary');
  const dates = [...state.welcomePeriodDates].sort();
  if (!dates.length) {
    summary.textContent = 'Tap the first day of your last period, above.';
    return;
  }
  const range = dates.length > 1
    ? `${shortDateLabel(dates[0])} – ${shortDateLabel(dates[dates.length - 1])}`
    : shortDateLabel(dates[0]);
  summary.textContent = `${dates.length} day${dates.length === 1 ? '' : 's'} selected (${range})`;
}

function humanizeAuthError(err) {
  const code = err && err.code;
  const map = {
    'auth/email-already-in-use': 'That email already has an account — try logging in instead.',
    'auth/invalid-email': 'That doesn\'t look like a valid email address.',
    'auth/weak-password': 'Password needs to be at least 6 characters.',
    'auth/wrong-password': 'Wrong password.',
    'auth/invalid-credential': 'Incorrect email or password.',
    'auth/user-not-found': 'No account found with that email.',
    'auth/popup-closed-by-user': 'Google sign-in was closed before finishing.',
    'auth/network-request-failed': 'Network error — check your connection and try again.'
  };
  return map[code] || 'Something went wrong. Please try again.';
}

function renderSharedHomeExitButton() {
  const btn = document.getElementById('btn-shared-logout');
  if (state.previewingSharedHome) {
    btn.innerHTML = '&#8592;';
    btn.title = 'Back to Cycle';
    btn.setAttribute('aria-label', 'Back to Cycle');
  } else {
    btn.innerHTML = '&#9881;';
    btn.title = 'Log out';
    btn.setAttribute('aria-label', 'Log out');
  }
}

function showSharedHome() {
  state.previewingSharedHome = false;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('group-view-shell').classList.add('hidden');
  document.getElementById('shared-home-shell').classList.remove('hidden');
  renderSharedHomeExitButton();
  startSharedHome();
}

// Lets a personal-dashboard user peek at the Shared Calendar Home shell
// (same page a real shared account sees) without touching their own
// accountType or logging them out — just a visibility toggle with a way back.
function previewSharedHome() {
  state.previewingSharedHome = true;
  document.getElementById('app').classList.add('hidden');
  document.getElementById('group-view-shell').classList.add('hidden');
  document.getElementById('shared-home-shell').classList.remove('hidden');
  renderSharedHomeExitButton();
  startSharedHome();
}

function showPersonalApp() {
  cleanupGroupSubscription();
  stopSharedHome();
  document.getElementById('shared-home-shell').classList.add('hidden');
  document.getElementById('group-view-shell').classList.add('hidden');
  document.getElementById('app').classList.remove('hidden');
}

// ---------- Shared calendar: groups dashboard ----------

function startSharedHome() {
  if (!state.user) return;
  if (state.groupsUnsub) state.groupsUnsub();
  state.groupsUnsub = window.CycleAuth.subscribeToUserGroups(state.user.uid, (groups) => {
    state.groups = groups;
    renderGroupsList();
    if (state.activeGroupId) {
      const active = groups.find(g => g.id === state.activeGroupId);
      if (active) {
        renderGroupViewHeader(active);
        if (!document.getElementById('modal-group-settings').classList.contains('hidden')) {
          openGroupSettingsModal();
        }
      }
    }
  });
}

function stopSharedHome() {
  if (state.groupsUnsub) { state.groupsUnsub(); state.groupsUnsub = null; }
}

function renderGenericColorSwatches(containerId, selected) {
  const container = document.getElementById(containerId);
  container.innerHTML = COLOR_PRESETS.map(hex => `
    <button type="button" class="color-swatch${hex === selected ? ' selected' : ''}" style="background:${hex}" data-color="${hex}" aria-label="Choose colour"></button>
  `).join('');
}

function memberInitial(info) {
  return (info && info.name ? info.name.trim().charAt(0).toUpperCase() : '') || '?';
}

function renderGroupsList() {
  const list = document.getElementById('groups-list');
  const emptyHint = document.getElementById('groups-empty-hint');
  if (!state.groups.length) {
    list.innerHTML = '';
    emptyHint.classList.remove('hidden');
    return;
  }
  emptyHint.classList.add('hidden');
  list.innerHTML = state.groups.map(group => {
    const memberInfo = group.memberInfo || {};
    const avatars = (group.memberUids || []).slice(0, 5).map(uid => {
      const info = memberInfo[uid] || {};
      return `<span class="member-avatar" style="background:${info.color || '#999'}">${memberInitial(info)}</span>`;
    }).join('');
    return `
      <button type="button" class="group-card" data-group="${group.id}">
        <span class="group-card-name">${escapeHtml(group.name || 'Untitled group')}</span>
        <span class="group-member-avatars">${avatars}</span>
      </button>
    `;
  }).join('');

  list.querySelectorAll('[data-group]').forEach(btn => {
    btn.addEventListener('click', () => enterGroup(btn.dataset.group));
  });
}

function extractGroupId(code) {
  const trimmed = (code || '').trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    const fromParam = url.searchParams.get('join');
    if (fromParam) return fromParam;
  } catch (e) {
    // Not a full URL — fall through to treating it as a bare code/fragment.
  }
  const fragMatch = trimmed.match(/[?&]join=([^&\s]+)/);
  if (fragMatch) return decodeURIComponent(fragMatch[1]);
  return trimmed;
}

function maybeHandlePendingJoin() {
  if (!state.pendingJoinCode) return;
  const code = state.pendingJoinCode;
  state.pendingJoinCode = null;
  document.getElementById('join-group-code').value = code;
  document.getElementById('join-group-error').textContent = '';
  state.pendingJoinGroupColor = COLOR_PRESETS[0];
  renderGenericColorSwatches('join-group-color-swatches', state.pendingJoinGroupColor);
  showModal('modal-join-group');
}

// ---------- Shared calendar: inside a group ----------

function cleanupGroupSubscription() {
  if (state.groupEventsUnsub) { state.groupEventsUnsub(); state.groupEventsUnsub = null; }
  if (state.groupNotesUnsub) { state.groupNotesUnsub(); state.groupNotesUnsub = null; }
  state.activeGroupId = null;
  state.groupEvents = [];
  state.groupNotes = [];
}

function exitGroup() {
  cleanupGroupSubscription();
  document.getElementById('group-view-shell').classList.add('hidden');
  document.getElementById('shared-home-shell').classList.remove('hidden');
}

async function enterGroup(groupId) {
  let group = state.groups.find(g => g.id === groupId);
  if (!group) {
    try { group = await window.CycleAuth.getGroup(groupId); } catch (e) { console.error('Failed to load group', e); }
  }
  if (!group) return;

  state.activeGroupId = groupId;
  const today = new Date();
  state.groupViewYear = today.getFullYear();
  state.groupViewMonth = today.getMonth();

  if (state.groupEventsUnsub) state.groupEventsUnsub();
  state.groupEvents = [];
  state.groupEventsUnsub = window.CycleAuth.subscribeToGroupEvents(groupId, (events) => {
    state.groupEvents = events;
    renderGroupCalendar();
    if (!document.getElementById('modal-group-day').classList.contains('hidden')) {
      renderGroupDayEventsList(state.groupActiveDayISO);
    }
  });

  if (state.groupNotesUnsub) state.groupNotesUnsub();
  state.groupNotes = [];
  state.groupNotesUnsub = window.CycleAuth.subscribeToGroupNotes(groupId, (notes) => {
    state.groupNotes = notes;
    renderGroupNotes();
  });

  renderGroupViewHeader(group);
  renderGroupCalendar();
  renderGroupNotes();

  document.getElementById('shared-home-shell').classList.add('hidden');
  document.getElementById('group-view-shell').classList.remove('hidden');
}

function renderGroupViewHeader(group) {
  document.getElementById('group-view-name').textContent = group.name || 'Untitled group';

  const avatarsEl = document.getElementById('group-member-avatars');
  const memberInfo = group.memberInfo || {};
  avatarsEl.innerHTML = (group.memberUids || []).map(uid => {
    const info = memberInfo[uid] || {};
    return `<span class="member-avatar" style="background:${info.color || '#999'}" title="${escapeHtml(info.name || '')}">${memberInitial(info)}</span>`;
  }).join('');

  const bg = document.getElementById('group-view-bg');
  const background = group.background;
  if (background && background.type === 'photo' && background.value) {
    bg.style.background = `url(${background.value}) center/cover`;
  } else if (background && background.type === 'gradient' && background.value) {
    bg.style.background = background.value;
  } else {
    bg.style.background = 'none';
  }
}

function groupEventsForDate(iso) {
  return state.groupEvents
    .filter(ev => ev.date === iso)
    .sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
}

function renderGroupCalendar() {
  const { groupViewYear, groupViewMonth } = state;
  document.getElementById('group-month-label').textContent = formatMonthLabel(groupViewYear, groupViewMonth);
  const grid = document.getElementById('group-calendar-grid');
  grid.innerHTML = '';

  const firstOfMonth = new Date(groupViewYear, groupViewMonth, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(groupViewYear, groupViewMonth + 1, 0).getDate();
  const todayISO = toISO(new Date());

  for (let i = 0; i < startWeekday; i++) {
    const cell = document.createElement('div');
    cell.className = 'square-cell empty';
    grid.appendChild(cell);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = toISO(new Date(groupViewYear, groupViewMonth, day));
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'square-cell';
    if (iso === todayISO) cell.classList.add('today');

    const num = document.createElement('span');
    num.className = 'square-num';
    num.textContent = String(day);
    cell.appendChild(num);

    const dayEvents = groupEventsForDate(iso);
    if (dayEvents.length) {
      const peek = document.createElement('span');
      peek.className = 'square-peek';
      peek.style.color = dayEvents[0].color || 'var(--accent)';
      peek.textContent = dayEvents.length === 1 ? dayEvents[0].title : `${dayEvents.length} plans`;
      cell.appendChild(peek);
    }

    cell.addEventListener('click', () => openGroupDayModal(iso));
    grid.appendChild(cell);
  }
}

function resetGroupEventForm() {
  state.editingGroupEventId = null;
  document.getElementById('group-event-title').value = '';
  document.getElementById('group-event-time').value = '';
  document.getElementById('group-event-form-submit').textContent = 'Add';
  document.getElementById('group-event-edit-actions').classList.add('hidden');
}

function renderGroupDayEventsList(iso) {
  const list = document.getElementById('group-day-events-list');
  const items = groupEventsForDate(iso);
  if (!items.length) {
    list.innerHTML = '<li class="inbox-empty">Nothing planned yet</li>';
    return;
  }
  list.innerHTML = items.map(ev => `
    <li data-edit-group-event="${ev.id}" style="cursor:pointer;">
      <span style="width:8px;height:8px;border-radius:999px;background:${ev.color || 'var(--accent)'};flex-shrink:0;display:inline-block;"></span>
      <span class="inbox-title">${ev.time ? `${ev.time} &middot; ` : ''}${escapeHtml(ev.title)}</span>
    </li>
  `).join('');
  list.querySelectorAll('[data-edit-group-event]').forEach(li => {
    li.addEventListener('click', () => startEditingGroupEvent(li.dataset.editGroupEvent));
  });
}

function startEditingGroupEvent(id) {
  const ev = state.groupEvents.find(e => e.id === id);
  if (!ev) return;
  state.editingGroupEventId = id;
  document.getElementById('group-event-title').value = ev.title;
  document.getElementById('group-event-time').value = ev.time || '';
  document.getElementById('group-event-form-submit').textContent = 'Save';
  document.getElementById('group-event-edit-actions').classList.remove('hidden');
}

function openGroupDayModal(iso) {
  state.groupActiveDayISO = iso;
  document.getElementById('group-day-modal-date').textContent = formatDayHeading(iso);
  resetGroupEventForm();
  renderGroupDayEventsList(iso);
  showModal('modal-group-day');
}

function openGroupSettingsModal() {
  const group = state.groups.find(g => g.id === state.activeGroupId);
  if (!group) return;
  document.getElementById('group-settings-name').textContent = group.name || 'Untitled group';
  document.getElementById('group-invite-link').value = `${location.origin}${location.pathname}?join=${state.activeGroupId}`;
  document.getElementById('invite-link-copied').classList.add('hidden');
  renderGroupMembersList(group);

  const myInfo = (group.memberInfo || {})[state.user.uid];
  renderGenericColorSwatches('group-settings-color-swatches', (myInfo && myInfo.color) || COLOR_PRESETS[0]);

  renderGradientSwatches(group);
  showModal('modal-group-settings');
}

function renderGroupMembersList(group) {
  const list = document.getElementById('group-members-list');
  const memberInfo = group.memberInfo || {};
  list.innerHTML = (group.memberUids || []).map(uid => {
    const info = memberInfo[uid] || {};
    return `
      <div class="group-member-row">
        <span class="member-avatar" style="background:${info.color || '#999'}">${memberInitial(info)}</span>
        <span>${escapeHtml(info.name || 'Member')}${uid === state.user.uid ? ' (you)' : ''}</span>
      </div>
    `;
  }).join('');
}

function renderGradientSwatches(group) {
  const container = document.getElementById('group-gradient-swatches');
  const background = group.background;
  const selected = background && background.type === 'gradient' ? background.value : null;
  container.innerHTML = GRADIENT_PRESETS.map((g, i) => `
    <button type="button" class="gradient-swatch${g === selected ? ' selected' : ''}" style="background:${g}" data-gradient-index="${i}" aria-label="Choose background"></button>
  `).join('');
}

// ---------- Shared calendar: notes board ----------

function renderGroupNotes() {
  const list = document.getElementById('group-notes-list');
  if (!state.groupNotes.length) {
    list.innerHTML = '<li class="inbox-empty">No notes yet</li>';
    return;
  }
  const sorted = [...state.groupNotes].sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''));
  list.innerHTML = sorted.map(note => `
    <li data-note="${note.id}">
      <span style="width:8px;height:8px;border-radius:999px;background:${note.color || 'var(--accent)'};flex-shrink:0;display:inline-block;"></span>
      <span class="inbox-title">${escapeHtml(note.text || '')}</span>
      <button data-delete-note="${note.id}" title="Delete" aria-label="Delete">&times;</button>
    </li>
  `).join('');
  list.querySelectorAll('[data-delete-note]').forEach(btn => {
    btn.addEventListener('click', () => {
      window.CycleAuth.deleteGroupNote(state.activeGroupId, btn.dataset.deleteNote).catch(err => {
        console.error('Failed to delete note', err);
      });
    });
  });
}

// ---------- Shared calendar: recurring-event shortcut (pick arbitrary days) ----------

// A plain multi-select day grid with no cycle/phase styling — unlike
// renderDatePickerGrid, this must never show personal health data since
// it's used inside a shared group.
function renderGroupDatePickerGrid(gridEl, year, month, selectedDates, onDayClick) {
  gridEl.innerHTML = '';
  const firstOfMonth = new Date(year, month, 1);
  const startWeekday = firstOfMonth.getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayISO = toISO(new Date());

  for (let i = 0; i < startWeekday; i++) {
    const cell = document.createElement('div');
    cell.className = 'day-cell empty';
    gridEl.appendChild(cell);
  }

  for (let day = 1; day <= daysInMonth; day++) {
    const iso = toISO(new Date(year, month, day));
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'day-cell';
    if (iso === todayISO) cell.classList.add('today');
    if (selectedDates.has(iso)) cell.classList.add('selected');

    const circle = document.createElement('div');
    circle.className = 'day-num-circle';
    circle.textContent = String(day);
    cell.appendChild(circle);

    cell.addEventListener('click', () => onDayClick(iso));
    gridEl.appendChild(cell);
  }
}

function renderGroupRecurringPicker() {
  document.getElementById('group-recurring-picker-label').textContent = formatMonthLabel(state.groupRecurringPickerYear, state.groupRecurringPickerMonth);
  renderGroupDatePickerGrid(
    document.getElementById('group-recurring-calendar-grid'),
    state.groupRecurringPickerYear,
    state.groupRecurringPickerMonth,
    state.groupRecurringDates,
    (iso) => {
      if (state.groupRecurringDates.has(iso)) state.groupRecurringDates.delete(iso);
      else state.groupRecurringDates.add(iso);
      renderGroupRecurringPicker();
      renderGroupRecurringSelectionSummary();
    }
  );
}

function renderGroupRecurringSelectionSummary() {
  const n = state.groupRecurringDates.size;
  document.getElementById('group-recurring-selection-summary').textContent = n
    ? `${n} day${n === 1 ? '' : 's'} selected`
    : 'Tap the days this applies to';
}

function openGroupRecurringModal() {
  document.getElementById('group-recurring-title').value = '';
  state.groupRecurringDates = new Set();
  state.groupRecurringPickerYear = state.groupViewYear;
  state.groupRecurringPickerMonth = state.groupViewMonth;
  renderGroupRecurringPicker();
  renderGroupRecurringSelectionSummary();
  showModal('modal-group-recurring');
}

function showPendingScreen(kind) {
  showPersonalApp();
  const heading = document.getElementById('pending-heading');
  const text = document.getElementById('pending-text');
  if (kind === 'denied') {
    heading.textContent = 'Access request declined';
    text.textContent = "Your Personal Dashboard request wasn't approved. You're welcome to use Shared Calendar Home instead.";
  } else {
    heading.textContent = 'Request submitted';
    text.textContent = "Your Personal Dashboard access is waiting for approval. Check back soon — you'll get in as soon as it's approved.";
  }
  showWelcomeStep('welcome-step-pending');
  showModal('modal-onboarding');
}

// Shared finish step for both email/password signup and Google sign-up:
// awaits the auth call, then builds the new account's data from whatever
// was collected earlier in the wizard (name, period days, cycle length,
// accent colour) and saves it as that user's very first cloud record.
// A 'shared' account skips all of that cycle-specific data entirely and
// lands on the Shared Calendar Home shell instead of the main app.
async function finishAccountCreation(authAction, errorElId) {
  const errorEl = document.getElementById(errorElId);
  errorEl.textContent = '';
  showLoading();
  try {
    const cred = await authAction();
    const newData = defaultData();
    newData.onboarded = true;
    newData.accountType = state.welcomeAccountType || 'personal';
    newData.profile.name = state.welcomeName;

    if (newData.accountType === 'personal') {
      const dates = [...state.welcomePeriodDates].sort();
      if (dates.length) {
        newData.periods.push({ id: uid(), start: dates[0], length: dates.length });
      }
      newData.settings.cycleLengthOverride = (state.welcomeCycleLength && state.welcomeCycleLength !== 28) ? state.welcomeCycleLength : null;
      newData.settings.accentColor = state.data.settings.accentColor;
    }

    state.user = cred.user;
    state.data = newData;
    saveData();

    if (newData.accountType === 'personal') {
      await window.CycleAuth.createAccessRequest(cred.user.uid, cred.user.email || '', newData.profile.name);
      hideLoading();
      showPendingScreen('pending');
    } else {
      hideLoading();
      hideModal('modal-onboarding');
      showSharedHome();
    }
  } catch (err) {
    hideLoading();
    errorEl.textContent = humanizeAuthError(err);
  }
}

async function finishLogin(authAction) {
  const errorEl = document.getElementById('login-error');
  errorEl.textContent = '';
  showLoading();
  try {
    await authAction();
    // onAuthStateChanged will pick up the new session, fetch cloud data, and render.
  } catch (err) {
    hideLoading();
    errorEl.textContent = humanizeAuthError(err);
  }
}

function removePeriod(id) {
  state.data.periods = state.data.periods.filter(p => p.id !== id);
  saveData();
  renderMonth();
  renderPeriodHistory();
  renderSettings();
}

// ---------- Data export/import ----------

function exportData() {
  const blob = new Blob([JSON.stringify(state.data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `cycle-calendar-backup-${toISO(new Date())}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      state.data = normalizeData(parsed);
      saveData();
      applyAccentColor();
      renderAll();
      alert('Backup imported.');
    } catch (e) {
      alert('That file could not be read as a backup.');
    }
  };
  reader.readAsText(file);
}

// ---------- Init / wiring ----------

function renderAll() {
  updateCalendarMode();
  renderMonth();
  renderHomeScreen();
  renderInbox();
  renderShoppingList();
  renderSettings();
  syncPagerHeight();
}

function init() {
  const today = new Date();
  state.viewYear = today.getFullYear();
  state.viewMonth = today.getMonth();

  const joinParam = new URLSearchParams(location.search).get('join');
  if (joinParam) {
    state.pendingJoinCode = joinParam;
    history.replaceState({}, '', location.pathname);
  }

  applyAccentColor();
  renderAllColorSwatches();
  renderAll();

  state.welcomePickerYear = today.getFullYear();
  state.welcomePickerMonth = today.getMonth();
  renderWelcomePicker();
  renderWelcomeSelectionSummary();

  showLoading();
  window.CycleAuth.onAuthStateChanged(async (user) => {
    if (user) {
      state.user = user;
      try {
        const cloudData = await window.CycleAuth.getUserDoc(user.uid);
        if (cloudData) state.data = normalizeData(cloudData);
      } catch (err) {
        console.error('Failed to load cloud data', err);
      }

      if (state.data.accountType === 'shared') {
        hideModal('modal-onboarding');
        hideLoading();
        showSharedHome();
        maybeHandlePendingJoin();
        return;
      }

      if (state.data.accountType === 'personal') {
        let reqStatus = 'pending'; // fail closed: only an explicit 'approved' lets them in
        try {
          const req = await window.CycleAuth.getAccessRequest(user.uid);
          if (req) reqStatus = req.status;
        } catch (err) {
          console.error('Failed to check access request', err);
        }
        if (reqStatus !== 'approved') {
          hideLoading();
          showPendingScreen(reqStatus === 'denied' ? 'denied' : 'pending');
          return;
        }
      }

      showPersonalApp();
      hideModal('modal-onboarding');
      applyAccentColor();
      renderAll();
      goToPage('today');
      hideLoading();
      maybeHandlePendingJoin();
    } else {
      state.user = null;
      showPersonalApp();
      hideLoading();
      showModal('modal-onboarding');
      showWelcomeStep('welcome-step-landing');
    }
  });

  // Month nav
  document.getElementById('btn-prev-month').addEventListener('click', () => {
    state.viewMonth--;
    if (state.viewMonth < 0) { state.viewMonth = 11; state.viewYear--; }
    renderMonth();
  });
  document.getElementById('btn-next-month').addEventListener('click', () => {
    state.viewMonth++;
    if (state.viewMonth > 11) { state.viewMonth = 0; state.viewYear++; }
    renderMonth();
  });
  document.getElementById('btn-today').addEventListener('click', () => {
    state.viewYear = today.getFullYear();
    state.viewMonth = today.getMonth();
    renderMonth();
  });

  // Modal close buttons
  document.querySelectorAll('[data-close]').forEach(btn => {
    btn.addEventListener('click', () => hideModal(btn.dataset.close));
  });
  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay && overlay.id !== 'modal-onboarding') hideModal(overlay.id);
    });
  });

  // Brain / Shopping list drawer tabs
  document.querySelectorAll('.drawer-tab').forEach(btn => {
    btn.addEventListener('click', () => {
      setDrawerTab(btn.dataset.tab);
      if (state.brainDrawerState === 'collapsed') setBrainDrawerState('medium');
    });
  });

  document.getElementById('inbox-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('inbox-input');
    const title = input.value.trim();
    if (!title) return;
    if (state.drawerTab === 'shopping') addShoppingItem(title);
    else addInboxItem(title);
    input.value = '';
  });

  document.getElementById('inbox-list').addEventListener('click', (e) => {
    const scheduleId = e.target.dataset.inboxSchedule;
    const removeId = e.target.dataset.inboxRemove;
    if (scheduleId) {
      const input = e.target.parentElement.querySelector(`[data-assign="${scheduleId}"]`);
      input.classList.add('active');
      input.showPicker ? input.showPicker() : input.focus();
    } else if (removeId) {
      removeInboxItem(removeId);
    }
  });

  document.getElementById('inbox-list').addEventListener('change', (e) => {
    if (e.target.dataset.assign) {
      assignInboxItemToDate(e.target.dataset.assign, e.target.value);
    }
  });

  document.getElementById('shopping-list').addEventListener('click', (e) => {
    const toggleId = e.target.closest('[data-toggle-shopping]')?.dataset.toggleShopping;
    const removeId = e.target.closest('[data-shopping-remove]')?.dataset.shoppingRemove;
    if (toggleId) toggleShoppingItem(toggleId);
    else if (removeId) removeShoppingItem(removeId);
  });

  document.getElementById('home-brain-pinboard').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-pop-inbox]');
    if (!btn || btn.classList.contains('popping')) return;
    const id = btn.dataset.popInbox;
    btn.classList.add('popping');
    if (navigator.vibrate) navigator.vibrate(18);
    setTimeout(() => removeInboxItem(id), 320);
  });

  // Day modal: add/edit event
  document.getElementById('event-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const titleInput = document.getElementById('event-title');
    const timeInput = document.getElementById('event-time');
    const endInput = document.getElementById('event-end-date');
    const recurSelect = document.getElementById('event-recurrence');
    const untilInput = document.getElementById('event-recur-until');
    const title = titleInput.value.trim();
    if (!title || !state.activeDayISO) return;
    const iso = state.activeDayISO;
    const endDate = endInput.value && endInput.value >= iso ? endInput.value : iso;
    const recurrence = recurSelect.value ? { freq: recurSelect.value, until: untilInput.value } : null;
    const color = state.pendingEventColor || null;

    if (state.editingEventId) {
      const ev = state.data.eventRecords.find(e2 => e2.id === state.editingEventId);
      if (ev) {
        ev.title = title;
        ev.time = timeInput.value || null;
        ev.endDate = endDate;
        ev.recurrence = recurrence;
        ev.color = color;
      }
    } else {
      addEventRecord({ title, time: timeInput.value || null, startDate: iso, endDate, recurrence, color });
    }
    saveData();
    resetEventForm();
    renderDayTimeline(iso);
    renderMonth();
    renderHomeScreen();
  });

  document.getElementById('day-timeline').addEventListener('click', (e) => {
    const editId = e.target.closest('[data-edit-event]')?.dataset.editEvent;
    if (editId) {
      startEditingEvent(state.activeDayISO, editId);
      return;
    }
    const hourRow = e.target.closest('.timeline-hour-row');
    if (hourRow) {
      resetEventForm();
      const hour = String(hourRow.dataset.hour).padStart(2, '0');
      document.getElementById('event-time').value = `${hour}:00`;
      document.getElementById('event-title').focus();
    }
  });

  document.getElementById('btn-cancel-edit-event').addEventListener('click', () => {
    resetEventForm();
  });

  document.getElementById('btn-delete-edit-event').addEventListener('click', () => {
    if (!state.editingEventId || !state.activeDayISO) return;
    const iso = state.activeDayISO;
    state.data.eventRecords = state.data.eventRecords.filter(ev => ev.id !== state.editingEventId);
    saveData();
    resetEventForm();
    renderDayTimeline(iso);
    renderMonth();
    renderHomeScreen();
  });

  // Event options: toggle panel, recurrence until-date, colour swatches
  document.getElementById('btn-toggle-event-options').addEventListener('click', () => {
    document.getElementById('event-options').classList.toggle('hidden');
  });

  document.getElementById('event-recurrence').addEventListener('change', (e) => {
    const untilInput = document.getElementById('event-recur-until');
    const untilRow = document.getElementById('event-recur-until-row');
    const active = !!e.target.value;
    untilRow.classList.toggle('hidden', !active);
    untilInput.required = active;
  });

  document.getElementById('event-end-date').addEventListener('change', (e) => {
    document.getElementById('event-recur-until').min = e.target.value;
  });

  document.getElementById('event-color-swatches').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-color]');
    if (!btn) return;
    state.pendingEventColor = btn.dataset.color || null;
    renderEventColorSwatches();
  });

  // Calendar view cycle: dots -> squares -> accordion -> dots
  document.getElementById('btn-expand-view').addEventListener('click', () => {
    const order = ['squares', 'accordion'];
    const next = order[(order.indexOf(state.data.settings.calendarMode) + 1) % order.length];
    state.data.settings.calendarMode = next;
    saveData();
    if (next === 'accordion' && !state.viewWeekStart) {
      state.viewWeekStart = getWeekStart(new Date());
    }
    updateCalendarMode();
    renderMonth();
  });

  document.getElementById('btn-prev-week').addEventListener('click', () => {
    state.viewWeekStart = addDays(state.viewWeekStart, -7);
    renderAccordion();
  });
  document.getElementById('btn-next-week').addEventListener('click', () => {
    state.viewWeekStart = addDays(state.viewWeekStart, 7);
    renderAccordion();
  });
  document.getElementById('btn-this-week').addEventListener('click', () => {
    state.viewWeekStart = getWeekStart(new Date());
    renderAccordion();
  });

  // Log period modal
  document.getElementById('btn-log-period').addEventListener('click', () => {
    state.logPeriodReturnToSettings = false;
    state.logPeriodReturnToCycle = true;
    hideModal('modal-cycle');
    openLogPeriodModal(null);
  });
  document.getElementById('btn-cyclecal-prev-month').addEventListener('click', () => {
    state.cycleCalMonth--;
    if (state.cycleCalMonth < 0) { state.cycleCalMonth = 11; state.cycleCalYear--; }
    renderCycleMiniCalendar();
  });
  document.getElementById('btn-cyclecal-next-month').addEventListener('click', () => {
    state.cycleCalMonth++;
    if (state.cycleCalMonth > 11) { state.cycleCalMonth = 0; state.cycleCalYear++; }
    renderCycleMiniCalendar();
  });
  document.getElementById('btn-log-period-prev-month').addEventListener('click', () => {
    state.logPeriodPickerMonth--;
    if (state.logPeriodPickerMonth < 0) { state.logPeriodPickerMonth = 11; state.logPeriodPickerYear--; }
    renderLogPeriodPicker();
  });
  document.getElementById('btn-log-period-next-month').addEventListener('click', () => {
    state.logPeriodPickerMonth++;
    if (state.logPeriodPickerMonth > 11) { state.logPeriodPickerMonth = 0; state.logPeriodPickerYear++; }
    renderLogPeriodPicker();
  });
  document.getElementById('log-period-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const dates = [...state.logPeriodSelectedDates].sort();
    if (!dates.length) return;
    const startISO = dates[0];
    const length = dates.length;
    if (state.editingPeriodId) {
      const p = state.data.periods.find(p2 => p2.id === state.editingPeriodId);
      if (p) { p.start = startISO; p.length = length; }
      saveData();
      renderMonth();
    } else {
      logPeriod(startISO, length);
    }
    closeLogPeriodModal();
  });
  document.getElementById('btn-delete-log-period').addEventListener('click', () => {
    if (state.editingPeriodId) removePeriod(state.editingPeriodId);
    closeLogPeriodModal();
  });
  document.getElementById('btn-cancel-log-period-edit').addEventListener('click', () => {
    closeLogPeriodModal();
  });

  // Cycle modal
  document.getElementById('menu-item-cycle').addEventListener('click', () => {
    document.getElementById('topbar-menu').classList.add('hidden');
    renderCycleLineChart();
    showModal('modal-cycle');
  });
  document.getElementById('btn-cycle-log-today').addEventListener('click', () => {
    logPeriod(toISO(new Date()), null);
    renderCycleLineChart();
    renderSettings();
  });
  document.getElementById('btn-cycle-open-settings').addEventListener('click', () => {
    hideModal('modal-cycle');
    renderSettings();
    showModal('modal-settings');
  });

  // Topbar menu (pattern log + settings)
  document.getElementById('btn-menu').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('topbar-menu').classList.toggle('hidden');
  });
  document.addEventListener('click', (e) => {
    const menu = document.getElementById('topbar-menu');
    if (!menu.classList.contains('hidden') && !e.target.closest('.topbar-menu-wrap')) {
      menu.classList.add('hidden');
    }
  });

  // Pattern log modal
  document.getElementById('menu-item-patterns').addEventListener('click', () => {
    document.getElementById('topbar-menu').classList.add('hidden');
    openPatternsModal(toISO(new Date()));
  });

  document.getElementById('pattern-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('pattern-text');
    const text = input.value.trim();
    if (!text || !state.pendingPatternDates.size) return;
    addPatternEntry(text);
    input.value = '';
  });

  document.getElementById('pattern-list').addEventListener('click', (e) => {
    const removeId = e.target.dataset.removePattern;
    if (removeId) removePatternEntry(removeId);
  });

  document.getElementById('pattern-selected-days').addEventListener('click', (e) => {
    const iso = e.target.dataset.removeDay;
    if (!iso) return;
    state.pendingPatternDates.delete(iso);
    renderPatternSelectedDays();
    renderPatternList();
    if (!document.getElementById('pattern-date-picker').classList.contains('hidden')) renderPatternPicker();
  });

  document.getElementById('btn-pattern-pick-date').addEventListener('click', () => {
    const picker = document.getElementById('pattern-date-picker');
    const btn = document.getElementById('btn-pattern-pick-date');
    if (picker.classList.contains('hidden')) {
      const anchorISO = sortedPendingDates()[0] || toISO(new Date());
      const d = fromISO(anchorISO);
      state.patternPickerYear = d.getFullYear();
      state.patternPickerMonth = d.getMonth();
      renderPatternPicker();
      picker.classList.remove('hidden');
      btn.textContent = 'Hide calendar ▲';
    } else {
      picker.classList.add('hidden');
      btn.textContent = '+ Add another day ▾';
    }
  });

  document.getElementById('btn-pattern-prev-month').addEventListener('click', () => {
    state.patternPickerMonth--;
    if (state.patternPickerMonth < 0) { state.patternPickerMonth = 11; state.patternPickerYear--; }
    renderPatternPicker();
  });
  document.getElementById('btn-pattern-next-month').addEventListener('click', () => {
    state.patternPickerMonth++;
    if (state.patternPickerMonth > 11) { state.patternPickerMonth = 0; state.patternPickerYear++; }
    renderPatternPicker();
  });

  // Meal diary modal
  document.getElementById('menu-item-shared-home').addEventListener('click', () => {
    document.getElementById('topbar-menu').classList.add('hidden');
    previewSharedHome();
  });

  document.getElementById('menu-item-meals').addEventListener('click', () => {
    document.getElementById('topbar-menu').classList.add('hidden');
    state.mealDiaryDate = toISO(new Date());
    state.mealsWeekStart = null;
    setMealsMode('day');
    renderMealDiary();
    showModal('modal-meals');
  });
  document.getElementById('btn-meals-prev-day').addEventListener('click', () => {
    state.mealDiaryDate = toISO(addDays(fromISO(state.mealDiaryDate), -1));
    renderMealDiary();
  });
  document.getElementById('btn-meals-next-day').addEventListener('click', () => {
    state.mealDiaryDate = toISO(addDays(fromISO(state.mealDiaryDate), 1));
    renderMealDiary();
  });
  document.getElementById('btn-meals-today').addEventListener('click', () => {
    state.mealDiaryDate = toISO(new Date());
    renderMealDiary();
  });

  document.querySelectorAll('#meals-mode-toggle .mode-btn').forEach(btn => {
    btn.addEventListener('click', () => setMealsMode(btn.dataset.mode));
  });
  document.getElementById('btn-meals-week-prev').addEventListener('click', () => {
    state.mealsWeekStart = addDays(state.mealsWeekStart, -7);
    renderMealsWeek();
  });
  document.getElementById('btn-meals-week-next').addEventListener('click', () => {
    state.mealsWeekStart = addDays(state.mealsWeekStart, 7);
    renderMealsWeek();
  });

  document.getElementById('meal-text-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('meal-text-input');
    const text = input.value.trim();
    if (!text) return;
    if (state.editingMealId) {
      const meal = state.data.mealLogs.find(m => m.id === state.editingMealId);
      if (meal) meal.text = text;
    } else {
      addMealEntry({ date: state.mealDiaryDate, type: 'text', text });
    }
    saveData();
    renderMealDiary();
  });

  document.getElementById('btn-cancel-edit-meal').addEventListener('click', () => {
    resetMealForm();
  });

  document.getElementById('btn-delete-edit-meal').addEventListener('click', () => {
    if (!state.editingMealId) return;
    state.data.mealLogs = state.data.mealLogs.filter(m => m.id !== state.editingMealId);
    saveData();
    renderMealDiary();
  });

  document.getElementById('meals-list').addEventListener('click', (e) => {
    const editId = e.target.closest('[data-edit-meal]')?.dataset.editMeal;
    if (editId) { startEditingMeal(editId); return; }
    const removeId = e.target.closest('[data-remove-meal]')?.dataset.removeMeal;
    if (removeId) {
      state.data.mealLogs = state.data.mealLogs.filter(m => m.id !== removeId);
      saveData();
      renderMealDiary();
    }
  });

  document.getElementById('btn-meal-add-photo').addEventListener('click', () => {
    document.getElementById('meal-photo-input').click();
  });
  document.getElementById('meal-photo-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      const dataUrl = await compressImageFile(file, 900, 0.7);
      addMealEntry({ date: state.mealDiaryDate, type: 'photo', photo: dataUrl });
      saveData();
      renderMealDiary();
    } catch (err) {
      console.error('Failed to process meal photo', err);
    }
  });

  // Settings modal
  document.getElementById('menu-item-settings').addEventListener('click', () => {
    document.getElementById('topbar-menu').classList.add('hidden');
    renderSettings();
    showModal('modal-settings');
  });
  document.getElementById('btn-home-settings').addEventListener('click', () => {
    renderSettings();
    showModal('modal-settings');
  });

  // Today <-> Month pager
  document.getElementById('btn-go-month').addEventListener('click', () => goToPage('month'));
  document.getElementById('btn-back-today').addEventListener('click', () => goToPage('today'));

  document.getElementById('home-agenda-list').addEventListener('click', (e) => {
    if (e.target.closest('[data-open-today]')) openDayModal(toISO(new Date()));
  });

  (function setupPagerSwipe() {
    const viewport = document.getElementById('pager-viewport');
    let startX = null, startY = null, dragging = false;
    viewport.addEventListener('pointerdown', (e) => {
      startX = e.clientX; startY = e.clientY; dragging = true;
    });
    viewport.addEventListener('pointerup', (e) => {
      if (!dragging || startX === null) return;
      dragging = false;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) goToPage('month');
        else goToPage('today');
      }
      startX = null;
    });
  })();

  window.addEventListener('resize', syncPagerHeight);

  // Brain drawer: tap the type bar/grip to expand, scroll past the fold to
  // grow further, drag the grip, or tap the scrim/collapse to dismiss.
  const BRAIN_DRAWER_ORDER = ['collapsed', 'medium', 'large'];

  function setBrainDrawerState(newState) {
    const drawer = document.getElementById('brain-drawer');
    BRAIN_DRAWER_ORDER.forEach(s => drawer.classList.remove('state-' + s));
    drawer.classList.add('state-' + newState);
    document.getElementById('brain-drawer-scrim').classList.toggle('visible', newState !== 'collapsed');
    state.brainDrawerState = newState;
    if (newState === 'collapsed') document.getElementById('inbox-input').blur();
  }

  document.querySelector('.inbox-bar').addEventListener('click', (e) => {
    if (state.brainDrawerState === 'collapsed' && !e.target.closest('button')) {
      setBrainDrawerState('medium');
    }
  });
  document.getElementById('inbox-input').addEventListener('focus', () => {
    if (state.brainDrawerState === 'collapsed') setBrainDrawerState('medium');
  });
  document.getElementById('brain-drawer-scrim').addEventListener('click', () => setBrainDrawerState('collapsed'));

  document.getElementById('brain-drawer-body').addEventListener('scroll', (e) => {
    if (state.brainDrawerState === 'medium' && e.target.scrollTop > 12) {
      setBrainDrawerState('large');
    }
  });

  // Grip: a single pointerdown/up pair decides tap vs. swipe, so a real drag
  // never also fires a trailing click that would instantly undo it.
  (function setupBrainDrawerGrip() {
    const grip = document.getElementById('brain-drawer-grip');
    let startY = null;
    grip.addEventListener('pointerdown', (e) => { startY = e.clientY; });
    grip.addEventListener('pointerup', (e) => {
      if (startY === null) return;
      const dy = e.clientY - startY;
      startY = null;
      const idx = BRAIN_DRAWER_ORDER.indexOf(state.brainDrawerState);
      if (dy < -30) {
        setBrainDrawerState(BRAIN_DRAWER_ORDER[Math.min(BRAIN_DRAWER_ORDER.length - 1, idx + 1)]);
      } else if (dy > 30) {
        setBrainDrawerState(BRAIN_DRAWER_ORDER[Math.max(0, idx - 1)]);
      } else {
        setBrainDrawerState(state.brainDrawerState === 'collapsed' ? 'medium' : 'collapsed');
      }
    });
  })();

  // Today screen: tap any blank area (outside the agenda card and buttons) to go to the calendar
  document.getElementById('page-today').addEventListener('click', (e) => {
    if (e.target.closest('button, .agenda-card')) return;
    goToPage('month');
  });

  document.getElementById('btn-save-settings').addEventListener('click', () => {
    const cycleLen = parseInt(document.getElementById('setting-cycle-length').value, 10);
    applySettingsValues(cycleLen || null, null);
    saveData();
    renderMonth();
    hideModal('modal-settings');
  });
  document.getElementById('period-history-list').addEventListener('click', (e) => {
    const removeId = e.target.dataset.removePeriod;
    const editId = e.target.dataset.editPeriod;
    const addNew = e.target.dataset.addPeriod;
    if (removeId) {
      removePeriod(removeId);
    } else if (editId) {
      const p = state.data.periods.find(p2 => p2.id === editId);
      if (p) {
        hideModal('modal-settings');
        state.logPeriodReturnToSettings = true;
        openLogPeriodModal(p);
      }
    } else if (addNew) {
      hideModal('modal-settings');
      state.logPeriodReturnToSettings = true;
      openLogPeriodModal(null);
    }
  });

  document.getElementById('color-swatches').addEventListener('click', (e) => {
    const hex = e.target.dataset.color;
    if (!hex) return;
    state.data.settings.accentColor = hex;
    saveData();
    applyAccentColor();
    renderAllColorSwatches();
    renderMonth();
  });

  document.getElementById('welcome-color-swatches').addEventListener('click', (e) => {
    const hex = e.target.dataset.color;
    if (!hex) return;
    state.data.settings.accentColor = hex;
    applyAccentColor();
    renderAllColorSwatches();
  });

  document.getElementById('btn-export-data').addEventListener('click', exportData);
  document.getElementById('btn-import-data').addEventListener('click', () => {
    document.getElementById('import-file-input').click();
  });
  document.getElementById('import-file-input').addEventListener('change', (e) => {
    if (e.target.files[0]) importData(e.target.files[0]);
  });
  document.getElementById('btn-clear-data').addEventListener('click', async () => {
    const message = state.user
      ? 'This will permanently delete your account\'s data from the cloud and log you out. Continue?'
      : 'This will permanently delete all logged periods, plans, and settings on this device. Continue?';
    if (!confirm(message)) return;
    localStorage.removeItem(STORAGE_KEY);
    if (state.user) {
      try {
        await window.CycleAuth.deleteUserDoc(state.user.uid);
        await window.CycleAuth.logOut();
      } catch (err) {
        console.error('Failed to delete cloud data', err);
      }
      state.user = null;
    }
    state.data = defaultData();
    applyAccentColor();
    hideModal('modal-settings');
    showModal('modal-onboarding');
    showWelcomeStep('welcome-step-landing');
    renderAll();
  });

  document.getElementById('btn-logout').addEventListener('click', async () => {
    if (!confirm('Log out of this account on this device?')) return;
    try {
      await window.CycleAuth.logOut();
    } catch (err) {
      console.error('Logout failed', err);
    }
    localStorage.removeItem(STORAGE_KEY);
    state.user = null;
    state.data = defaultData();
    applyAccentColor();
    hideModal('modal-settings');
    showModal('modal-onboarding');
    showWelcomeStep('welcome-step-landing');
    renderAll();
  });

  // Welcome wizard: landing choice
  document.getElementById('btn-welcome-start-signup').addEventListener('click', () => {
    state.welcomeName = '';
    state.welcomePeriodDates = new Set();
    state.welcomeCycleLength = 28;
    document.getElementById('welcome-name-input').value = '';
    document.getElementById('cyclelen-custom').classList.add('hidden');
    document.getElementById('signup-error').textContent = '';
    document.getElementById('signup-form').reset();
    renderWelcomePicker();
    renderWelcomeSelectionSummary();
    showWelcomeStep('welcome-step-name');
  });
  document.getElementById('btn-welcome-start-login').addEventListener('click', () => {
    document.getElementById('login-error').textContent = '';
    document.getElementById('login-form').reset();
    showWelcomeStep('welcome-step-login');
  });
  document.querySelectorAll('[data-back-to]').forEach(btn => {
    btn.addEventListener('click', () => showWelcomeStep(btn.dataset.backTo));
  });

  // Welcome wizard: login
  document.getElementById('login-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('login-email').value.trim();
    const password = document.getElementById('login-password').value;
    finishLogin(() => window.CycleAuth.logIn(email, password));
  });
  document.getElementById('btn-login-google').addEventListener('click', () => {
    finishLogin(() => window.CycleAuth.signInWithGoogle());
  });

  // Welcome wizard: name
  document.getElementById('welcome-name-form').addEventListener('submit', (e) => {
    e.preventDefault();
    state.welcomeName = document.getElementById('welcome-name-input').value.trim();
    showWelcomeStep('welcome-step-dashboard-choice');
  });

  // Welcome wizard: Personal Dashboard vs Shared Calendar Home
  document.getElementById('btn-choice-personal').addEventListener('click', () => {
    state.welcomeAccountType = 'personal';
    showWelcomeStep('welcome-step-period');
  });
  document.getElementById('btn-choice-shared').addEventListener('click', () => {
    state.welcomeAccountType = 'shared';
    showWelcomeStep('welcome-step-account');
  });
  document.getElementById('btn-pending-logout').addEventListener('click', () => {
    window.CycleAuth.logOut();
  });
  document.getElementById('btn-shared-logout').addEventListener('click', () => {
    if (state.previewingSharedHome) {
      showPersonalApp();
    } else {
      window.CycleAuth.logOut();
    }
  });

  // Welcome wizard: period days
  document.getElementById('btn-welcome-prev-month').addEventListener('click', () => {
    state.welcomePickerMonth--;
    if (state.welcomePickerMonth < 0) { state.welcomePickerMonth = 11; state.welcomePickerYear--; }
    renderWelcomePicker();
  });
  document.getElementById('btn-welcome-next-month').addEventListener('click', () => {
    state.welcomePickerMonth++;
    if (state.welcomePickerMonth > 11) { state.welcomePickerMonth = 0; state.welcomePickerYear++; }
    renderWelcomePicker();
  });
  document.getElementById('btn-welcome-period-continue').addEventListener('click', () => {
    showWelcomeStep('welcome-step-cyclelen');
  });

  // Welcome wizard: cycle length
  document.getElementById('btn-cyclelen-yes').addEventListener('click', () => {
    state.welcomeCycleLength = 28;
    showWelcomeStep('welcome-step-colour');
  });
  document.getElementById('btn-cyclelen-no').addEventListener('click', () => {
    document.getElementById('cyclelen-custom').classList.remove('hidden');
  });
  document.getElementById('btn-cyclelen-custom-continue').addEventListener('click', () => {
    state.welcomeCycleLength = parseInt(document.getElementById('welcome-cycle-length').value, 10) || 28;
    showWelcomeStep('welcome-step-colour');
  });

  // Welcome wizard: colour
  document.getElementById('btn-colour-continue').addEventListener('click', () => {
    showWelcomeStep('welcome-step-account');
  });

  // Welcome wizard: create account
  document.getElementById('signup-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const email = document.getElementById('signup-email').value.trim();
    const password = document.getElementById('signup-password').value;
    finishAccountCreation(() => window.CycleAuth.signUp(email, password), 'signup-error');
  });
  document.getElementById('btn-signup-google').addEventListener('click', () => {
    if (!document.getElementById('onboard-consent').checked) {
      document.getElementById('signup-error').textContent = 'Please check the box above first.';
      return;
    }
    finishAccountCreation(() => window.CycleAuth.signInWithGoogle(), 'signup-error');
  });

  // ---------- Shared calendar: groups dashboard ----------

  document.getElementById('btn-create-group').addEventListener('click', () => {
    document.getElementById('create-group-name').value = '';
    document.getElementById('create-group-error').textContent = '';
    state.pendingCreateGroupColor = COLOR_PRESETS[0];
    renderGenericColorSwatches('create-group-color-swatches', state.pendingCreateGroupColor);
    showModal('modal-create-group');
  });

  document.getElementById('create-group-color-swatches').addEventListener('click', (e) => {
    const btn = e.target.closest('.color-swatch');
    if (!btn) return;
    state.pendingCreateGroupColor = btn.dataset.color;
    renderGenericColorSwatches('create-group-color-swatches', state.pendingCreateGroupColor);
  });

  document.getElementById('create-group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('create-group-name').value.trim();
    if (!name) return;
    const errorEl = document.getElementById('create-group-error');
    errorEl.textContent = '';
    try {
      const myName = state.data.profile.name || state.user.email || 'Me';
      const groupId = await window.CycleAuth.createGroup({
        name,
        ownerUid: state.user.uid,
        memberUids: [state.user.uid],
        memberInfo: { [state.user.uid]: { name: myName, color: state.pendingCreateGroupColor } },
        background: { type: 'gradient', value: GRADIENT_PRESETS[0] },
        createdAt: new Date().toISOString()
      });
      hideModal('modal-create-group');
      await enterGroup(groupId);
    } catch (err) {
      console.error('Failed to create group', err);
      errorEl.textContent = 'Something went wrong — try again.';
    }
  });

  document.getElementById('btn-join-group').addEventListener('click', () => {
    document.getElementById('join-group-code').value = '';
    document.getElementById('join-group-error').textContent = '';
    state.pendingJoinGroupColor = COLOR_PRESETS[0];
    renderGenericColorSwatches('join-group-color-swatches', state.pendingJoinGroupColor);
    showModal('modal-join-group');
  });

  document.getElementById('join-group-color-swatches').addEventListener('click', (e) => {
    const btn = e.target.closest('.color-swatch');
    if (!btn) return;
    state.pendingJoinGroupColor = btn.dataset.color;
    renderGenericColorSwatches('join-group-color-swatches', state.pendingJoinGroupColor);
  });

  document.getElementById('join-group-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errorEl = document.getElementById('join-group-error');
    errorEl.textContent = '';
    const groupId = extractGroupId(document.getElementById('join-group-code').value);
    if (!groupId) { errorEl.textContent = "That link or code doesn't look right."; return; }
    try {
      const myName = state.data.profile.name || state.user.email || 'Me';
      await window.CycleAuth.joinGroup(groupId, state.user.uid, { name: myName, color: state.pendingJoinGroupColor });
      hideModal('modal-join-group');
      await enterGroup(groupId);
    } catch (err) {
      console.error('Failed to join group', err);
      errorEl.textContent = "Couldn't find that group — check the link and try again.";
    }
  });

  // ---------- Shared calendar: inside a group ----------

  document.getElementById('btn-group-back').addEventListener('click', () => {
    exitGroup();
  });

  document.getElementById('btn-group-prev-month').addEventListener('click', () => {
    state.groupViewMonth--;
    if (state.groupViewMonth < 0) { state.groupViewMonth = 11; state.groupViewYear--; }
    renderGroupCalendar();
  });
  document.getElementById('btn-group-next-month').addEventListener('click', () => {
    state.groupViewMonth++;
    if (state.groupViewMonth > 11) { state.groupViewMonth = 0; state.groupViewYear++; }
    renderGroupCalendar();
  });

  document.getElementById('btn-group-add-event').addEventListener('click', () => {
    openGroupDayModal(toISO(new Date()));
  });

  document.getElementById('group-event-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('group-event-title').value.trim();
    if (!title) return;
    const time = document.getElementById('group-event-time').value || null;
    const group = state.groups.find(g => g.id === state.activeGroupId);
    const myInfo = group && group.memberInfo && group.memberInfo[state.user.uid];
    const myColor = (myInfo && myInfo.color) || COLOR_PRESETS[0];

    try {
      if (state.editingGroupEventId) {
        await window.CycleAuth.updateGroupEvent(state.activeGroupId, state.editingGroupEventId, { title, time });
      } else {
        await window.CycleAuth.addGroupEvent(state.activeGroupId, {
          title,
          time,
          date: state.groupActiveDayISO,
          authorUid: state.user.uid,
          color: myColor,
          createdAt: new Date().toISOString()
        });
      }
      resetGroupEventForm();
      renderGroupDayEventsList(state.groupActiveDayISO);
    } catch (err) {
      console.error('Failed to save group event', err);
    }
  });

  document.getElementById('btn-delete-group-event').addEventListener('click', async () => {
    if (!state.editingGroupEventId) return;
    try {
      await window.CycleAuth.deleteGroupEvent(state.activeGroupId, state.editingGroupEventId);
    } catch (err) {
      console.error('Failed to delete group event', err);
    }
    resetGroupEventForm();
    renderGroupDayEventsList(state.groupActiveDayISO);
  });

  document.getElementById('btn-cancel-group-event-edit').addEventListener('click', () => {
    resetGroupEventForm();
  });

  // ---------- Shared calendar: group settings (invite, members, colour, background) ----------

  document.getElementById('btn-group-settings').addEventListener('click', () => {
    openGroupSettingsModal();
  });

  document.getElementById('group-settings-color-swatches').addEventListener('click', async (e) => {
    const btn = e.target.closest('.color-swatch');
    if (!btn || !state.activeGroupId) return;
    try {
      await window.CycleAuth.updateGroup(state.activeGroupId, { [`memberInfo.${state.user.uid}.color`]: btn.dataset.color });
    } catch (err) {
      console.error('Failed to update your colour', err);
    }
  });

  document.getElementById('group-gradient-swatches').addEventListener('click', async (e) => {
    const btn = e.target.closest('.gradient-swatch');
    if (!btn || !state.activeGroupId) return;
    const value = GRADIENT_PRESETS[Number(btn.dataset.gradientIndex)];
    try {
      await window.CycleAuth.updateGroup(state.activeGroupId, { background: { type: 'gradient', value } });
    } catch (err) {
      console.error('Failed to update background', err);
    }
  });

  document.getElementById('group-bg-photo-input').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file || !state.activeGroupId) return;
    try {
      const dataUrl = await compressImageFile(file, 900, 0.7);
      await window.CycleAuth.updateGroup(state.activeGroupId, { background: { type: 'photo', value: dataUrl } });
    } catch (err) {
      console.error('Failed to update background photo', err);
    }
  });

  document.getElementById('btn-copy-invite-link').addEventListener('click', async () => {
    const input = document.getElementById('group-invite-link');
    try {
      await navigator.clipboard.writeText(input.value);
    } catch (err) {
      input.select();
      document.execCommand('copy');
    }
    const copied = document.getElementById('invite-link-copied');
    copied.classList.remove('hidden');
    setTimeout(() => copied.classList.add('hidden'), 1800);
  });

  // ---------- Shared calendar: recurring-event shortcut ----------

  document.getElementById('btn-group-add-recurring').addEventListener('click', () => {
    openGroupRecurringModal();
  });

  document.getElementById('btn-group-recurring-prev-month').addEventListener('click', () => {
    state.groupRecurringPickerMonth--;
    if (state.groupRecurringPickerMonth < 0) { state.groupRecurringPickerMonth = 11; state.groupRecurringPickerYear--; }
    renderGroupRecurringPicker();
  });
  document.getElementById('btn-group-recurring-next-month').addEventListener('click', () => {
    state.groupRecurringPickerMonth++;
    if (state.groupRecurringPickerMonth > 11) { state.groupRecurringPickerMonth = 0; state.groupRecurringPickerYear++; }
    renderGroupRecurringPicker();
  });

  document.getElementById('group-recurring-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const title = document.getElementById('group-recurring-title').value.trim();
    if (!title || !state.groupRecurringDates.size) return;
    const group = state.groups.find(g => g.id === state.activeGroupId);
    const myInfo = group && group.memberInfo && group.memberInfo[state.user.uid];
    const myColor = (myInfo && myInfo.color) || COLOR_PRESETS[0];
    try {
      await Promise.all([...state.groupRecurringDates].map(iso => window.CycleAuth.addGroupEvent(state.activeGroupId, {
        title,
        time: null,
        date: iso,
        authorUid: state.user.uid,
        color: myColor,
        createdAt: new Date().toISOString()
      })));
      hideModal('modal-group-recurring');
    } catch (err) {
      console.error('Failed to create recurring event', err);
    }
  });

  // ---------- Shared calendar: notes board ----------

  document.getElementById('group-notes-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const input = document.getElementById('group-notes-input');
    const text = input.value.trim();
    if (!text || !state.activeGroupId) return;
    const group = state.groups.find(g => g.id === state.activeGroupId);
    const myInfo = group && group.memberInfo && group.memberInfo[state.user.uid];
    const myColor = (myInfo && myInfo.color) || COLOR_PRESETS[0];
    try {
      await window.CycleAuth.addGroupNote(state.activeGroupId, {
        text,
        authorUid: state.user.uid,
        color: myColor,
        createdAt: new Date().toISOString()
      });
      input.value = '';
    } catch (err) {
      console.error('Failed to add note', err);
    }
  });
}

document.addEventListener('DOMContentLoaded', init);

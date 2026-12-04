export const storageKey = 'sangon-study-v1';
export const examDate = '2027-10-30';

export function emptyState() {
  return {
    theme: '', completed: {}, favorites: {}, underlines: {}, attempts: [], reviews: {},
    minutes: {}, sessions: [], examDrafts: {}, examPractice: {}, summaryCompleted: {}, summaryUnderlines: {}
  };
}

export function loadState(storage) {
  const saved = JSON.parse(storage.getItem(storageKey) ?? 'null');
  return { ...emptyState(), ...saved };
}

export function koreaDay(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function daysUntil(date) {
  return (Date.parse(examDate) - Date.parse(koreaDay(date))) / 86_400_000;
}

export function recordAnswer(state, question, selected, date = new Date()) {
  const correct = (question.answers ?? [question.answer]).includes(selected);
  state.attempts.push({ id: question.id, subject: question.subject, selected, correct, at: date.toISOString() });
  if (!correct) {
    const previous = state.reviews[question.id];
    state.reviews[question.id] = { count: (previous?.count ?? 0) + 1, selected, done: false, at: date.toISOString(), reason: previous?.reason ?? '' };
  }
  return correct;
}

export function shuffle(items, random = Math.random) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index--) {
    const other = Math.floor(random() * (index + 1));
    [result[index], result[other]] = [result[other], result[index]];
  }
  return result;
}

export function accuracy(attempts) {
  return attempts.length ? Math.round(attempts.filter(attempt => attempt.correct).length * 100 / attempts.length) : null;
}

export function studyWeek(day) {
  const monday = new Date(day);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7));
  return Array.from({ length: 7 }, (_, index) =>
    new Date(monday.getTime() + index * 86_400_000).toISOString().slice(0, 10));
}

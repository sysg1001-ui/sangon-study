import { subjects, questions, scheduleSource } from './catalog.mjs';
import { answerLabel, officialQuestions, pastControls, pastPage } from './past-exams.mjs';
import { digestSource, referenceBooks, summaries, summaryDigest } from './summaries.mjs';
import { startAppUpdates } from './app-updates.mjs';
import { readingBooks } from './reading-books.mjs';
import { summaryGuides, summaryQuestions, summaryTerms } from './summary-practice.mjs';
import { summaryOx } from './summary-ox.mjs';
import { accuracy, daysUntil, emptyState, koreaDay, loadState, recordAnswer, shuffle, storageKey, studyWeek } from './study-state.mjs';

const main = document.querySelector('#main');
const theme = document.querySelector('#theme');
const subjectMap = new Map(subjects.map(subject => [subject.id, subject]));
const questionMap = new Map(questions.map(question => [question.id, question]));
const pages = { home: '대시보드', summary: '요약정리', study: '과목별 학습', past: '기출문제', ox: 'OX문제', quiz: '문제은행', review: '오답노트' };
const practiceQuestions = [...questions, ...summaryQuestions, ...summaryOx];
const reviewQuestions = [...practiceQuestions, ...officialQuestions];
const summaryQuestionMap = new Map(summaryQuestions.map(question => [question.id, question]));
const summaryRetries = new Set();
const reasons = ['개념 혼동', '조문·용어 암기 부족', '지문을 잘못 읽음', '계산·풀이 실수', '기타'];
let state;
let filter = { subject: 'all', format: 'all', type: 'all' };
const quizSessions = new Map();
let saveFailed = false;

function storageAlert() {
  const alert = document.querySelector('#storage-alert');
  alert.hidden = false;
  alert.textContent = '브라우저에 학습 기록을 저장할 수 없습니다. 현재 기록은 이 화면을 닫으면 사라질 수 있습니다.';
}

try {
  state = loadState(localStorage);
} catch {
  state = emptyState();
  storageAlert();
}

function save() {
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    saveFailed = false;
  } catch {
    saveFailed = true;
    storageAlert();
  }
}

function updateBusyReason() {
  if (saveFailed) return '학습 기록이 아직 저장되지 않았어요. 기록을 저장한 뒤 다시 시도해 주세요.';
  if ([...quizSessions.values()].some(session => !session.finished)) return '문제를 풀고 있어요. 풀이를 마친 뒤 다시 눌러 주세요.';
  const minutes = main.querySelector('#minutes');
  if (minutes && (minutes.value || minutes.validity.badInput)) {
    return '입력한 학습 시간을 저장하거나 지운 뒤 다시 눌러 주세요.';
  }
  const answers = main.querySelectorAll('#summary-answer-form input[type="radio"]:enabled, .past-practice-form input[type="radio"]:enabled');
  if ([...answers].some(answer => answer.checked !== answer.defaultChecked)) {
    return '선택한 답을 채점한 뒤 다시 눌러 주세요.';
  }
  return '';
}

const escape = value => String(value).replace(/[&<>"']/g, character => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[character]);
const completion = item => state.completed[item.id] ? '완료' : '학습 가능';
const stamp = () => new Date().toISOString();
const displayMinutes = value => value >= 60 ? `${Math.floor(value / 60)}시간 ${value % 60}분` : `${value}분`;
const shortDate = value => value.slice(5).replace('-', '.');
const renderSources = subject => (subject.sources ?? []).map(([label, href]) =>
  `<a href="${href}" target="_blank" rel="noopener noreferrer">${label} ↗</a>`).join('');
const summaryKey = (subjectId, index) => `${subjectId}-${index + 1}`;
const summaryRoute = (subjectId, index = 0) => `#summary/${subjectId}/${index + 1}`;
const formatName = question => question.options.length === 2 ? 'OX' : '5지선다';
const typeName = question => ({
  official: '공식 기출',
  'summary-practice': '요약 확인문제',
  'summary-ox': '요약 OX'
})[question.type] ?? 'AI 생성 연습';
const route = () => {
  const [page, unit, number, topic] = location.hash.slice(1).split('/');
  return [Object.hasOwn(pages, page) ? page : 'home', unit, number, topic];
};

function themeUpdate() {
  const dark = state.theme ? state.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  theme.textContent = dark ? '☀' : '☾';
  theme.setAttribute('aria-label', dark ? '라이트 모드 켜기' : '다크 모드 켜기');
}

function heading(title, note, action = '') {
  return `<div class="page-heading"><div><h1>${title}</h1><p>${note}</p></div>${action}</div>`;
}

function subjectRow(subject) {
  const done = !!state.completed[subject.id];
  const score = accuracy(state.attempts.filter(attempt => attempt.subject === subject.id));
  return `<a class="subject-row" href="#study/${subject.id}">
    <span class="subject-icon ${subject.color}" aria-hidden="true">${['◇','§','⌂','▦','▤','%'][subjects.indexOf(subject)]}</span>
    <span class="subject-name"><strong>${subject.name}</strong><small>${subject.unit}</small></span>
    <span class="subject-progress"><progress value="${Number(done)}" max="1" aria-label="${subject.name} 진도"></progress><small>${score === null ? completion(subject) : `정답률 ${score}%`}</small></span>
  </a>`;
}

function dashboard() {
  const today = koreaDay();
  const days = daysUntil();
  const target = [0, 6].includes(new Date(today).getUTCDay()) ? '180–240' : '120';
  const week = studyWeek(today);
  const weekMinutes = week.reduce((total, date) => total + (state.minutes[date] ?? 0), 0);
  const total = Object.values(state.minutes).reduce((sum, value) => sum + value, 0);
  const done = subjects.filter(subject => state.completed[subject.id]).length;
  const pending = Object.values(state.reviews).filter(entry => !entry.done).length;
  const recent = state.sessions.at(-1);
  const next = subjects.find(subject => !state.completed[subject.id]);
  const overall = accuracy(state.attempts);
  const weakest = subjects.map(subject => ({
    subject, score: accuracy(state.attempts.filter(attempt => attempt.subject === subject.id))
  })).filter(item => item.score !== null && item.score < 100).sort((a, b) => a.score - b.score)[0];
  return `${heading('대시보드', `${today.replaceAll('-', '.')} · 제38회 공인중개사 1·2차 대비`)}
  <section class="hero">
    <div class="hero-main"><span class="eyebrow"><i></i> 2027년 제38회 공인중개사</span>
      <h2>오늘 공부할 단원</h2><p>${next ? next.unit + ' · ' + next.name : '입문 단원을 모두 마쳤습니다. 오답을 복습해 보세요.'}</p>
      <div class="actions"><a class="button hero-button" href="${next ? '#study/' + next.id : '#review'}">${next ? '오늘 학습 시작' : '오답 복습'}</a>
      <a class="button hero-button" href="#summary">요약정리 읽기</a></div>
    </div>
    <div class="exam"><span>1·2차 시험까지</span><strong>${days === 0 ? 'D-Day' : days > 0 ? 'D−' + days : 'D+' + Math.abs(days)}</strong><a href="${scheduleSource}" target="_blank" rel="noopener noreferrer">2027.10.30 (토) · 사전공고 ↗</a></div>
  </section>
  <section class="stats" aria-label="학습 현황">
    <article class="tile"><span>입문 단원 진도</span><strong>${Math.round(done / subjects.length * 100)}<small>%</small></strong><p>${done} / ${subjects.length}개 단원 완료</p></article>
    <article class="tile"><span>누적 학습시간</span><strong>${displayMinutes(total)}</strong><p>오늘 ${displayMinutes(state.minutes[today] ?? 0)} / ${target}분</p></article>
    <article class="tile"><span>전체 정답률</span><strong>${overall === null ? '—' : overall + '<small>%</small>'}</strong><p>${state.attempts.length}회 응답 기준</p></article>
    <article class="tile"><span>최근 연습 점수</span><strong>${recent ? Math.round(recent.correct / recent.total * 100) + '<small>점</small>' : '—'}</strong><p>${recent ? `${recent.total}문항 중 ${recent.correct}문항 정답` : '완료한 문제 세트 없음'}</p></article>
  </section>
  <div class="dashboard-grid">
    <section class="panel"><div class="section-heading"><h2>과목별 학습</h2><a href="#study">전체 과목</a></div>
      ${[1,2].map(phase => `<div class="subject-group"><h3>${phase}차 시험</h3>${subjects.filter(item => item.phase === phase).map(subjectRow).join('')}</div>`).join('')}
    </section>
    <div class="dashboard-side">
      <section class="panel"><div class="section-heading"><h2>이번 주 학습</h2><span>${shortDate(week[0])}–${shortDate(week[6])}</span></div>
        <p class="week-value"><strong>${displayMinutes(weekMinutes)}</strong> / 16–18시간</p>
        <progress value="${Math.min(weekMinutes, 960)}" max="960" aria-label="주간 최소 학습 목표 진행률"></progress>
        <form id="minutes-form" class="minutes"><label for="minutes">오늘 공부한 시간 추가</label><div><input id="minutes" name="minutes" type="number" min="1" max="1440" required placeholder="분"><button class="button" type="submit">기록</button></div></form>
        <p id="minutes-feedback" class="muted" role="status"></p>
      </section>
      <section class="panel"><div class="section-heading"><h2>복습할 오답</h2><a href="#review">오답노트</a></div>
        <p class="review-count"><strong>${pending}</strong>문제</p>
        <p class="muted">${weakest ? `취약 과목 · ${weakest.subject.short} 정답률 ${weakest.score}%` : '오답이 쌓이면 정답률이 낮은 과목을 표시합니다.'}</p>
      </section>
    </div>
  </div>`;
}

function study(id) {
  const item = subjectMap.get(id);
  if (!item) return `${heading('과목별 학습', '1·2차 과목의 입문 단원에서 기초 개념을 공부하세요.')}
    ${[1,2].map(phase => `<section class="panel study-group"><h2>${phase}차 시험</h2><div class="study-grid">${subjects.filter(subject => subject.phase === phase).map(subject => `<article class="course-card">
      <div class="tag ${subject.color}">${subject.short}</div><h3>${subject.name}</h3><p>${subject.unit}</p><div class="card-foot"><span>${completion(subject)}${state.favorites[subject.id] ? ' · 즐겨찾기' : ''}</span><a href="#study/${subject.id}">단원 열기</a></div>
    </article>`).join('')}</div></section>`).join('')}`;
  const fields = [['학습 목표', 'goal'], ['핵심 개념', 'concept'], ['쉬운 용어 풀이', 'term'], ['실생활 사례', 'example'], ['핵심 암기사항', 'memory'], ['연습할 유형', 'pattern'], ['틀리기 쉬운 함정', 'trap'], ['단원 요약', 'summary']];
  return `<p class="back"><a href="#study">‹ 전체 과목</a></p>
    ${heading(item.unit, `${item.phase}차 · ${item.name} · 난이도 ${item.level} · 중요도 ${item.weight}`, `<button class="button secondary" data-action="favorite" data-id="${id}" aria-pressed="${!!state.favorites[id]}">${state.favorites[id] ? '★' : '☆'} 즐겨찾기</button>`)}
    <article class="panel lesson">${fields.map(([title, key]) => `<section><h2>${title}</h2>
      <p>${key === 'summary' && state.underlines[id] ? `<mark>${item[key]}</mark>` : item[key]}</p>
      ${key === 'summary' ? `<button class="button secondary" data-action="underline" data-id="${id}" aria-pressed="${!!state.underlines[id]}">${state.underlines[id] ? '밑줄 해제' : '요약에 밑줄 표시'}</button>` : ''}
    </section>`).join('')}
    ${item.sources ? `<section><h2>법령 출처</h2><div class="sources">${renderSources(item)}</div></section>` : ''}
    <section><h2>기출과 복습 테스트</h2><p>이 단원은 아래 입문 문제로 복습할 수 있습니다. 공식 문제는 <a href="#past">기출문제 메뉴</a>에서 회차별로 풀 수 있습니다.</p>
    <div class="actions"><button class="button" data-action="unit-quiz" data-id="${id}">단원 복습 테스트</button><button class="button secondary" data-action="complete" data-id="${id}" aria-pressed="${!!state.completed[id]}">${state.completed[id] ? '학습 완료 취소' : '학습 완료'}</button></div></section></article>`;
}

function answerChoices(question, response) {
  return question.options.map((option, index) => `<label class="option ${response && index === question.answer ? 'correct' : ''} ${response && index === response.selected && !response.correct ? 'incorrect' : ''}">
    <input type="radio" name="answer" value="${index}" ${response?.selected === index ? 'checked' : ''} required><span>${option}</span></label>`).join('');
}

function summaryResponse(question) {
  return summaryRetries.has(question.id) ? undefined : state.attempts.findLast(attempt => attempt.id === question.id);
}

function summaryExercise(question) {
  const response = summaryResponse(question);
  return `<p class="muted">요약 확인문제 · 5지선다</p>
  <form id="summary-answer-form" data-id="${question.id}">
    <fieldset ${response ? 'disabled' : ''}><legend>${question.prompt}</legend>${answerChoices(question, response)}</fieldset>
    ${response ? '' : '<button class="button" type="submit">정답 확인</button>'}
  </form>
  ${response ? `<div class="feedback summary-feedback" tabindex="-1">
    <strong>${response.correct ? '정답입니다' : '오답입니다'} · ${question.answer + 1}번</strong>
    ${response.correct ? '' : '<p>오답노트에 저장했습니다. 내가 고른 보기의 해설을 먼저 읽어 보세요.</p>'}
    <ol class="choice-explanations">${question.feedback.map((text, index) =>
      `<li><strong>${index === question.answer ? '정답' : '오답'}${index === response.selected ? ' · 내 답' : ''}</strong> ${text}</li>`).join('')}</ol>
    <button class="button secondary" type="button" data-action="summary-retry" data-id="${question.id}">이 문제 다시 풀기</button>
  </div>` : ''}`;
}

const bookRoute = (book, section = 'intro') => `#summary/read/${book}/${section}`;

function readingBookLinks(current) {
  return Object.entries(readingBooks).map(([id, book]) =>
    `<a class="button secondary" href="${bookRoute(id)}" ${id === current ? 'aria-current="page"' : ''}>${book.title}</a>`
  ).join('');
}

function readingBookPage(bookId, sectionId) {
  if (!Object.hasOwn(readingBooks, bookId)) return summaryPage();
  const book = readingBooks[bookId];
  const section = Object.hasOwn(book.sections, sectionId) ? sectionId : 'intro';
  const sectionNames = { guide: '읽기 안내', ...Object.fromEntries(subjects.map(item => [item.id, item.short])), appendix: '암기 부록' };
  const sections = Object.keys(book.sections);
  const position = sections.indexOf(section);
  const previous = sections[position - 1];
  const next = sections[position + 1];
  return `<p class="back"><a href="#summary">‹ 전체 요약정리</a></p>
    ${heading(book.title, book.note)}
    <nav class="digest-nav book-switch" aria-label="학습 교재 선택">${readingBookLinks(bookId)}</nav>
    <nav class="digest-nav book-subjects" aria-label="교재 과목과 부록">${sections.map(id =>
      `<a class="button secondary" href="${bookRoute(bookId, id)}" ${id === section ? 'aria-current="page"' : ''}>${sectionNames[id]}</a>`
    ).join('')}</nav>
    <p class="muted book-source">첨부 교재의 본문입니다. 법령의 시행일과 세율·기한은 시험에 적용되는 기준을 확인하세요.</p>
    <article class="panel book-content" aria-label="${sectionNames[section]} 본문">${book.sections[section]}</article>
    <nav class="actions book-pagination" aria-label="이전·다음 과목">
      ${previous ? `<a class="button secondary" href="${bookRoute(bookId, previous)}">이전 · ${sectionNames[previous]}</a>` : ''}
      ${next ? `<a class="button" href="${bookRoute(bookId, next)}">다음 · ${sectionNames[next]}</a>` : '<a class="button secondary" href="#summary">전체 요약정리</a>'}
    </nav>`;
}

function summaryDigestPage(id) {
  const subject = subjectMap.get(id) ?? subjects[0];
  return `<p class="back"><a href="#summary">‹ 전체 요약정리</a></p>
    ${heading(subject.name + ' 핵심요약', subject.phase + '차 시험 · 개념을 읽고 확인문제로 점검해 보세요.',
      `<a class="button secondary" href="${bookRoute('summary', subject.id)}">전 과목 요약집에서 읽기</a>`)}
    <nav class="digest-nav" aria-label="핵심요약 과목 선택">${subjects.map(item =>
      `<a class="button secondary" href="#summary/digest/${item.id}" ${item.id === subject.id ? 'aria-current="page"' : ''}>${item.short}</a>`
    ).join('')}</nav>
    <div class="digest-topics">${summaryDigest[subject.id].map(([title, points, question, answer, sources = []]) =>
      `<article class="panel lesson digest-topic">
        <h2>${title}</h2>
        <dl class="digest-points">${points.map(([term, text]) => `<div><dt>${term}</dt><dd>${text}</dd></div>`).join('')}</dl>
        <p class="digest-question"><strong>확인문제</strong> ${question}</p>
        <details class="summary-check digest-check"><summary>정답과 해설 보기</summary><p>${answer}</p></details>
        ${sources.length ? `<details class="summary-check digest-check"><summary>관련 법령</summary><div class="sources">${renderSources({sources})}</div></details>` : ''}
      </article>`
    ).join('')}</div>
    <section class="panel study-group digest-reference"><h2>참고 자료</h2>
      <p class="muted">공개 PDF의 주제를 바탕으로 설명과 연습문제를 새로 작성했습니다. 법령 문제는 시험에서 적용하는 시행일과 관련 조문을 함께 확인하세요.</p>
      <div class="sources">${renderSources({sources: [digestSource]})}</div>
      <div class="actions"><a class="button secondary" href="${summaryRoute(subject.id)}">단원별 학습과 5지선다 풀기</a>
      <a class="button secondary" href="#ox/${subject.id}">이 과목 OX 풀기</a></div>
    </section>`;
}

function summaryPage(id, chapter, topic) {
  if (id === 'digest') return summaryDigestPage(chapter);
  if (id === 'read') return readingBookPage(chapter, topic);
  const subject = subjectMap.get(id);
  const order = Number(chapter) - 1;
  if (!subject) {
    const resume = subjects.find(item => summaries[item.id].some((_, index) => !state.summaryCompleted[summaryKey(item.id, index)]));
    const nextIndex = resume && summaries[resume.id].findIndex((_, index) => !state.summaryCompleted[summaryKey(resume.id, index)]);
    return `${heading('요약정리', '개념을 읽고 예제의 판단 순서를 따라간 뒤, 비슷한 문제를 직접 풀어 보세요.',
      resume ? `<a class="button" href="${summaryRoute(resume.id, nextIndex)}">${resume.short}부터 공부하기</a>` : '')}
    <section class="panel study-group" aria-labelledby="book-menu-title"><h2 id="book-menu-title">학습 교재</h2>
      <div class="digest-nav book-switch">${readingBookLinks()}</div>
    </section>
    <section class="panel study-group" aria-labelledby="digest-title"><h2 id="digest-title">전 과목 핵심요약</h2>
      <div class="digest-nav">${subjects.map(item => `<a class="button secondary" href="#summary/digest/${item.id}">${item.name}</a>`).join('')}</div>
    </section>
    ${[1, 2].map(phase => `<section class="panel study-group"><h2>${phase}차 시험</h2><div class="study-grid">${subjects.filter(item => item.phase === phase).map(item => {
      const chapters = summaries[item.id];
      const done = chapters.filter((_, index) => state.summaryCompleted[summaryKey(item.id, index)]).length;
      return `<article class="course-card summary-card"><span class="tag ${item.color}">${item.short}</span><h3>${item.name}</h3>
       <ul>${chapters.map((entry, index) => `<li><a href="${summaryRoute(item.id, index)}">${entry.title}</a></li>`).join('')}</ul>
       <p class="muted">학습 완료 ${done} / ${chapters.length}단원</p></article>`;
    }).join('')}</div></section>`).join('')}
    <section class="panel study-group"><h2>참고한 교재 목차</h2><p class="muted">공개 목차에서 단원 구성을 참고했습니다. 요약 본문과 확인 문제는 새로 작성했습니다.</p>
    <div class="sources">${renderSources({sources: referenceBooks})}</div></section>`;
  }
  const entries = summaries[id];
  const index = Number.isInteger(order) && entries[order] ? order : 0;
  const item = entries[index];
  const key = summaryKey(id, index);
  const guide = summaryGuides[id][index];
  const question = summaryQuestionMap.get(`summary-${key}`);
  const marked = !!state.summaryUnderlines[key];
  const complete = !!state.summaryCompleted[key];
  return `<p class="back"><a href="#summary">‹ 전체 요약정리</a></p>
    ${heading(item.title, `${subject.phase}차 · ${subject.name} · ${index + 1} / ${entries.length}단원`)}
    <div class="summary-layout"><nav class="panel summary-chapters" aria-label="과목 요약 단원"><h2>${subject.short} 단원</h2>
    <a href="#summary/digest/${id}">과목 핵심요약 보기</a>
    ${entries.map((entry, position) => `<a href="${summaryRoute(id, position)}" ${position === index ? 'aria-current="page"' : ''}>${entry.title}${state.summaryCompleted[summaryKey(id, position)] ? '<small>완료</small>' : ''}</a>`).join('')}</nav>
    <article class="panel lesson summary-lesson">
      <section><h2>처음 보는 용어</h2><dl class="summary-terms">${summaryTerms[id][index].map(([term, meaning]) => `<div><dt>${term}</dt><dd>${meaning}</dd></div>`).join('')}</dl></section>
      <section><div class="section-heading"><h2>핵심 개념</h2><button class="button secondary" data-action="summary-underline" data-id="${key}" aria-pressed="${marked}">${marked ? '밑줄 해제' : '핵심에 밑줄 표시'}</button></div>
      <ul class="summary-points ${marked ? 'is-underlined' : ''}">${item.points.map(text => `<li>${text}</li>`).join('')}</ul></section>
      <section><h2>사례로 이해하기</h2><p>${item.example}</p></section>
      <section class="summary-worked"><h2>예제 따라 풀기</h2>
        <p class="summary-rule">${guide.rule}</p>
        <p>${guide.worked.scenario}</p>
        <ol>${guide.worked.steps.map(step => `<li>${step}</li>`).join('')}</ol>
        <p class="summary-trap"><strong>시험에서 주의할 점</strong> ${item.trap}</p>
      </section>
      <section><h2>개념 확인</h2><p>${item.check}</p><details class="summary-check"><summary>정답과 설명 보기</summary><p>${item.answer}</p></details></section>
      <section id="summary-exercise"><h2>혼자 풀기</h2><div class="summary-exercise-content">${summaryExercise(question)}</div></section>
      <section><h2>출처</h2><div class="sources">${renderSources(item)}</div></section>
      <section class="actions">
        <button class="button" data-action="summary-complete" data-id="${key}" aria-pressed="${complete}">${complete ? '학습 완료 취소' : '학습 완료'}</button>
        <a class="button secondary" href="#ox/${id}/${index + 1}">이 단원 OX 풀기</a>
        ${entries[index + 1] ? `<a class="button secondary" href="${summaryRoute(id, index + 1)}">다음 요약</a>` : '<a class="button secondary" href="#summary">다른 과목 요약</a>'}
        <a href="#past/2026-${{intro:'11',civil:'11',broker:'21',planning:'21',registry:'22',tax:'22'}[id]}">관련 교시 최신 기출</a>
      </section></article></div>`;
}

function filteredQuestions() {
  return questions.filter(question =>
    (filter.subject === 'all' || question.subject === filter.subject) &&
    (filter.type === 'all' || question.type === filter.type) &&
    (filter.format === 'all' || question.options.length === Number(filter.format)));
}

function select(name, label, options) {
  return `<label>${label}<select name="${name}">${options.map(([value, text]) => `<option value="${value}" ${filter[name] === value ? 'selected' : ''}>${text}</option>`).join('')}</select></label>`;
}

function quiz() {
  const session = quizSessions.get('quiz');
  if (session) return quizSession(session);
  const filtered = filteredQuestions();
  return `${heading('문제은행', '과목별 문제를 풀고, 정답과 해설을 바로 확인하세요.', '<a class="button secondary" href="#past">공식 기출문제</a>')}
    <section class="panel">
      <form id="filters" class="filters">${select('subject', '과목', [['all','전체 과목'], ...subjects.map(item => [item.id, item.name])])}
      ${select('type', '문제 출처', [['all','전체'],['practice','AI 생성 연습']])}
      ${select('format', '문항 형식', [['all','전체'],['5','5지선다'],['2','OX']])}</form>
      <div class="quiz-tools"><span>조건에 맞는 문제 <strong>${filtered.length}개</strong></span><div class="actions">
      <button class="button secondary" data-action="print" ${filtered.length ? '' : 'disabled'}>A4 시험지, 최대 16문항</button>
      <button class="button" data-action="start" ${filtered.length ? '' : 'disabled'}>무작위 ${Math.min(16, filtered.length)}문항 풀기</button>
      </div></div>
    </section>
    <section class="panel question-bank"><h2>문제 목록</h2>
      ${filtered.length ? filtered.map(question => `<div class="bank-row"><div><span class="muted">${subjectMap.get(question.subject).short} · ${typeName(question)} · ${formatName(question)} · ${question.difficulty}</span><p>${question.prompt}</p></div><button class="button secondary" data-action="single" data-id="${question.id}">풀기</button></div>`).join('') : '<p class="empty">이 조건에 등록된 문제가 없습니다.</p>'}
    </section>`;
}

function oxSelection() {
  const [, id, number] = route();
  const subject = subjectMap.get(id);
  const chapter = subject && summaries[id][Number(number) - 1];
  return {
    subject, chapter, number,
    items: summaryOx.filter(question => (!subject || question.subject === id) &&
      (!chapter || question.unit === Number(number)))
  };
}

function oxPage() {
  const session = quizSessions.get('ox');
  if (session) return quizSession(session, 'OX문제 목록으로');
  const { subject, chapter, number, items } = oxSelection();
  const marked = items.filter(question => state.reviews[question.id] && !state.reviews[question.id].done);
  const active = selected => selected ? 'aria-current="page"' : '';
  return `${heading('OX문제', '요약정리에서 배운 내용을 한 문장씩 확인해 보세요.', '<a class="button secondary" href="#summary">요약정리 읽기</a>')}
    <section class="panel">
      <h2>과목 선택</h2>
      <nav class="digest-nav" aria-label="OX 과목 선택"><a class="button secondary" href="#ox" ${active(!subject)}>전체 과목</a>
      ${subjects.map(item => `<a class="button secondary" href="#ox/${item.id}" ${active(item === subject)}>${item.name}</a>`).join('')}</nav>
      ${subject ? `<nav class="digest-nav" aria-label="OX 단원 선택">
        <a class="button secondary" href="#ox/${subject.id}" ${active(!chapter)}>전체 단원</a>
        ${summaries[subject.id].map((item, index) => `<a class="button secondary" href="#ox/${subject.id}/${index + 1}" ${active(Number(number) === index + 1)}>${item.title}</a>`).join('')}
      </nav>` : ''}
      <div class="quiz-tools"><span>${chapter?.title ?? subject?.name ?? '전체 과목'} · <strong>${items.length}문항</strong></span>
        <div class="actions"><button class="button" data-action="start-ox">${Math.min(16, items.length)}문항 풀기</button>
        ${marked.length ? `<button class="button secondary" data-action="repeat-ox">OX 오답 다시 풀기 (${marked.length})</button>` : ''}</div>
      </div>
    </section>`;
}

function start(items, title, page = 'quiz') {
  if (!items.length) return;
  quizSessions.set(page, { items, title, index: 0, responses: [], finished: false });
  if (route()[0] === page) render(true);
  else location.hash = page;
}

function quizSession(session, exitLabel = '문제은행으로') {
  if (session.finished) {
    const count = session.responses.filter(response => response.correct).length;
    return `${heading('연습 결과', session.title)}<section class="panel result">
      <h2>${count} / ${session.items.length}문항 정답</h2><p>${Math.round(count / session.items.length * 100)}점 · 오답은 자동으로 오답노트에 저장했습니다.</p>
      <div class="actions"><button class="button" data-action="exit-quiz">${exitLabel}</button><a class="button secondary" href="#review">오답노트 열기</a></div></section>`;
  }
  const question = session.items[session.index];
  const item = subjectMap.get(question.subject);
  const response = session.responses[session.index];
  const isOx = question.type === 'summary-ox';
  const choices = isOx
    ? question.options.map((option, index) => `<button class="button secondary ox-choice" type="submit" name="answer" value="${index}" aria-pressed="${response?.selected === index}"><strong>${option}</strong> ${index === 0 ? '맞다' : '틀리다'}</button>`).join('')
    : answerChoices(question, response);
  return `${heading(session.title, `${session.index + 1} / ${session.items.length}문항`, `<button class="button secondary" data-action="exit-quiz">${exitLabel}</button>`)}
    <section class="panel question"><progress value="${session.index + 1}" max="${session.items.length}" aria-label="문제 풀이 진행률"></progress>
      <p class="muted">${item.name} · ${typeName(question)} · ${isOx ? question.title : question.difficulty}</p>
      <h2>${question.prompt}</h2>
      <form id="answer-form"><fieldset ${isOx ? 'class="ox-choices"' : ''} ${response ? 'disabled' : ''}><legend class="sr-only">정답 선택</legend>
      ${choices}
      </fieldset>${response || isOx ? '' : '<button class="button" type="submit">채점하기</button>'}</form>
      ${response ? `<div class="feedback" role="status" tabindex="-1"><strong>${response.correct ? '정답입니다' : '오답입니다'} · 정답 ${question.options[question.answer]}</strong><p>${question.explanation}</p>
      <div class="sources">${isOx ? `<a href="${question.href}">관련 요약 다시 읽기</a>` : renderSources(item)}</div></div>
      <button class="button" data-action="next">${session.index + 1 === session.items.length ? '결과 보기' : '다음 문제'}</button>` : ''}
    </section>`;
}

function review() {
  const rows = reviewQuestions.filter(question => state.reviews[question.id])
    .sort((a, b) => Number(state.reviews[a.id].done) - Number(state.reviews[b.id].done) || state.reviews[b.id].at.localeCompare(state.reviews[a.id].at));
  const pending = rows.filter(question => !state.reviews[question.id].done);
  return `${heading('오답노트', `복습할 문제 ${pending.length}개 · 총 오답 ${rows.length}개`, `<button class="button" data-action="repeat" ${pending.some(question => question.type !== 'official') ? '' : 'disabled'}>연습 오답 다시 풀기</button>`)}
    <div class="review-list">${rows.length ? rows.map(question => {
      const entry = state.reviews[question.id];
      const item = subjectMap.get(question.subject);
      const summaryQuestion = question.type === 'summary-practice' || question.type === 'summary-ox';
      return `<article class="panel"><div class="section-heading"><span class="tag ${item.color}">${item.short} · ${typeName(question)}</span><span class="muted">${entry.done ? '복습 완료' : '복습 대기'} · 오답 ${entry.count}회</span></div>
      <h2>${question.prompt}</h2><p class="muted">내 답 ${question.options[entry.selected] ?? '—'} · 정답 ${answerLabel(question)}</p>
      ${question.type === 'official' ? `<p><a href="${question.href}">이 기출문제 다시 풀기</a></p>` : `<p>${question.explanation}</p>`}
      <div class="review-controls"><label>오답 원인 <select data-reason="${question.id}"><option value="">선택하기</option>${reasons.map(reason => `<option ${entry.reason === reason ? 'selected' : ''}>${reason}</option>`).join('')}</select></label>
      <a href="${summaryQuestion ? question.href : '#study/' + item.id}">${summaryQuestion ? '관련 요약과 풀이' : '관련 이론'}</a><button class="button secondary" data-action="review-done" data-id="${question.id}">${entry.done ? '복습 대기로' : '복습 완료'}</button></div></article>`;
    }).join('') : '<section class="panel empty"><h2>기록된 오답이 없습니다</h2><p>문제를 풀면 틀린 문항과 해설이 여기에 쌓입니다.</p><a class="button" href="#quiz">문제은행 열기</a></section>'}</div>`;
}

function render(focus = false) {
  const [page, id, number, topic] = route();
  document.querySelector('#breadcrumb').innerHTML = `내 공부방 <span aria-hidden="true">/</span> ${pages[page]}`;
  document.querySelectorAll('[data-page]').forEach(link => {
    if (link.dataset.page === page) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  main.innerHTML = { home: dashboard, summary: () => summaryPage(id, number, topic), study: () => study(id), past: () => pastPage(id, number, state, heading, subjectMap), ox: oxPage, quiz, review }[page]();
  if (page === 'past') pastControls(main, state, save, render);
  if (focus) {
    main.focus({ preventScroll: true });
    window.scrollTo(0, 0);
  }
}

function printPaper(items) {
  document.querySelector('#print-paper')?.remove();
  const paper = document.createElement('article');
  paper.id = 'print-paper';
  paper.innerHTML = `<h1>상곤 공인중개사 시험 · 연습 시험지</h1><p>이름 __________________ &nbsp; 날짜 __________________</p>
    <ol>${items.map(question => `<li><small>${subjectMap.get(question.subject).short} · ${typeName(question)}</small><p>${question.prompt}</p>
    <ol>${question.options.map(option => `<li>${option}</li>`).join('')}</ol></li>`).join('')}</ol>
    <section class="answer-sheet"><h2>정답표</h2><ol>${items.map(question => `<li>${question.answer + 1}번 · ${question.options[question.answer]}</li>`).join('')}</ol></section>`;
  document.body.append(paper);
  window.addEventListener('afterprint', () => paper.remove(), { once: true });
  window.print();
}

theme.addEventListener('click', () => {
  state.theme = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  themeUpdate();
  save();
});
main.addEventListener('click', event => {
  const button = event.target.closest('button[data-action]');
  if (!button) return;
  const { action, id } = button.dataset;
  const toggles = {
    favorite: state.favorites, underline: state.underlines, complete: state.completed,
    'summary-complete': state.summaryCompleted, 'summary-underline': state.summaryUnderlines
  };
  if (Object.hasOwn(toggles, action)) {
    toggles[action][id] = !toggles[action][id];
  } else if (action === 'review-done') {
    state.reviews[id].done = !state.reviews[id].done;
  } else if (action === 'start') {
    start(shuffle(filteredQuestions()).slice(0, 16), '무작위 문제 풀이');
    return;
  } else if (action === 'start-ox' || action === 'repeat-ox') {
    const { items } = oxSelection();
    const selected = action === 'repeat-ox'
      ? items.filter(question => state.reviews[question.id] && !state.reviews[question.id].done)
      : items;
    start(shuffle(selected).slice(0, 16), action === 'repeat-ox' ? 'OX 오답 복습' : '요약 OX문제 풀이', 'ox');
    return;
  } else if (action === 'single') {
    start([questionMap.get(id)], '개별 문제 풀이');
    return;
  } else if (action === 'unit-quiz') {
    start(questions.filter(question => question.subject === id), subjectMap.get(id).unit + ' 복습');
    return;
  } else if (action === 'repeat') {
    start(practiceQuestions.filter(question => state.reviews[question.id] && !state.reviews[question.id].done), '오답 복습');
    return;
  } else if (action === 'summary-retry') {
    summaryRetries.add(id);
    const content = button.closest('.summary-exercise-content');
    content.innerHTML = summaryExercise(summaryQuestionMap.get(id));
    content.querySelector('input').focus();
    return;
  } else if (action === 'print') {
    printPaper(filteredQuestions().slice(0, 16));
    return;
  } else if (action === 'exit-quiz') {
    quizSessions.delete(route()[0]);
    render(true);
    return;
  } else if (action === 'next') {
    const session = quizSessions.get(route()[0]);
    if (session.index + 1 < session.items.length) {
      session.index++;
    } else {
      session.finished = true;
      state.sessions.push({ at: stamp(), total: session.items.length, correct: session.responses.filter(response => response.correct).length });
    }
    save();
    render(true);
    return;
  }
  save();
  render();
  main.querySelector(`[data-action="${escape(action)}"][data-id="${escape(id ?? '')}"]`)?.focus();
});
main.addEventListener('change', event => {
  const select = event.target;
  if (select.form?.id === 'filters') {
    filter[select.name] = select.value;
    render();
    document.querySelector(`#filters select[name="${select.name}"]`).focus();
  } else if (select.dataset.reason) {
    state.reviews[select.dataset.reason].reason = select.value;
    save();
  }
});
main.addEventListener('submit', event => {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  if (form.id === 'minutes-form') {
    const value = Number(data.get('minutes'));
    const today = koreaDay();
    const total = (state.minutes[today] ?? 0) + value;
    if (!Number.isInteger(value) || value < 1 || total > 1440) {
      document.querySelector('#minutes-feedback').textContent = '하루 기록은 1분부터 총 1,440분까지 입력할 수 있습니다.';
      return;
    }
    state.minutes[today] = total;
    save();
    render();
    document.querySelector('#minutes-feedback').textContent = `${value}분을 추가했습니다.`;
    document.querySelector('#minutes').focus();
  } else if (form.id === 'summary-answer-form') {
    const question = summaryQuestionMap.get(form.dataset.id);
    const value = data.get('answer');
    if (value === null || summaryResponse(question)) return;
    const selected = Number(value);
    if (!Number.isInteger(selected) || selected < 0 || selected >= question.options.length) return;
    recordAnswer(state, question, selected);
    summaryRetries.delete(question.id);
    save();
    const content = form.closest('.summary-exercise-content');
    content.innerHTML = summaryExercise(question);
    content.querySelector('.summary-feedback').focus();
  } else if (form.id === 'answer-form') {
    const session = quizSessions.get(route()[0]);
    if (!session || session.responses[session.index]) return;
    const question = session.items[session.index];
    const value = question.type === 'summary-ox' ? event.submitter?.value : data.get('answer');
    if (value == null || !/^\d+$/.test(value)) return;
    const selected = Number(value);
    if (selected >= question.options.length) return;
    const correct = recordAnswer(state, question, selected);
    summaryRetries.delete(question.id);
    session.responses.push({ selected, correct });
    save();
    render();
    main.querySelector('.feedback').focus();
  }
});
document.querySelector('.skip').addEventListener('click', event => {
  event.preventDefault();
  main.focus();
});
addEventListener('hashchange', () => render(true));
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', themeUpdate);
themeUpdate();
render();
startAppUpdates({ busyReason: updateBusyReason });

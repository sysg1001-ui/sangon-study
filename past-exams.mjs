import { exams } from './past-exam-data.mjs';
import { recordAnswer } from './study-state.mjs';

const labels = { '11': '1차 1교시', '21': '2차 1교시', '22': '2차 2교시' };
const scopes = {
  '11': [['intro', 1, 40], ['civil', 41, 80]],
  '21': [['broker', 1, 40], ['planning', 41, 80]],
  '22': [['registry', 1, 24], ['tax', 25, 40]]
};
const options = ['①', '②', '③', '④', '⑤'];
const paperViews = { left: '왼쪽 단', right: '오른쪽 단', full: '전체 쪽' };
const paperZooms = [100, 125, 150, 200];
const base = 'https://www.q-net.or.kr/cst003.do?boardId=Q004&gId=08&gSite=L&id=cst00302';
const source = (id, menu) => `${base}&artlSeq=${id}&menuType=${menu}`;
const link = (href, text) => `<a href="${href}" target="_blank" rel="noopener noreferrer">${text} ↗</a>`;
const routeFor = (book, number = '') => `#past/${book.id}${number ? '/' + number : ''}`;
const books = new Map();
export const officialQuestions = [];

for (const exam of exams) {
  for (const slot of ['11', '21', '22']) {
    const id = `${exam.year}-${slot}`;
    const title = `${exam.year}년 제${exam.year - 1989}회 · ${labels[slot]}${exam.year <= 2021 ? ' A형' : ''}`;
    const book = { id, title, exam, slot, questions: [] };
    books.set(id, book);
    const keys = exam.keys[slot].split(' ');
    book.questions = keys.map((key, index) => {
      const number = index + 1;
      const subject = scopes[slot].find(([, first, last]) => number >= first && number <= last)[0];
      return {
        id: `official-${id}-${number}`, type: 'official', subject, options, number,
        answers: [...key].map(digit => Number(digit) - 1),
        prompt: `${title} · ${number}번`,
        href: routeFor(book, number),
        keySource: source(exam.key, 'cst00310')
      };
    });
    officialQuestions.push(...book.questions);
  }
}

export const answerLabel = question => question.answers?.length === 5 ? '전원 정답' :
  (question.answers ?? [question.answer]).map(index => question.options[index]).join(', ');

const stateFor = (state, id) => state.examDrafts[id] ??= { selected: {}, page: 1, block: 0, result: null };
const cache = new Map();

export function pastPage(id, number, state, heading, subjects) {
  const book = books.get(id);
  if (!book) {
    return `${heading('기출문제', '2017~2026년 큐넷 공식 기출 · 최신 회차부터')}
    <p class="past-intro">원본 문제지를 보며 답안을 입력하고, 해당 회차의 최종정답으로 채점하세요. 법령 문제는 응시 당시 기준이며 개별 법령 변경 여부는 표시하지 않습니다.</p>
    <div class="past-list">${exams.map(exam => `<section class="panel past-year">
      <div class="section-heading"><h2>${exam.year}년 제${exam.year - 1989}회</h2><span class="tag mint">공식 기출${exam.year <= 2021 ? ' · A형' : ''}</span></div>
      <div class="past-books">${Object.keys(labels).map(slot => `<a class="button secondary" href="${routeFor(books.get(`${exam.year}-${slot}`))}">${labels[slot]} · ${slot === '22' ? 40 : 80}문항 풀기</a>`).join('')}</div>
      <div class="sources">${link(source(exam.paper, 'cst00309'), '큐넷 문제지')}${link(source(exam.key, 'cst00310'), '큐넷 최종정답')}</div></section>`).join('')}</div>
    <p class="past-credit">출처 한국산업인력공단 큐넷 · 공공누리 제1유형 · 문제지는 화면 열람용 이미지로 변환했습니다.</p>`;
  }
  const draft = stateFor(state, id);
  const focusQuestion = book.questions[Number(number) - 1];
  const block = focusQuestion ? Math.floor((focusQuestion.number - 1) / 16) : draft.block;
  const result = focusQuestion ? null : draft.result;
  const selected = draft.selected;
  const rows = focusQuestion ? [focusQuestion] : book.questions.slice(block * 16, block * 16 + 16);
  const attempted = Object.keys(selected).length;
  return `<p class="back"><a href="#past">‹ 전체 기출문제</a></p>
    ${heading(book.title, focusQuestion ? `오답 복습 · ${focusQuestion.number}번` : `답안 입력 ${attempted} / ${book.questions.length}문항`, `<div class="sources">${link(source(book.exam.paper, 'cst00309'), '큐넷 원본')}${link(source(book.exam.key, 'cst00310'), '최종정답 출처')}</div>`)}
    ${result ? `<section class="panel past-result"><h2>${result.correct}문항 정답 · ${result.answered - result.correct}문항 오답</h2>
    <p>응답 ${result.answered}개 중 정답률 ${Math.round(result.correct / result.answered * 100)}% · 미응답 ${book.questions.length - result.answered}개</p>
    <div class="actions"><button class="button secondary" data-past-reset>새로 풀기</button><a href="#review">오답노트 열기</a></div></section>` : ''}
    <div class="past-layout">
    <section class="panel past-reader">
      <div class="section-heading"><h2>공식 문제지</h2><div class="actions"><button class="button secondary" data-past-print disabled>A4 인쇄</button><a href="#past-answers" data-past-jump>답안으로</a></div></div>
      <div class="past-viewer" data-past-viewer data-book="${book.id}"><p role="status">문제지를 불러오는 중입니다.</p></div>
    </section>
    <section class="panel past-answer" id="past-answers" tabindex="-1">
      <div class="section-heading"><h2>${focusQuestion ? '오답 다시 풀기' : '답안지'}</h2><a href="#" data-past-back>문제지로</a></div>
      ${focusQuestion ? '' : `<div class="past-blocks" aria-label="답안 문항 범위">${Array.from({length:Math.ceil(book.questions.length / 16)}, (_, index) => `<button class="button secondary" data-past-block="${index}" aria-pressed="${block === index}">${index * 16 + 1}–${Math.min(book.questions.length, (index + 1) * 16)}</button>`).join('')}</div>`}
      <form data-past-form>
      ${rows.map(question => `<fieldset class="past-row" ${result ? 'disabled' : ''}>
        <legend>${question.number}번 <small>${subjects.get(question.subject).short}</small></legend>
        <div class="past-choices">${options.map((option, index) => `<label><input type="radio" name="q-${question.number}" value="${index}" ${!focusQuestion && selected[question.number] === index ? 'checked' : ''} ${focusQuestion ? 'required' : ''}><span>${option}</span></label>`).join('')}</div>
        ${result && selected[question.number] !== undefined ? `<p class="muted">${question.answers.includes(selected[question.number]) ? '정답' : '오답'} · 공식 정답 ${answerLabel(question)}</p>` : ''}
      </fieldset>`).join('')}
      ${result ? '' : `<button class="button" type="submit">${focusQuestion ? '이 문항 채점' : '입력한 답안 채점'}</button>`}
      <p class="muted" data-past-status role="status"></p>
      </form>
    </section></div>
    <p class="past-credit">출처 한국산업인력공단 큐넷 · 공공누리 제1유형 · 시험 당시 최종정답</p>`;
}

export function pastControls(main, state, save, render) {
  const viewer = main.querySelector('[data-past-viewer]');
  if (!viewer) return;
  const book = books.get(viewer.dataset.book);
  const draft = stateFor(state, book.id);
  const [, , number] = location.hash.slice(1).split('/');
  const focusQuestion = book.questions[Number(number) - 1];
  const answerPanel = main.querySelector('#past-answers');
  const form = main.querySelector('[data-past-form]');
  const status = main.querySelector('[data-past-status]');
  const refreshCount = () => {
    main.querySelector('.page-heading p').textContent = `답안 입력 ${Object.keys(draft.selected).length} / ${book.questions.length}문항`;
  };
  const pagesUrl = new URL(`./exam-assets/${book.id}.json`, import.meta.url);
  if (book.exam.year === 2026) pagesUrl.searchParams.set('v', '2');
  if (!cache.has(book.id)) {
    if (cache.size >= 3) cache.delete(cache.keys().next().value);
    cache.set(book.id, fetch(pagesUrl).then(response => {
      if (!response.ok) throw new Error('문제지 파일을 열 수 없습니다.');
      return response.json();
    }).catch(error => {
      cache.delete(book.id);
      throw error;
    }));
  }
  cache.get(book.id).then(pages => {
    if (!viewer.isConnected) return;
    const print = main.querySelector('[data-past-print]');
    print.disabled = false;
    print.addEventListener('click', async () => {
      print.disabled = true;
      document.querySelector('#print-paper')?.remove();
      const paper = document.createElement('article');
      paper.id = 'print-paper';
      paper.className = 'past-print';
      const sheets = pages.map((data, index) => {
        const sheet = document.createElement('section');
        const image = new Image();
        image.src = `data:image/webp;base64,${data}`;
        image.alt = `${book.title} · ${index + 1}쪽`;
        sheet.append(image, Object.assign(document.createElement('small'), { textContent: '출처 한국산업인력공단 큐넷 · 공공누리 제1유형' }));
        return { sheet, image };
      });
      paper.append(...sheets.map(({ sheet }) => sheet));
      try {
        await Promise.all(sheets.map(({ image }) => image.decode()));
        document.body.append(paper);
        window.addEventListener('afterprint', () => paper.remove(), { once: true });
        window.print();
      } catch {
        paper.remove();
        status.textContent = '인쇄용 문제지를 준비할 수 없습니다. 큐넷 원본을 이용해 주세요.';
      } finally {
        print.disabled = false;
      }
    });
    const draw = () => {
      const page = Math.max(1, Math.min(draft.page, pages.length));
      const view = draft.paperView ?? 'left';
      const zoom = draft.paperZoom ?? 100;
      viewer.innerHTML = `<div class="past-pager">
        <button class="button secondary" data-step="-1" ${page === 1 ? 'disabled' : ''}>이전 쪽</button>
        <label><span class="sr-only">문제지 쪽 선택</span><select data-paper-page>${pages.map((_, index) => `<option value="${index + 1}" ${index + 1 === page ? 'selected' : ''}>${index + 1} / ${pages.length}쪽</option>`).join('')}</select></label>
        <button class="button secondary" data-step="1" ${page === pages.length ? 'disabled' : ''}>다음 쪽</button>
      </div>
      <div class="paper-tools">
        <div class="actions" aria-label="문제지 보기">${Object.entries(paperViews).map(([key, label]) => `<button class="button secondary" data-paper-view="${key}" aria-pressed="${view === key}">${label}</button>`).join('')}</div>
        <label>확대 <select data-paper-zoom>${paperZooms.map(scale => `<option value="${scale}" ${zoom === scale ? 'selected' : ''}>${scale}%</option>`).join('')}</select></label>
      </div>
      <div class="paper-scroll" role="region" aria-label="문제지 이미지 화면" tabindex="0">
        <div class="paper-frame" data-column="${view}" style="--paper-zoom:${zoom}%">
          <img class="past-paper" src="data:image/webp;base64,${pages[page - 1]}" alt="${book.title} 기출문제 원본 ${page}쪽 ${paperViews[view]}">
        </div>
      </div>
      ${view === 'full' ? '' : `<button class="button secondary paper-continue" data-paper-continue ${view === 'right' && page === pages.length ? 'disabled' : ''}>${view === 'left' ? '오른쪽 단 보기' : '다음 쪽 왼쪽 단 보기'}</button>`}`;
    };
    const changePage = page => {
      draft.page = page;
      if (draft.paperView !== 'full') draft.paperView = 'left';
      save();
      draw();
    };
    viewer.addEventListener('click', event => {
      const step = event.target.closest('[data-step]');
      if (step) {
        changePage(draft.page + Number(step.dataset.step));
        (viewer.querySelector(`[data-step="${step.dataset.step}"]:enabled`) ?? viewer.querySelector('[data-paper-page]')).focus();
        return;
      }
      const selection = event.target.closest('[data-paper-view]');
      const next = event.target.closest('[data-paper-continue]');
      if (!selection && !next) return;
      const view = selection?.dataset.paperView ?? (draft.paperView === 'right' ? 'left' : 'right');
      if (next && draft.paperView === 'right') draft.page++;
      draft.paperView = view;
      save();
      draw();
      if (next) viewer.scrollIntoView({ block: 'start' });
      viewer.querySelector(`[data-paper-view="${view}"]`).focus({ preventScroll: !!next });
    });
    viewer.addEventListener('change', event => {
      const value = Number(event.target.value);
      if (event.target.hasAttribute('data-paper-zoom')) {
        if (!paperZooms.includes(value)) return;
        draft.paperZoom = value;
        save();
        draw();
        viewer.querySelector('[data-paper-zoom]').focus();
      } else if (event.target.hasAttribute('data-paper-page')) {
        changePage(value);
        viewer.querySelector('[data-paper-page]').focus();
      }
    });
    draw();
  }).catch(() => {
    viewer.innerHTML = `<p role="alert">문제지를 불러오지 못했습니다. ${link(source(book.exam.paper, 'cst00309'), '큐넷 문제지')}에서 원본을 볼 수 있습니다.</p>`;
  });
  main.querySelector('[data-past-jump]').onclick = event => {
    event.preventDefault();
    answerPanel.focus();
  };
  main.querySelector('[data-past-back]').onclick = event => {
    event.preventDefault();
    viewer.scrollIntoView({ block: 'start' });
  };
  main.querySelectorAll('[data-past-block]').forEach(button => {
    button.onclick = () => {
      draft.block = Number(button.dataset.pastBlock);
      save();
      render();
      main.querySelector(`[data-past-block="${draft.block}"]`).focus();
    };
  });
  main.querySelector('[data-past-reset]')?.addEventListener('click', () => {
    delete state.examDrafts[book.id];
    save();
    render(true);
  });
  form.addEventListener('change', event => {
    if (focusQuestion) return;
    draft.selected[event.target.name.slice(2)] = Number(event.target.value);
    save();
    refreshCount();
  });
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (focusQuestion) {
      const picked = Number(new FormData(form).get(`q-${focusQuestion.number}`));
      const correct = recordAnswer(state, focusQuestion, picked);
      save();
      status.textContent = `${correct ? '정답입니다' : '오답입니다'} · 공식 정답 ${answerLabel(focusQuestion)}`;
      for (const control of form.elements) control.disabled = true;
      return;
    }
    if (draft.result) return;
    const entries = Object.entries(draft.selected);
    if (!entries.length) {
      status.textContent = '한 문항 이상 답을 골라 주세요.';
      return;
    }
    const correct = entries.filter(([index, answer]) => recordAnswer(state, book.questions[Number(index) - 1], answer)).length;
    draft.result = { answered: entries.length, correct };
    state.sessions.push({ at: new Date().toISOString(), total: entries.length, correct });
    save();
    render(true);
  });
}

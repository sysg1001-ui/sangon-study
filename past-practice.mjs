import { recordAnswer } from './study-state.mjs';

const catalogCache = new Map();
const choices = ['①', '②', '③', '④', '⑤'];
const escape = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
const route = (book, number) => `#past/${book.id}/${number}`;
const progress = (state, book) => state.examPractice[book.id] ??= { current: 1, answers: {} };

function catalog(book) {
  if (!catalogCache.has(book.id)) {
    const url = new URL(`./exam-questions/${book.id}.json?v=1`, import.meta.url);
    const promise = fetch(url).then(response => {
      if (!response.ok) throw new Error('문항 데이터를 읽지 못했습니다.');
      return response.json();
    }).catch(error => {
      catalogCache.delete(book.id);
      throw error;
    });
    catalogCache.set(book.id, promise);
  }
  return catalogCache.get(book.id);
}

export function practicePage(book, number, state, heading, subjects) {
  const saved = progress(state, book);
  const item = book.questions[Number(number) - 1] ?? book.questions[saved.current - 1] ?? book.questions[0];
  const total = book.questions.length;
  const attempted = Object.keys(saved.answers).length;
  return `<div class="practice-book" data-practice-book data-number="${item.number}">
    <p class="back"><a href="#past">‹ 전체 기출문제</a></p>
    ${heading(book.title, `${subjects.get(item.subject).name} · ${item.number} / ${total}번`,
      `<a class="button secondary" href="${route(book, 'paper')}">전체 문제지 · A4 인쇄</a>`)}
    <section class="panel question past-question">
      <div class="section-heading practice-tools"><span><strong>공식 기출 · ${item.number}번</strong><small>${attempted} / ${total}문항 채점</small></span>
        <label>문항 이동 <select data-practice-jump>${book.questions.map(q =>
          `<option value="${q.number}" ${q === item ? 'selected' : ''}>${q.number}번${Object.hasOwn(saved.answers, q.number) ? ' · 풀이 완료' : ''}</option>`).join('')}</select></label></div>
      <div data-practice-item><p role="status">문항을 불러오는 중입니다.</p></div>
      <nav class="practice-nav" aria-label="기출문제 이동">
        ${item.number > 1 ? `<a class="button secondary" href="${route(book, item.number - 1)}">이전 문제</a>` : ''}
        ${item.number < total ? `<a class="button secondary" href="${route(book, item.number + 1)}">다음 문제</a>` : '<a class="button secondary" href="#past">회차 목록</a>'}
      </nav>
    </section><p class="past-credit">출처 한국산업인력공단 큐넷 · 공공누리 제1유형 · 해당 회차 최종정답 기준</p>
  </div>`;
}

function feedback(question, selected) {
  const correct = question.answers.includes(selected);
  const labels = question.answers.map(index => choices[index]);
  if (question.answers.length === 5) labels.splice(0, labels.length, '전원 정답');
  return `<div class="feedback practice-feedback" tabindex="-1">
    <strong>${correct ? '정답입니다' : '오답입니다'} · 공식 정답 ${labels.join(', ')}</strong>
    ${!correct ? '<p>오답노트에 저장했습니다.</p>' : ''}
    <div class="actions"><button type="button" class="button secondary" data-practice-retry>이 문제 다시 풀기</button>
    <a href="#review">오답노트</a>
    <a href="${question.keySource}" target="_blank" rel="noopener noreferrer">큐넷 최종정답</a></div>
  </div>`;
}

function sourceImages(regions) {
  return regions.map(region => `<span class="practice-crop" data-crop="${region.join(',')}" aria-live="polite"></span>`).join('');
}

function questionMarkup(question, item, selected, draftSelected) {
  const graded = selected !== undefined;
  const hasText = item.t && item.o?.length === 5;
  const segmented = item.s?.length && item.c?.length === 5;
  return `
    ${hasText ? `<h2 class="practice-stem">${escape(item.t)}</h2>` : '<h2 class="sr-only">공식 지문</h2>'}
    ${!hasText ? sourceImages(segmented ? item.s : item.r) : item.g ? `<details class="practice-original" open><summary>표·그림 포함 원본 문항</summary>${sourceImages(item.r)}</details>` : ''}
    <form class="past-practice-form">
      <fieldset ${graded || !hasText ? 'disabled' : ''}><legend class="sr-only">정답 선택</legend>
      ${choices.map((choice, index) => `<label class="option practice-option ${graded && question.answers.includes(index) ? 'correct' : ''} ${graded && index === selected && !question.answers.includes(index) ? 'incorrect' : ''}">
        <input type="radio" name="official-answer" value="${index}" required ${(graded ? selected : draftSelected) === index ? 'checked' : ''}>
        <span class="practice-option-number">${choice}</span>
        ${hasText ? `<span>${escape(item.o[index])}</span>` : segmented ? `<span class="sr-only">${index + 1}번 선택</span>${sourceImages(item.c[index])}` : `<span>${index + 1}번 선택</span>`}
      </label>`).join('')}
      </fieldset>
      ${graded ? '' : '<button class="button" type="submit">정답 확인</button>'}
    </form>
    ${graded ? feedback(question, selected) : ''}`;
}

function imageFor(pages, page) {
  const image = new Image();
  image.src = 'data:image/webp;base64,' + pages[page - 1];
  return image.decode().then(() => image);
}

function trimChoice(canvas, sourceWidth) {
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  const { data } = context.getImageData(0, 0, width, height);
  let left = width, right = -1, top = height, bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4] >= 155) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return;
  const padding = Math.ceil(sourceWidth / 260);
  const x = Math.max(0, left - padding);
  const y = Math.max(0, top - padding);
  const cropped = context.getImageData(x, y, Math.min(width, right + padding + 1) - x, Math.min(height, bottom + padding + 1) - y);
  canvas.width = cropped.width;
  canvas.height = cropped.height;
  context.putImageData(cropped, 0, 0);
  canvas.style.maxWidth = `${Math.ceil(cropped.width * 1000 / sourceWidth)}px`;
}

async function fillCrops(place, loadPages) {
  const targets = [...place.querySelectorAll('[data-crop]')];
  if (!targets.length) return true;
  try {
    const pages = await loadPages();
    const pending = new Map();
    await Promise.all(targets.map(async target => {
      const [page, x, y, w, h] = target.dataset.crop.split(',').map(Number);
      if (!pending.has(page)) pending.set(page, imageFor(pages, page));
      const image = await pending.get(page);
      if (!target.isConnected) return;
      const width = Math.round(image.naturalWidth * w);
      const height = Math.round(image.naturalHeight * h);
      const canvas = document.createElement('canvas');
      const option = target.closest('label');
      canvas.width = width;
      canvas.height = height;
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', option ? '공식 보기 원본' : '공식 문제지에서 잘라낸 문항');
      const context = canvas.getContext('2d');
      context.fillStyle = '#fff';
      context.fillRect(0, 0, canvas.width, height);
      context.drawImage(image, image.naturalWidth * x, image.naturalHeight * y, width, height, 0, 0, width, height);
      if (option) trimChoice(canvas, image.naturalWidth);
      target.append(canvas);
    }));
    return true;
  } catch {
    if (!place.isConnected) return false;
    for (const target of targets) target.textContent = '원본 이미지를 열 수 없습니다. 전체 문제지를 확인해 주세요.';
    place.querySelector('fieldset')?.setAttribute('disabled', '');
    return false;
  }
}

export function activatePractice(main, book, state, save, loadPages) {
  const view = main.querySelector('[data-practice-book]');
  if (!view) return;
  const place = view.querySelector('[data-practice-item]');
  const question = book.questions[Number(view.dataset.number) - 1];
  const saved = progress(state, book);
  const priorDraft = state.examDrafts[book.id];
  if (saved.current !== question.number) {
    saved.current = question.number;
    save();
  }
  view.querySelector('[data-practice-jump]').addEventListener('change', event => {
    location.hash = route(book, event.target.value);
  });
  catalog(book).then(data => {
    if (!place.isConnected) return;
    const item = data[question.number - 1];
    if (!item || (!item.t && !item.r?.length)) throw new Error('문항 데이터가 없습니다.');
    let retrying = false;
    function draw(focus) {
      const selected = retrying ? undefined : saved.answers[question.number];
      place.innerHTML = questionMarkup(question, item, selected, retrying ? undefined : priorDraft?.selected?.[question.number]);
      const form = place.querySelector('form');
      form.addEventListener('submit', event => {
        event.preventDefault();
        const choice = new FormData(form).get('official-answer');
        if (choice === null || !/^[0-4]$/.test(choice)) return;
        if (!retrying && Object.hasOwn(saved.answers, question.number)) return;
        const selected = Number(choice);
        recordAnswer(state, question, selected);
        saved.answers[question.number] = selected;
        retrying = false;
        save();
        view.querySelector('.practice-tools small').textContent = `${Object.keys(saved.answers).length} / ${book.questions.length}문항 채점`;
        view.querySelector('[data-practice-jump]').selectedOptions[0].textContent = `${question.number}번 · 풀이 완료`;
        draw('.practice-feedback');
      });
      place.querySelector('[data-practice-retry]')?.addEventListener('click', () => {
        retrying = true;
        draw('input');
      });
      if (focus && focus !== 'input') place.querySelector(focus)?.focus();
      if (!item.t || focus === 'input') {
        fillCrops(place, loadPages).then(loaded => {
          if (!loaded || !form.isConnected || selected !== undefined) return;
          form.querySelector('fieldset').disabled = false;
          if (focus === 'input') form.querySelector('input').focus();
        });
      } else {
        fillCrops(place, loadPages);
      }
    }
    draw();
  }).catch(() => {
    if (!place.isConnected) return;
    place.innerHTML = `<p role="alert">이 문항을 불러오지 못했습니다. <a href="${route(book, 'paper')}">전체 문제지에서 확인</a></p>`;
  });
}

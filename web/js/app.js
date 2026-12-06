// App state and screens: "오늘의 학습" (lesson notes by date) and "복습"
// (due cards with speaking practice). Google Sheets is the only store;
// the phone keeps just the spreadsheet ID, the sign-in token and the
// lesson dates already seen (for the "new lesson" notice).
import * as auth from './auth.js';
import {
  config, countNewDone, dailyReviewLimit, newDoneToday, setDailyReviewLimit,
  setSpreadsheetId, spreadsheetId,
} from './config.js';
import * as rules from './learning-rules.js';
import { SheetsClient } from './sheets.js';
import * as speech from './speech.js';
import * as diff from './word-diff.js';

const RESULT_LABELS = {
  INCORRECT: '모름', PARTIAL: '애매함', CORRECT: '앎', SKIPPED: '건너뛰기',
};
const KNOWN_DATES_KEY = 'knownLessonDates';

const state = {
  occurrences: [],
  corrections: [],
  expressions: [],
  reviewQueue: [],
  loading: false,
  loadedAt: 0,
  error: null,
  notice: null,
  lessonTab: 'corrections',
  pendingHide: null,
  review: null,
};

const app = document.getElementById('app');

// --- helpers ---

function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[c]));
}

function client() {
  const id = spreadsheetId();
  return id ? new SheetsClient(id) : null;
}

function dueCards() {
  const today = rules.today();
  return rules.todaysReviews(state.reviewQueue, today, dailyReviewLimit(),
    config.newCardsPerDay, newDoneToday(today));
}

function waitingCount() {
  return rules.dueReviews(state.reviewQueue, rules.today()).length
    - dueCards().length;
}

function route() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  return { page: parts[0] || 'today', arg: decodeURIComponent(parts[1] ?? '') };
}

function speakButton(text) {
  return `<button class="icon" data-action="say" data-text="${esc(text)}"
    aria-label="듣기">🔊</button>`;
}

function block(title, body, style, trailing = '') {
  return `<div class="block ${style}">
    <div class="block-body"><div class="block-title">${esc(title)}</div>
    <div class="block-text">${body}</div></div>${trailing}</div>`;
}

// --- data ---

async function reload() {
  const sheets = client();
  if (!sheets) {
    state.error = '설정에서 스프레드시트 ID를 입력해 주세요.';
    render();
    return;
  }
  if (!auth.isSignedIn()) {
    state.error = '설정에서 Google로 로그인해 주세요.';
    render();
    return;
  }
  state.loading = true;
  render();
  try {
    const [occ, cor, exp, rev] = await Promise.all([
      sheets.read('Occurrence_Log'), sheets.read('Correction_Bank'),
      sheets.read('Expression_Bank'), sheets.read('Review_Queue'),
    ]);
    state.occurrences = occ.rows;
    state.corrections = cor.rows;
    state.expressions = exp.rows;
    state.reviewQueue = rev.rows;
    state.error = null;
    state.loadedAt = Date.now();
    noticeNewLesson();
    navigator.setAppBadge?.(dueCards().length).catch(() => {});
  } catch (error) {
    if (!(error instanceof auth.AuthError) || !auth.isSignedIn()) {
      state.error = error.message;
    }
  } finally {
    state.loading = false;
    render();
  }
}

function noticeNewLesson() {
  const dates = rules.lessonDates(state.occurrences).map(([d]) => d);
  const known = JSON.parse(localStorage.getItem(KNOWN_DATES_KEY) ?? '[]');
  const newest = dates[0];
  if (newest && known.length > 0 && !known.includes(newest)) {
    state.notice = `${newest} 수업 노트가 도착했어요.`;
    if (window.Notification?.permission === 'granted') {
      navigator.serviceWorker?.ready.then((reg) => reg.showNotification(
        '수업 노트가 도착했어요',
        { body: `${newest} 수업의 교정과 새 표현을 확인해 보세요.` }));
    }
  }
  localStorage.setItem(KNOWN_DATES_KEY, JSON.stringify(dates));
}

async function recordReview(card, result) {
  const sheets = client();
  if (!sheets) return;
  const today = rules.today();
  const isNew = rules.isNewCard(card);
  const cells = rules.applyReview(card, result, today);
  const itemId = card.item_id;
  await sheets.update('Review_Queue', 'item_id', { [itemId]: cells });
  const [bank, key] = card.item_type === 'CORRECTION'
    ? ['Correction_Bank', 'correction_id']
    : ['Expression_Bank', 'expression_id'];
  await sheets.update(bank, key, {
    [itemId]: {
      last_reviewed_at: today,
      next_review_date: cells.next_review_date,
    },
  });
  if (isNew) countNewDone(today);
  Object.assign(card, cells);
}

async function hide(occurrenceId) {
  const sheets = client();
  if (!sheets) return;
  const updates = rules.hideOccurrence(occurrenceId, state.occurrences,
    state.reviewQueue, rules.today());
  try {
    if (updates.Occurrence_Log) {
      await sheets.update('Occurrence_Log', 'occurrence_id',
        updates.Occurrence_Log);
    }
    if (updates.Review_Queue) {
      await sheets.update('Review_Queue', 'item_id', updates.Review_Queue);
    }
    await reload();
  } catch (error) {
    state.error = error.message;
    render();
  }
}

// --- screens ---

function header(title, { back = null, settings = false } = {}) {
  return `<header>
    ${back ? `<a class="back" href="${back}">‹ 뒤로</a>` : '<span></span>'}
    <h1>${esc(title)}</h1>
    <div class="header-actions">
      <button class="icon" data-action="reload" aria-label="새로고침"
        ${state.loading ? 'disabled' : ''}>${state.loading ? '⏳' : '↻'}</button>
      ${settings ? '<a class="icon" href="#/settings" aria-label="설정">⚙︎</a>' : ''}
    </div></header>`;
}

function messages() {
  return [
    state.notice ? `<div class="notice" data-action="dismiss-notice">
      ${esc(state.notice)}</div>` : '',
    state.error ? `<div class="error">${esc(state.error)}</div>` : '',
  ].join('');
}

function todayPage() {
  const days = rules.lessonDates(state.occurrences);
  const list = days.map(([day, corrections, phrases]) => `
    <a class="row" href="#/today/${encodeURIComponent(day)}">
      <div><div class="row-title">${esc(day)}</div>
      <div class="row-sub">Corrections ${corrections} ·
        New Expressions ${phrases}</div></div><span class="chev">›</span>
    </a>`).join('');
  const empty = days.length === 0 && !state.loading
    ? `<div class="empty"><div class="empty-icon">📭</div>
      <h2>아직 수업 노트가 없어요</h2>
      <p>Mac에서 /render로 수업을 처리하면 여기에 나타납니다.</p></div>`
    : '';
  return `${header('오늘의 학습', { settings: true })}
    <main>${messages()}<div class="list">${list}</div>${empty}</main>`;
}

function correctionCard(note) {
  const pending = state.pendingHide === note.occurrence_id;
  return `<div class="card">
    ${note.intended_korean ? block('의도한 문장', esc(note.intended_korean), 'intent') : ''}
    ${block('나의 표현', esc(note.my_expression), 'mine')}
    ${block('Expected', `<strong>${esc(note.expected_english)}</strong>`,
      'expected', speakButton(note.expected_english))}
    ${note.explanation_ko ? block('해설', esc(note.explanation_ko), 'note small') : ''}
    ${pending ? `<div class="confirm">
        <p><strong>이 교정을 숨길까요?</strong><br>
        <small>시트에서 is_hidden 체크를 풀면 되돌릴 수 있습니다.</small></p>
        <button class="danger" data-action="hide-confirm"
          data-id="${esc(note.occurrence_id)}">숨기기</button>
        <button data-action="hide-cancel">취소</button></div>`
      : `<button class="link danger-text" data-action="hide-ask"
          data-id="${esc(note.occurrence_id)}">잘못된 교정으로 숨기기</button>`}
  </div>`;
}

function expressionCard(note) {
  const examples = [
    note.example_en ? `<em>${esc(note.example_en)}</em>` : '',
    note.business_example_en ? esc(note.business_example_en) : '',
  ].filter(Boolean).join('<br>');
  return `<div class="card">
    ${block('Expression', `<strong class="big">${esc(note.expression)}</strong>`,
      'expected', speakButton(note.expression))}
    <p>${esc(note.meaning_ko)}</p>
    ${examples ? block('예문', examples, 'note small') : ''}
  </div>`;
}

function lessonPage(day) {
  const notes = rules.lessonNotes(day, state.occurrences, state.corrections,
    state.expressions);
  const tab = state.lessonTab;
  const cards = tab === 'corrections'
    ? notes.corrections.map(correctionCard).join('')
    : notes.new_expressions.map(expressionCard).join('');
  return `${header(day, { back: '#/today' })}
    <main>${messages()}
    <div class="segmented">
      <button class="${tab === 'corrections' ? 'on' : ''}"
        data-action="lesson-tab" data-tab="corrections">
        Corrections (${notes.corrections.length})</button>
      <button class="${tab === 'expressions' ? 'on' : ''}"
        data-action="lesson-tab" data-tab="expressions">
        New Expressions (${notes.new_expressions.length})</button>
    </div>${cards}</main>`;
}

function reviewState(card) {
  if (state.review?.itemId !== card.item_id) {
    state.review?.recorder.stop();
    state.review = {
      itemId: card.item_id,
      revealed: false,
      saving: false,
      typed: '',
      recorder: new speech.Recorder(() => {
        if (route().page === 'review') renderReviewLive();
      }),
    };
  }
  return state.review;
}

function spokenText(review) {
  return review.recorder.transcript || review.typed.trim();
}

function diffHtml(tokens) {
  return tokens.map((t) => `<span class="w-${t.kind}">${esc(t.word)}</span>`)
    .join(' ');
}

function micControls(review) {
  if (review.recorder.isRecording) {
    return `<button class="primary stop" data-action="stop">■ Stop</button>`;
  }
  if (review.revealed) return '';
  return `${speech.canRecognize
    ? '<button class="primary" data-action="record">🎤 말하기</button>' : ''}
    <button data-action="reveal">말하지 않고 정답 보기</button>`;
}

function answerSection(card, review) {
  const expected = card.expected_english ?? '';
  const spoken = spokenText(review);
  const tokens = diff.compare(spoken, expected);
  const suggestion = spoken
    ? diff.suggestedResult(diff.score(tokens)) : null;
  const occurrence = rules.lastOccurrence(card.item_id, state.occurrences);
  const answer = spoken
    ? `<div class="big">${diffHtml(tokens)}</div>
       <div class="legend">초록: 일치 · 주황: 빠진 단어 · 취소선: 다른 단어</div>`
    : `<div class="big"><strong>${esc(expected)}</strong></div>`;
  const ratings = ['INCORRECT', 'PARTIAL', 'CORRECT'].map((result) => `
    <button class="rate ${result === suggestion ? 'suggested' : ''}"
      data-action="rate" data-result="${result}"
      ${review.saving ? 'disabled' : ''}>${RESULT_LABELS[result]}</button>`)
    .join('');
  return `<div class="answer">
    <div class="answer-actions">
      <button data-action="say" data-text="${esc(expected)}">🔊 듣기</button>
      ${speech.canRecognize
        ? '<button data-action="retry">다시 말하기</button>' : ''}
    </div>
    ${block('정답', answer, 'expected')}
    ${occurrence && card.item_type === 'CORRECTION'
      ? block('수업 때 나의 표현', esc(occurrence.original_utterance), 'mine')
      : ''}
    ${occurrence?.explanation_ko
      ? block('해설', esc(occurrence.explanation_ko), 'note small') : ''}
    ${suggestion ? `<p class="hint">제안: ${RESULT_LABELS[suggestion]}.
      다르지만 맞는 문장이면 직접 고르세요.</p>` : ''}
    <div class="ratings">${ratings}
      <button class="rate skip" data-action="rate" data-result="SKIPPED"
        ${review.saving ? 'disabled' : ''}>${RESULT_LABELS.SKIPPED}</button>
    </div></div>`;
}

function reviewBody(card, review) {
  const transcript = review.recorder.transcript;
  return `
    <div class="kind">${card.item_type === 'CORRECTION' ? '교정' : '표현'}</div>
    <h2 class="prompt">${esc(card.korean_prompt)}</h2>
    <p class="muted">영어로 말해 보세요</p>
    <div class="mic">${micControls(review)}</div>
    ${transcript ? `<div class="said"><div class="label">내가 말한 문장</div>
      ${esc(transcript)}</div>` : ''}
    ${!speech.canRecognize || review.recorder.error ? `
      <label class="typed"><span class="label">말한 문장 입력
        (키보드의 🎤로 받아쓰기 가능)</span>
      <textarea data-input="typed" rows="2" autocapitalize="off"
        placeholder="Type or dictate your sentence">${esc(review.typed)}</textarea>
      </label>` : ''}
    ${review.recorder.error ? `<div class="error">${esc(review.recorder.error)}</div>` : ''}
    ${review.revealed ? answerSection(card, review) : ''}`;
}

function reviewPage() {
  const cards = dueCards();
  const card = cards[0];
  if (!card) {
    state.review?.recorder.stop();
    state.review = null;
    return `${header('복습 0')}<main>${messages()}
      <div class="empty"><div class="empty-icon">✅</div>
      <h2>오늘 복습 끝</h2><p>${waitingCount() > 0
        ? `오늘 몫을 다 했어요. 남은 ${waitingCount()}장은
          내일부터 오래된 것부터 나옵니다.`
        : '다음 복습 카드는 예정일에 나타납니다.'}</p>
      </div></main>`;
  }
  const review = reviewState(card);
  return `${header(`복습 ${cards.length}`)}<main>${messages()}
    <div id="review-card">${reviewBody(card, review)}</div></main>`;
}

/** Re-render only the card while recording, keeping the page still. */
function renderReviewLive() {
  const target = document.getElementById('review-card');
  const card = dueCards()[0];
  if (target && card && state.review) {
    target.innerHTML = reviewBody(card, state.review);
  }
}

function settingsPage() {
  const signedIn = auth.isSignedIn();
  const notify = window.Notification;
  return `${header('설정', { back: '#/today' })}<main>${messages()}
    <section><h3>Google Sheets</h3>
      <form data-form="sheet">
        <input name="spreadsheetId" value="${esc(spreadsheetId())}"
          placeholder="스프레드시트 ID" autocapitalize="off"
          autocomplete="off" spellcheck="false">
        <button class="primary" type="submit">저장</button>
      </form>
      <p class="hint">시트 주소 /d/ 와 /edit 사이의 값입니다.</p></section>
    <section><h3>복습</h3>
      <form data-form="limit">
        <label>하루 최대 카드 수
          <input name="limit" type="number" inputmode="numeric" min="0"
            value="${dailyReviewLimit()}"></label>
        <button class="primary" type="submit">저장</button>
      </form>
      <p class="hint">틀렸거나 애매했던 카드 → 오래 밀린 카드 → 처음 보는 카드
        (하루 ${config.newCardsPerDay}장까지) 순으로 뽑습니다. 남은 카드는 다음 날로 넘어가고,
        0이면 제한 없이 모두 보여 줍니다.</p></section>
    <section><h3>Google 계정</h3>
      ${signedIn
        ? '<button class="danger" data-action="sign-out">로그아웃</button>'
        : '<button class="primary" data-action="sign-in">Google로 로그인</button>'}
      ${config.googleClientId ? '' : '<p class="error">js/config.js에 클라이언트 ID가 없습니다.</p>'}
    </section>
    <section><h3>알림</h3>
      <a class="button" href="${calendarLink()}"
        download="learn-english-review.ics">매일 ${config.reviewReminderHour}시 복습 알림을 캘린더에 추가</a>
      ${notify && notify.permission === 'default'
        ? '<button data-action="notify">앱을 열 때 새 수업 알림·아이콘 배지 켜기</button>' : ''}
      <p class="hint">웹앱은 서버 없이 정해진 시각에 푸시를 보낼 수 없어서,
        매일 알림은 iPhone 캘린더 반복 일정으로 받습니다.</p></section>
    <section><h3>듣기 음성</h3>
      <p>${esc(speech.voiceDescription())}</p>
      ${speech.hasNaturalVoice() ? '' : `<p class="hint">더 자연스러운 음성:
        설정 > 손쉬운 사용 > 읽기 및 말하기 > 음성 > 영어 > 미국에서
        Ava 또는 Zoe (프리미엄) 다운로드</p>`}
      ${speech.canRecognize ? '' : `<p class="hint">이 브라우저는 음성 인식을
        지원하지 않아 복습에서 입력란(키보드 받아쓰기)을 씁니다.</p>`}
    </section></main>`;
}

function calendarLink() {
  const start = rules.today().replace(/-/g, '');
  const hour = String(config.reviewReminderHour).padStart(2, '0');
  const url = auth.redirectUri() + '#/review';
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//learn-english//review//KO',
    'BEGIN:VEVENT', `UID:learn-english-daily-review`,
    `DTSTAMP:${start}T000000Z`,
    `DTSTART;TZID=Asia/Seoul:${start}T${hour}0000`,
    `DTEND;TZID=Asia/Seoul:${start}T${hour}1000`,
    'RRULE:FREQ=DAILY', 'SUMMARY:오늘의 복습', `URL:${url}`,
    `DESCRIPTION:${url}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:오늘의 복습',
    'TRIGGER:PT0M', 'END:VALARM', 'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n');
  return `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`;
}

function tabBar(page) {
  const count = dueCards().length;
  return `<nav class="tabbar">
    <a href="#/today" class="${page === 'review' ? '' : 'on'}">
      <span>📖</span>오늘의 학습</a>
    <a href="#/review" class="${page === 'review' ? 'on' : ''}">
      <span>🔁${count ? `<b class="badge">${count}</b>` : ''}</span>복습</a>
  </nav>`;
}

function render() {
  const { page, arg } = route();
  let body;
  if (page === 'review') {
    body = reviewPage();
  } else {
    state.review?.recorder.stop();
    if (page === 'settings') {
      body = settingsPage();
    } else if (arg) {
      body = lessonPage(arg);
    } else {
      body = todayPage();
    }
  }
  app.innerHTML = body + tabBar(page);
}

// --- events ---

async function rate(result) {
  const card = dueCards()[0];
  const review = state.review;
  if (!card || !review) return;
  review.recorder.stop();
  review.saving = true;
  render();
  try {
    await recordReview(card, result);
    state.error = null;
  } catch (error) {
    state.error = error.message;
    review.saving = false;
  }
  render();
  navigator.setAppBadge?.(dueCards().length).catch(() => {});
}

app.addEventListener('click', (event) => {
  const target = event.target.closest('[data-action]');
  if (!target) return;
  const { action } = target.dataset;
  const review = state.review;
  switch (action) {
    case 'reload': reload(); break;
    case 'say': speech.say(target.dataset.text); break;
    case 'dismiss-notice': state.notice = null; render(); break;
    case 'lesson-tab':
      state.lessonTab = target.dataset.tab;
      state.pendingHide = null;
      render();
      break;
    case 'hide-ask': state.pendingHide = target.dataset.id; render(); break;
    case 'hide-cancel': state.pendingHide = null; render(); break;
    case 'hide-confirm':
      state.pendingHide = null;
      hide(target.dataset.id);
      break;
    case 'record': review?.recorder.start(); break;
    case 'stop':
      if (review) {
        review.recorder.stop();
        review.revealed = true;
        render();
      }
      break;
    case 'reveal': if (review) { review.revealed = true; render(); } break;
    case 'retry':
      if (review) {
        review.revealed = false;
        review.recorder.start();
        render();
      }
      break;
    case 'rate': rate(target.dataset.result); break;
    case 'sign-in':
      try {
        auth.signIn();
      } catch (error) {
        state.error = error.message;
        render();
      }
      break;
    case 'sign-out': auth.signOut(); render(); break;
    case 'notify':
      Notification.requestPermission().then(() => render());
      break;
    default: break;
  }
});

app.addEventListener('input', (event) => {
  if (event.target.dataset.input === 'typed' && state.review) {
    state.review.typed = event.target.value;
  }
});

app.addEventListener('submit', (event) => {
  if (event.target.dataset.form === 'limit') {
    event.preventDefault();
    setDailyReviewLimit(new FormData(event.target).get('limit'));
    state.notice = `하루 최대 ${dailyReviewLimit()}장으로 저장했어요.`;
    render();
    return;
  }
  if (event.target.dataset.form !== 'sheet') return;
  event.preventDefault();
  setSpreadsheetId(new FormData(event.target).get('spreadsheetId'));
  location.hash = '#/today';
  reload();
});

window.addEventListener('hashchange', () => {
  state.pendingHide = null;
  render();
  window.scrollTo(0, 0);
});

// Like the iOS app's scenePhase refresh: reload when brought back.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible'
      && Date.now() - state.loadedAt > 60 * 1000) {
    reload();
  } else if (document.visibilityState === 'hidden') {
    state.review?.recorder.stop();
  }
});

if ('speechSynthesis' in window) {
  speechSynthesis.addEventListener?.('voiceschanged', () => {
    if (route().page === 'settings') render();
  });
}

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

state.error = auth.handleRedirect();
render();
reload();

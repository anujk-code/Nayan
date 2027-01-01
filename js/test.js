// js/test.js - NayanPrep Test Series CBT Engine (Dual-Save Test Mode + Practice Mode + Direct URL Lock Check)
const params = new URLSearchParams(window.location.search);
const mode = params.get('mode') === 'practice' ? 'practice' : 'test';
const partNo = parseInt(params.get('part') || '1', 10);
const dbKey = params.get('db') || 'ssc';
const catKey = (params.get('cat') || dbKey).toLowerCase();
const subjectName = (params.get('subject') || '').toLowerCase();
const chapterId = params.get('chapter');
const testTitle = params.get('title') || 'Practice Test';

function resolveExamConfig(cat, sub) {
  if (cat === 'jee') {
    if (sub.includes('chem')) return { questions: 25, minutes: 60, plus: 4, minus: 1 };
    if (sub.includes('phys')) return { questions: 25, minutes: 80, plus: 4, minus: 1 };
    if (sub.includes('math')) return { questions: 25, minutes: 90, plus: 4, minus: 1 };
    return { questions: 25, minutes: 60, plus: 4, minus: 1 };
  }
  if (cat === 'neet') {
    if (sub.includes('bio')) return { questions: 90, minutes: 60, plus: 4, minus: 1 };
    if (sub.includes('chem')) return { questions: 45, minutes: 75, plus: 4, minus: 1 };
    if (sub.includes('phys')) return { questions: 45, minutes: 90, plus: 4, minus: 1 };
    return { questions: 45, minutes: 60, plus: 4, minus: 1 };
  }
  return { questions: 25, minutes: 15, plus: 2, minus: 0.5 };
}

const examCfg = resolveExamConfig(catKey, subjectName);
const posMarks = parseFloat(params.get('pos') || String(examCfg.plus));
const negMarks = parseFloat(params.get('neg') || String(examCfg.minus));
const PART_SIZE = examCfg.questions;
const TEST_DURATION_SEC = examCfg.minutes * 60;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

let currentUser = null;
let questions = [];
let currentIndex = 0;
let lang = 'en';
let answers = {};
let states = {};
let voteStats = {};
let votedSet = new Set();
let remainingSec = TEST_DURATION_SEC;
let timerInterval = null;

function formatTimer(totalSec) {
  const sec = Math.max(0, totalSec);
  const h = Math.floor(sec / 3600);
  const m = String(Math.floor((sec % 3600) / 60)).padStart(2, '0');
  const s = String(sec % 60).padStart(2, '0');
  return h > 0 ? `${String(h).padStart(2, '0')}:${m}:${s}` : `${m}:${s}`;
}

const modeBadge = document.getElementById('modeBadge');
if (mode === 'practice') {
  modeBadge.textContent = 'PRACTICE';
  modeBadge.style.background = '#10b981';
  document.getElementById('pageHeaderTitle').textContent = 'NayanPrep — Practice Mode';
  document.getElementById('testTitle').textContent = testTitle;
  document.getElementById('timer').textContent = 'No Timer';
  document.getElementById('reviewBtn').style.display = 'none';
  document.getElementById('submitBtn').textContent = 'Finish Practice';
  document.getElementById('submitBtn').onclick = () => { window.location.href = 'index.html'; };

  const legend = document.querySelector('.legend');
  if (legend) {
    legend.innerHTML = `
      <span><span class="dot" style="background:#10b981;"></span>Correct</span>
      <span><span class="dot" style="background:#ef4444;"></span>Incorrect</span>
      <span><span class="dot" style="background:#8b5cf6;"></span>Skipped</span>
      <span><span class="dot" style="background:#e2e8f0;"></span>Not Visited</span>
    `;
  }
} else {
  modeBadge.textContent = `TEST • PART ${partNo}`;
  document.getElementById('testTitle').textContent = `${testTitle} — Part ${partNo}`;
  document.getElementById('timer').textContent = formatTimer(TEST_DURATION_SEC);
}
document.getElementById('marksBadge').textContent = `+${posMarks.toFixed(1)} | -${negMarks.toFixed(1)}`;

const PRACTICE_STORAGE_KEY = `nayanprep_practice_${dbKey}_${chapterId}`;
const TEST_REPORTS_KEY = 'nayanprep_test_reports_local';

function loadLocalPractice() {
  try {
    const raw = localStorage.getItem(PRACTICE_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    const now = Date.now();
    const fresh = {};
    Object.keys(parsed).forEach(qId => {
      if (parsed[qId] && (now - (parsed[qId].ts || 0) < THIRTY_DAYS_MS)) {
        fresh[qId] = parsed[qId];
      }
    });
    localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(fresh));
    return fresh;
  } catch {
    return {};
  }
}

function saveLocalPracticeAnswer(qId, ans) {
  const data = loadLocalPractice();
  data[qId] = { ans: ans, ts: Date.now() };
  localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(data));
}

function saveLocalTestReport(reportObj) {
  try {
    const raw = localStorage.getItem(TEST_REPORTS_KEY);
    const list = raw ? JSON.parse(raw) : [];
    list.unshift(reportObj);
    localStorage.setItem(TEST_REPORTS_KEY, JSON.stringify(list));
  } catch (e) {
    console.warn('Local report save failed:', e);
  }
}

function startCountdown() {
  if (mode === 'practice') return;
  updateTimerUI();
  timerInterval = setInterval(() => {
    remainingSec--;
    updateTimerUI();
    if (remainingSec <= 0) {
      clearInterval(timerInterval);
      alert('Time is up! Your test is being submitted automatically.');
      submitTest();
    }
  }, 1000);
}

function updateTimerUI() {
  document.getElementById('timer').textContent = formatTimer(remainingSec);
}

function toggleLang() {
  lang = lang === 'en' ? 'hi' : 'en';
  document.getElementById('langBtn').textContent = lang === 'en' ? 'EN | HI' : 'HI | EN';
  renderQuestion();
}

// Security check: block direct URL access to chapter 3+ for free users
async function verifyChapterAccess(user, sb) {
  try {
    const { data: chRow } = await sb.from('chapters').select('id, subject_id').eq('id', chapterId).maybeSingle();
    if (!chRow) return true;
    const { data: sibs } = await sb.from('chapters').select('id').eq('subject_id', chRow.subject_id).order('id');
    const idx = (sibs || []).findIndex(c => String(c.id) === String(chapterId));
    if (idx < FREE_CHAPTERS_LIMIT) return true;

    const { data: sub } = await getSupabase('ssc')
      .from('subscriptions')
      .select('status, expires_at')
      .eq('user_id', user.id)
      .eq('status', 'active')
      .gt('expires_at', new Date().toISOString())
      .maybeSingle();

    return !!sub;
  } catch {
    return true;
  }
}

async function initTest() {
  const { data: authData } = await getSupabase('ssc').auth.getUser();
  if (!authData || !authData.user) {
    alert('Please login first.');
    window.location.href = 'index.html';
    return;
  }
  currentUser = authData.user;

  if (!chapterId) {
    document.getElementById('qText').textContent = 'Chapter ID is missing. Please open from the home page.';
    return;
  }

  const sb = getSupabase(dbKey);
  const allowed = await verifyChapterAccess(currentUser, sb);
  if (!allowed) {
    alert('This chapter is locked. Please upgrade to NayanPrep Pro (₹29 / ₹49) from the home page.');
    window.location.href = 'index.html';
    return;
  }

  const { data, error } = await sb.from('questions').select('*').eq('chapter_id', chapterId).order('id');

  if (error || !data || data.length === 0) {
    document.getElementById('qText').textContent = 'No questions have been added to this chapter yet.';
    return;
  }

  if (mode === 'test') {
    const startIdx = (partNo - 1) * PART_SIZE;
    questions = data.slice(startIdx, startIdx + PART_SIZE);
    if (questions.length === 0) {
      document.getElementById('qText').textContent = `No questions found in Part ${partNo}.`;
      return;
    }
    startCountdown();
  } else {
    questions = data;
    const saved = loadLocalPractice();
    Object.keys(saved).forEach(qId => {
      answers[qId] = saved[qId].ans;
      states[qId] = 'answered';
    });
  }

  renderPalette();
  renderQuestion();
}

function renderQuestion() {
  const q = questions[currentIndex];
  if (!q) return;

  if (!states[q.id]) states[q.id] = 'visited';

  document.getElementById('qNumber').textContent = `Question No. ${currentIndex + 1} / ${questions.length}`;
  const text = (lang === 'hi' ? (q.q_hi || q.q_en) : (q.q_en || q.q_hi)) || '';
  document.getElementById('qText').textContent = text;

  const imgEl = document.getElementById('qImg');
  if (q.image_url) {
    imgEl.src = q.image_url;
    imgEl.style.display = 'block';
  } else {
    imgEl.style.display = 'none';
  }

  const optContainer = document.getElementById('optionsContainer');
  const numContainer = document.getElementById('numericContainer');
  const practiceSolBox = document.getElementById('practiceSolBox');

  if (q.q_type === 'numerical') {
    optContainer.innerHTML = '';
    numContainer.style.display = 'block';
    document.getElementById('numInput').value = answers[q.id] || '';
    practiceSolBox.style.display = 'none';
  } else {
    numContainer.style.display = 'none';
    const opts = [
      { key: 'A', text: lang === 'hi' ? (q.opt_a_hi || q.opt_a_en) : (q.opt_a_en || q.opt_a_hi) },
      { key: 'B', text: lang === 'hi' ? (q.opt_b_hi || q.opt_b_en) : (q.opt_b_en || q.opt_b_hi) },
      { key: 'C', text: lang === 'hi' ? (q.opt_c_hi || q.opt_c_en) : (q.opt_c_en || q.opt_c_hi) },
      { key: 'D', text: lang === 'hi' ? (q.opt_d_hi || q.opt_d_en) : (q.opt_d_en || q.opt_d_hi) }
    ];

    const userAns = answers[q.id];
    const stats = voteStats[q.id] || null;

    optContainer.innerHTML = opts.map(o => {
      let cls = 'option-btn';
      if (mode === 'practice' && userAns) {
        if (o.key === q.correct_ans) cls += ' practice-correct';
        else if (o.key === userAns && userAns !== q.correct_ans) cls += ' practice-wrong';
      } else if (userAns === o.key) {
        cls += ' selected';
      }
      const pct = stats ? (stats['pct_' + o.key.toLowerCase()] || 0) : null;
      return `
        <button class="${cls}" data-opt="${o.key}" onclick="selectOption('${o.key}')">
          <span class="opt-bar" id="bar-${o.key}" style="width:${mode === 'test' && pct !== null ? pct : 0}%"></span>
          <span class="opt-text">${o.key}. ${o.text || ''}</span>
          <span class="opt-pct" id="pct-${o.key}">${mode === 'test' && pct !== null ? pct + '%' : ''}</span>
        </button>
      `;
    }).join('');

    if (mode === 'practice' && userAns) {
      const isRight = userAns === q.correct_ans;
      const solText = (lang === 'hi' ? (q.sol_hi || q.sol_en) : (q.sol_en || q.sol_hi)) || 'No solution added.';
      practiceSolBox.className = `sol-box ${isRight ? 'correct' : 'wrong'}`;
      practiceSolBox.innerHTML = `
        <strong>${isRight ? 'Correct Answer!' : 'Incorrect Answer!'}</strong> — Correct Option: ${q.correct_ans}
        <div style="margin-top:4px;">${solText}</div>
      `;
      practiceSolBox.style.display = 'block';
    } else {
      practiceSolBox.style.display = 'none';
    }
  }

  renderPalette();
}

async function selectOption(opt) {
  const q = questions[currentIndex];
  answers[q.id] = opt;
  states[q.id] = 'answered';

  if (mode === 'practice') {
    saveLocalPracticeAnswer(q.id, opt);
    renderQuestion();
    return;
  }

  document.querySelectorAll('.option-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.opt === opt);
  });
  renderPalette();

  if (!votedSet.has(q.id)) {
    votedSet.add(q.id);
    const sb = getSupabase(dbKey);
    const { data, error } = await sb.rpc('record_option_vote', { q_id: q.id, opt: opt });
    if (!error && data && data.length > 0) {
      const stats = data[0];
      voteStats[q.id] = stats;
      ['A', 'B', 'C', 'D'].forEach(k => {
        const val = stats['pct_' + k.toLowerCase()] || 0;
        const bar = document.getElementById(`bar-${k}`);
        const pct = document.getElementById(`pct-${k}`);
        if (bar) bar.style.width = val + '%';
        if (pct) pct.textContent = val + '%';
      });
    }
  }
}

function saveNumeric() {
  const q = questions[currentIndex];
  const val = document.getElementById('numInput').value.trim();
  if (val) {
    answers[q.id] = val;
    states[q.id] = 'answered';
    if (mode === 'practice') saveLocalPracticeAnswer(q.id, val);
  } else {
    delete answers[q.id];
    states[q.id] = 'visited';
  }
  renderPalette();
}

function markReview() {
  const q = questions[currentIndex];
  states[q.id] = 'review';
  saveAndNext();
}

function clearResponse() {
  const q = questions[currentIndex];
  delete answers[q.id];
  states[q.id] = 'visited';
  if (mode === 'practice') {
    const saved = loadLocalPractice();
    delete saved[q.id];
    localStorage.setItem(PRACTICE_STORAGE_KEY, JSON.stringify(saved));
  }
  renderQuestion();
}

function saveAndNext() {
  if (currentIndex < questions.length - 1) {
    currentIndex++;
    renderQuestion();
  } else {
    renderPalette();
  }
}

function goToQuestion(idx) {
  currentIndex = idx;
  renderQuestion();
}

function renderPalette() {
  const grid = document.getElementById('paletteGrid');
  grid.innerHTML = questions.map((q, idx) => {
    let cls = 'pal-btn';
    const userAns = answers[q.id];

    if (mode === 'practice') {
      if (userAns) {
        const rightAns = q.q_type === 'numerical' ? q.numeric_ans : q.correct_ans;
        const isCorrect = String(userAns).trim().toLowerCase() === String(rightAns).trim().toLowerCase();
        cls += isCorrect ? ' answered' : ' not-answered';
      } else if (states[q.id] === 'visited') {
        cls += ' review';
      }
    } else {
      if (states[q.id] === 'answered') cls += ' answered';
      else if (states[q.id] === 'review') cls += ' review';
      else if (states[q.id] === 'visited') cls += ' not-answered';
    }

    if (idx === currentIndex) cls += ' current';
    return `<button class="${cls}" onclick="goToQuestion(${idx})">${idx + 1}</button>`;
  }).join('');
}

async function submitTest() {
  clearInterval(timerInterval);
  const elapsedSec = TEST_DURATION_SEC - remainingSec;
  const timeTaken = formatTimer(elapsedSec);

  let correct = 0, wrong = 0, skipped = 0, score = 0;
  let solHtml = '';
  const detailedAnswers = [];

  questions.forEach((q, idx) => {
    const userAns = answers[q.id];
    const rightAns = q.q_type === 'numerical' ? q.numeric_ans : q.correct_ans;
    let status = 'Skipped';
    if (!userAns) {
      skipped++;
    } else if (String(userAns).trim().toLowerCase() === String(rightAns).trim().toLowerCase()) {
      correct++;
      score += posMarks;
      status = 'Correct';
    } else {
      wrong++;
      score -= negMarks;
      status = 'Wrong';
    }

    let boxClass = status.toLowerCase();
    if (states[q.id] === 'review') {
      boxClass = 'review';
      status += ' • Marked Review';
    }

    detailedAnswers.push({ q_id: q.id, userAns: userAns || null, rightAns: rightAns || null, status });
    const solText = (lang === 'hi' ? (q.sol_hi || q.sol_en) : (q.sol_en || q.sol_hi)) || 'No solution added.';
    solHtml += `
      <div class="sol-box ${boxClass}">
        <strong>Q${idx + 1} (${status})</strong> — Your Ans: ${userAns || '-'} | Correct: ${rightAns || '-'}
        <div style="margin-top:4px;">${solText}</div>
      </div>
    `;
  });

  const totalMarks = questions.length * posMarks;
  const accuracy = (correct + wrong) > 0 ? parseFloat(((correct / (correct + wrong)) * 100).toFixed(1)) : 0;

  const reportObj = {
    user_id: currentUser ? currentUser.id : null,
    user_email: currentUser ? currentUser.email : null,
    db_key: dbKey,
    chapter_id: parseInt(chapterId, 10),
    chapter_title: testTitle,
    part_no: partNo,
    score: parseFloat(score.toFixed(2)),
    total_marks: parseFloat(totalMarks.toFixed(2)),
    correct_count: correct,
    wrong_count: wrong,
    skipped_count: skipped,
    accuracy: accuracy,
    time_taken: timeTaken,
    created_at: new Date().toISOString()
  };

  saveLocalTestReport({ ...reportObj, details: detailedAnswers });

  const saveStatus = document.getElementById('saveStatus');
  saveStatus.textContent = 'Saving report to device & server...';

  try {
    const sb = getSupabase(dbKey);
    const { error } = await sb.from('test_reports').insert(reportObj);
    if (error) {
      saveStatus.style.color = '#b45309';
      saveStatus.textContent = 'Saved on this device! (Server note: ' + error.message + ')';
    } else {
      saveStatus.style.color = '#047857';
      saveStatus.textContent = 'Report saved on both this device and the Supabase server!';
    }
  } catch (e) {
    saveStatus.style.color = '#b45309';
    saveStatus.textContent = 'Saved on this device (local backup).';
  }

  document.getElementById('questionCard').style.display = 'none';
  document.getElementById('paletteCard').style.display = 'none';
  document.getElementById('resultCard').style.display = 'block';
  document.getElementById('resultSummary').innerHTML = `
    <p><strong>Score:</strong> ${score.toFixed(2)} / ${totalMarks.toFixed(2)}</p>
    <p><strong>Correct:</strong> ${correct} | <strong>Wrong:</strong> ${wrong} | <strong>Skipped:</strong> ${skipped}</p>
    <p><strong>Accuracy:</strong> ${accuracy.toFixed(1)}% | <strong>Time:</strong> ${timeTaken}</p>
  `;
  document.getElementById('solutionsList').innerHTML = solHtml;
}

initTest();

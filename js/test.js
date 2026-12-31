// js/test.js - CBT Engine with Login Lock, Live Option Percentages & Color-coded Results
const params = new URLSearchParams(window.location.search);
const dbKey = params.get('db') || 'ssc';
const chapterId = params.get('chapter');
const testTitle = params.get('title') || 'Practice Test';
const posMarks = parseFloat(params.get('pos') || '2');
const negMarks = parseFloat(params.get('neg') || '0.5');

let questions = [];
let currentIndex = 0;
let lang = 'en'; // 'en' or 'hi'
let answers = {}; // { qId: 'A' / '12.5' }
let states = {};  // { qId: 'visited' | 'answered' | 'review' }
let voteStats = {}; // { qId: { pct_a, pct_b, pct_c, pct_d } }
let votedSet = new Set();
let secondsElapsed = 0;
let timerInterval = null;

document.getElementById('testTitle').textContent = testTitle;
document.getElementById('marksBadge').textContent = `+${posMarks.toFixed(1)} | -${negMarks.toFixed(1)}`;

function startTimer() {
  timerInterval = setInterval(() => {
    secondsElapsed++;
    const m = String(Math.floor(secondsElapsed / 60)).padStart(2, '0');
    const s = String(secondsElapsed % 60).padStart(2, '0');
    document.getElementById('timer').textContent = `${m}:${s}`;
  }, 1000);
}

function toggleLang() {
  lang = lang === 'en' ? 'hi' : 'en';
  document.getElementById('langBtn').textContent = lang === 'en' ? 'EN | हि' : 'हि | EN';
  renderQuestion();
}

async function initTest() {
  // Login check: bina login kiye direct link se test nahi khulega
  const { data: authData } = await getSupabase('ssc').auth.getUser();
  if (!authData || !authData.user) {
    alert('Please login first to start the test!');
    window.location.href = 'index.html';
    return;
  }

  if (!chapterId) {
    document.getElementById('qText').textContent = 'Chapter ID missing! Home page se test start karein.';
    return;
  }

  const sb = getSupabase(dbKey);
  const { data, error } = await sb.from('questions').select('*').eq('chapter_id', chapterId).order('id');

  if (error || !data || data.length === 0) {
    document.getElementById('qText').textContent = 'Is chapter mein abhi koi question nahi hai.';
    return;
  }

  questions = data;
  startTimer();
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

  if (q.q_type === 'numerical') {
    optContainer.innerHTML = '';
    numContainer.style.display = 'block';
    document.getElementById('numInput').value = answers[q.id] || '';
  } else {
    numContainer.style.display = 'none';
    const opts = [
      { key: 'A', text: lang === 'hi' ? (q.opt_a_hi || q.opt_a_en) : (q.opt_a_en || q.opt_a_hi) },
      { key: 'B', text: lang === 'hi' ? (q.opt_b_hi || q.opt_b_en) : (q.opt_b_en || q.opt_b_hi) },
      { key: 'C', text: lang === 'hi' ? (q.opt_c_hi || q.opt_c_en) : (q.opt_c_en || q.opt_c_hi) },
      { key: 'D', text: lang === 'hi' ? (q.opt_d_hi || q.opt_d_en) : (q.opt_d_en || q.opt_d_hi) }
    ];

    const stats = voteStats[q.id] || null;
    optContainer.innerHTML = opts.map(o => {
      const selected = answers[q.id] === o.key ? 'selected' : '';
      const pct = stats ? (stats['pct_' + o.key.toLowerCase()] || 0) : null;
      return `
        <button class="option-btn ${selected}" data-opt="${o.key}" onclick="selectOption('${o.key}')">
          <span class="opt-bar" id="bar-${o.key}" style="width:${pct !== null ? pct : 0}%"></span>
          <span class="opt-text">${o.key}. ${o.text || ''}</span>
          <span class="opt-pct" id="pct-${o.key}">${pct !== null ? pct + '%' : ''}</span>
        </button>
      `;
    }).join('');
  }

  renderPalette();
}

async function selectOption(opt) {
  const q = questions[currentIndex];
  answers[q.id] = opt;
  states[q.id] = 'answered';

  document.querySelectorAll('.option-btn').forEach(btn => {
    btn.classList.toggle('selected', btn.dataset.opt === opt);
  });
  renderPalette();

  // Record live option percentage vote once per question
  if (!votedSet.has(q.id)) {
    votedSet.add(q.id);
    const sb = getSupabase(dbKey);
    const { data, error } = await sb.rpc('record_option_vote', {
      q_id: q.id,
      opt: opt
    });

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
    if (states[q.id] === 'answered') cls += ' answered';
    else if (states[q.id] === 'review') cls += ' review';
    else if (states[q.id] === 'visited') cls += ' not-answered';
    if (idx === currentIndex) cls += ' current';
    return `<button class="${cls}" onclick="goToQuestion(${idx})">${idx + 1}</button>`;
  }).join('');
}

function submitTest() {
  clearInterval(timerInterval);
  let correct = 0;
  let wrong = 0;
  let skipped = 0;
  let score = 0;

  let solHtml = '';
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

    let boxClass = status.toLowerCase(); // 'correct', 'wrong', ya 'skipped'
    if (states[q.id] === 'review') {
      boxClass = 'review';
      status += ' • Marked Review';
    }

    const solText = (lang === 'hi' ? (q.sol_hi || q.sol_en) : (q.sol_en || q.sol_hi)) || 'No solution added.';
    solHtml += `
      <div class="sol-box ${boxClass}">
        <strong>Q${idx + 1} (${status})</strong> — Your Ans: ${userAns || '-'} | Correct: ${rightAns || '-'}
        <div style="margin-top:4px;">${solText}</div>
      </div>
    `;
  });

  const accuracy = (correct + wrong) > 0 ? ((correct / (correct + wrong)) * 100).toFixed(1) : '0.0';

  document.getElementById('questionCard').style.display = 'none';
  document.getElementById('paletteCard').style.display = 'none';
  document.getElementById('resultCard').style.display = 'block';
  document.getElementById('resultSummary').


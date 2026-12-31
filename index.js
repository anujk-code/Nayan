// js/index.js - Home Portal Logic
let currentDB = 'ssc';

function switchDB(dbKey) {
  currentDB = dbKey;
  document.getElementById('tab-ssc').classList.toggle('active', dbKey === 'ssc');
  document.getElementById('tab-jeeneet').classList.toggle('active', dbKey === 'jeeneet');
  loadExams();
}

async function loadExams() {
  const statusMsg = document.getElementById('statusMsg');
  statusMsg.textContent = 'Loading exams...';
  const sb = getSupabase(currentDB);
  const { data, error } = await sb.from('exams').select('*').order('id');

  if (error) {
    statusMsg.textContent = 'Error: ' + error.message;
    return;
  }

  statusMsg.textContent = '';
  const sel = document.getElementById('examSelect');
  sel.innerHTML = (data || []).map(e =>
    `<option value="${e.id}" data-pos="${e.correct_marks}" data-neg="${e.negative_marks}">${e.name} (+${e.correct_marks} / -${e.negative_marks})</option>`
  ).join('');
  loadSubjects();
}

async function loadSubjects() {
  const examId = document.getElementById('examSelect').value;
  const sel = document.getElementById('subjectSelect');
  if (!examId) {
    sel.innerHTML = '';
    return;
  }
  const sb = getSupabase(currentDB);
  const { data } = await sb.from('subjects').select('*').eq('exam_id', examId).order('id');
  if (!data || data.length === 0) {
    sel.innerHTML = '<option value="">No subjects yet</option>';
    document.getElementById('chapterList').innerHTML = '<p style="color:#64748b;font-size:14px;">Admin Panel se pehle Subject aur Chapter add karein.</p>';
    return;
  }
  sel.innerHTML = data.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  loadChapters();
}

async function loadChapters() {
  const subId = document.getElementById('subjectSelect').value;
  const listEl = document.getElementById('chapterList');
  if (!subId) {
    listEl.innerHTML = '<p style="color:#64748b;font-size:14px;">Koi subject select nahi hai.</p>';
    return;
  }

  const sb = getSupabase(currentDB);
  const { data } = await sb.from('chapters').select('*').eq('subject_id', subId).order('id');

  if (!data || data.length === 0) {
    listEl.innerHTML = '<p style="color:#64748b;font-size:14px;">Is subject mein abhi koi chapter nahi hai.</p>';
    return;
  }

  const examSel = document.getElementById('examSelect');
  const selectedOpt = examSel.options[examSel.selectedIndex];
  const pos = selectedOpt ? selectedOpt.dataset.pos : 2;
  const neg = selectedOpt ? selectedOpt.dataset.neg : 0.5;

  listEl.innerHTML = data.map(c => `
    <div class="chapter-item">
      <div>
        <strong>${c.name}</strong>
        <div style="font-size:12px;color:#64748b;">+${pos} / -${neg} marking</div>
      </div>
      <a class="btn btn-primary" href="test.html?db=${currentDB}&chapter=${c.id}&title=${encodeURIComponent(c.name)}&pos=${pos}&neg=${neg}">Start Test</a>
    </div>
  `).join('');
}

loadExams();

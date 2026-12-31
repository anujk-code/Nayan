// js/index.js - 3-Box Category -> Exam Room -> Subject -> Chapter Flow + Auth Lock
let currentCategory = 'ssc'; // 'ssc', 'jee', 'neet'
let currentDB = 'ssc';       // 'ssc' or 'jeeneet'
let selectedExam = null;

function selectCategory(cat) {
  currentCategory = cat;
  currentDB = cat === 'ssc' ? 'ssc' : 'jeeneet';

  ['ssc', 'jee', 'neet'].forEach(c => {
    const el = document.getElementById(`cat-${c}`);
    if (el) el.classList.toggle('active', c === cat);
  });

  document.getElementById('subjectCard').style.display = 'none';
  document.getElementById('chapterCard').style.display = 'none';
  loadExamRooms();
}

async function loadExamRooms() {
  const statusMsg = document.getElementById('statusMsg');
  const roomEl = document.getElementById('examRooms');
  statusMsg.textContent = 'Loading exams...';
  roomEl.innerHTML = '';

  const sb = getSupabase(currentDB);
  const { data, error } = await sb.from('exams').select('*').order('id');

  if (error) {
    statusMsg.textContent = 'Error: ' + error.message;
    return;
  }

  // Filter JEE vs NEET inside jeeneet-test-db
  let filtered = data || [];
  if (currentCategory === 'jee') {
    filtered = filtered.filter(e => e.name.toLowerCase().includes('jee'));
  } else if (currentCategory === 'neet') {
    filtered = filtered.filter(e => e.name.toLowerCase().includes('neet'));
  }

  statusMsg.textContent = '';
  if (filtered.length === 0) {
    roomEl.innerHTML = '<p style="color:#64748b;font-size:14px;">No exams added yet.</p>';
    return;
  }

  roomEl.innerHTML = filtered.map(e => `
    <button class="pill-btn" id="exam-${e.id}" onclick='openExamRoom(${JSON.stringify(e)})'>
      ${e.name}
      <div style="font-size:11px;font-weight:500;opacity:0.85;">+${e.correct_marks} / -${e.negative_marks}</div>
    </button>
  `).join('');
}

async function openExamRoom(exam) {
  selectedExam = exam;
  document.querySelectorAll('#examRooms .pill-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`exam-${exam.id}`);
  if (btn) btn.classList.add('active');

  document.getElementById('chapterCard').style.display = 'none';
  const subCard = document.getElementById('subjectCard');
  const subGrid = document.getElementById('subjectGrid');
  subCard.style.display = 'block';
  subGrid.innerHTML = '<p style="color:#64748b;font-size:14px;">Loading subjects...</p>';

  const sb = getSupabase(currentDB);
  const { data } = await sb.from('subjects').select('*').eq('exam_id', exam.id).order('id');

  if (!data || data.length === 0) {
    subGrid.innerHTML = '<p style="color:#64748b;font-size:14px;">Is exam mein abhi koi subject nahi hai.</p>';
    return;
  }

  subGrid.innerHTML = data.map(s => `
    <button class="pill-btn" id="sub-${s.id}" onclick="openSubject(${s.id}, '${s.name.replace(/'/g, "\\'")}')">
      ${s.name}
    </button>
  `).join('');
}

async function openSubject(subId, subName) {
  document.querySelectorAll('#subjectGrid .pill-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`sub-${subId}`);
  if (btn) btn.classList.add('active');

  const chCard = document.getElementById('chapterCard');
  const chList = document.getElementById('chapterList');
  document.getElementById('chapterHeading').textContent = `${subName} — Chapter-wise Tests`;
  chCard.style.display = 'block';
  chList.innerHTML = '<p style="color:#64748b;font-size:14px;">Loading chapters...</p>';

  const sb = getSupabase(currentDB);
  const { data } = await sb.from('chapters').select('*').eq('subject_id', subId).order('id');

  if (!data || data.length === 0) {
    chList.innerHTML = '<p style="color:#64748b;font-size:14px;">Is subject mein abhi koi chapter nahi hai.</p>';
    return;
  }

  const pos = selectedExam ? selectedExam.correct_marks : 2;
  const neg = selectedExam ? selectedExam.negative_marks : 0.5;

  chList.innerHTML = data.map(c => `
    <div class="chapter-item">
      <div>
        <strong>${c.name}</strong>
        <div style="font-size:12px;color:#64748b;">+${pos} / -${neg} marking</div>
      </div>
      <a class="btn btn-primary" href="test.html?db=${currentDB}&chapter=${c.id}&title=${encodeURIComponent(c.name)}&pos=${pos}&neg=${neg}">Start Test</a>
    </div>
  `).join('');
}

// --- Auth Modal & Login Lock (Using ssc-test-db Supabase Auth) ---
function openAuthModal() {
  document.getElementById('authModal').style.display = 'flex';
  document.getElementById('authMsg').textContent = '';
}

function closeAuthModal() {
  document.getElementById('authModal').style.display = 'none';
}

async function handleSignup() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value.trim();
  const msg = document.getElementById('authMsg');
  msg.textContent = 'Creating account...';

  const { error } = await getSupabase('ssc').auth.signUp({ email, password });
  if (error) {
    msg.textContent = error.message;
    return;
  }
  msg.textContent = 'Signup successful! Ab Login karein (ya email verify karein).';
}

async function handleLogin() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value.trim();
  const msg = document.getElementById('authMsg');
  msg.textContent = 'Logging in...';

  const { data, error } = await getSupabase('ssc').auth.signInWithPassword({ email, password });
  if (error) {
    msg.textContent = error.message;
    return;
  }
  closeAuthModal();
  renderAuthUser(data.user);
  document.querySelector('main.container').style.display = 'block';
  selectCategory('ssc');
}

async function handleLogout() {
  await getSupabase('ssc').auth.signOut();
  document.getElementById('authArea').innerHTML =
    `<button class="btn btn-primary" style="padding:7px 14px;font-size:13px;" onclick="openAuthModal()">Sign Up / Login</button>`;
  document.querySelector('main.container').style.display = 'none';
  openAuthModal();
}

function renderAuthUser(user) {
  if (!user) return;
  const shortName = user.email ? user.email.split('@')[0] : 'Student';
  document.getElementById('authArea').innerHTML = `
    <span style="font-size:13px;margin-right:8px;">Hi, ${shortName}</span>
    <button class="btn btn-light" style="padding:6px 10px;font-size:12px;" onclick="handleLogout()">Logout</button>
  `;
}

async function checkSession() {
  const { data } = await getSupabase('ssc').auth.getUser();
  if (data && data.user) {
    renderAuthUser(data.user);
    closeAuthModal();
    document.querySelector('main.container').style.display = 'block';
    selectCategory('ssc');
  } else {
    document.querySelector('main.container').style.display = 'none';
    openAuthModal();
  }
}

// Init
checkSession();



// js/index.js - Category -> Exam Room -> Subject -> Chapter (Test Mode Parts + Practice Mode) + Dual Auth
let currentCategory = 'ssc'; // 'ssc', 'jee', 'neet'
let currentDB = 'ssc';       // 'ssc' or 'jeeneet'
let selectedExam = null;
let selectedSubjectName = '';

// Auth State
let authMethod = 'password';
let passMode = 'login';
let pendingEmail = '';

// Exam-specific question limits and maximum durations (in minutes)
function getExamTiming(category, subjectName) {
  const cat = (category || 'ssc').toLowerCase();
  const sub = (subjectName || '').toLowerCase();

  if (cat === 'jee') {
    if (sub.includes('chem')) return { partSize: 25, minutes: 60, pos: 4, neg: 1 };
    if (sub.includes('phys')) return { partSize: 25, minutes: 80, pos: 4, neg: 1 };
    if (sub.includes('math')) return { partSize: 25, minutes: 90, pos: 4, neg: 1 };
    return { partSize: 25, minutes: 60, pos: 4, neg: 1 };
  }

  if (cat === 'neet') {
    if (sub.includes('bio')) return { partSize: 90, minutes: 60, pos: 4, neg: 1 };
    if (sub.includes('chem')) return { partSize: 45, minutes: 75, pos: 4, neg: 1 };
    if (sub.includes('phys')) return { partSize: 45, minutes: 90, pos: 4, neg: 1 };
    return { partSize: 45, minutes: 60, pos: 4, neg: 1 };
  }

  return { partSize: 25, minutes: 15, pos: 2, neg: 0.5 };
}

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
    subGrid.innerHTML = '<p style="color:#64748b;font-size:14px;">No subjects have been added to this exam yet.</p>';
    return;
  }

  subGrid.innerHTML = data.map(s => `
    <button class="pill-btn" id="sub-${s.id}" onclick="openSubject(${s.id}, '${s.name.replace(/'/g, "\\'")}')">
      ${s.name}
    </button>
  `).join('');
}

async function openSubject(subId, subName) {
  selectedSubjectName = subName;
  document.querySelectorAll('#subjectGrid .pill-btn').forEach(b => b.classList.remove('active'));
  const btn = document.getElementById(`sub-${subId}`);
  if (btn) btn.classList.add('active');

  const chCard = document.getElementById('chapterCard');
  const chList = document.getElementById('chapterList');
  document.getElementById('chapterHeading').textContent = `${subName} — Chapters`;
  chCard.style.display = 'block';
  chList.innerHTML = '<p style="color:#64748b;font-size:14px;">Loading chapters...</p>';

  const sb = getSupabase(currentDB);
  const { data } = await sb.from('chapters').select('*').eq('subject_id', subId).order('id');

  if (!data || data.length === 0) {
    chList.innerHTML = '<p style="color:#64748b;font-size:14px;">No chapters have been added to this subject yet.</p>';
    return;
  }

  const timing = getExamTiming(currentCategory, subName);
  const pos = selectedExam ? selectedExam.correct_marks : timing.pos;
  const neg = selectedExam ? selectedExam.negative_marks : timing.neg;
  const safeSub = encodeURIComponent(subName);

  chList.innerHTML = data.map(c => {
    const safeTitle = encodeURIComponent(c.name);
    return `
      <div class="chapter-item">
        <div>
          <strong>${c.name}</strong>
          <div style="font-size:12px;color:#64748b;">+${pos} / -${neg} marking</div>
        </div>
        <div class="chapter-actions">
          <button class="btn btn-primary" onclick="loadParts(${c.id}, '${c.name.replace(/'/g, "\\'")}', ${pos}, ${neg})">Test Mode (${timing.partSize}Q / ${timing.minutes}m)</button>
          <a class="btn btn-success" href="test.html?mode=practice&db=${currentDB}&cat=${currentCategory}&subject=${safeSub}&chapter=${c.id}&title=${safeTitle}&pos=${pos}&neg=${neg}">Practice Mode</a>
        </div>
        <div class="parts-row" id="parts-${c.id}" style="display:none;"></div>
      </div>
    `;
  }).join('');
}

async function loadParts(chapterId, chapterName, pos, neg) {
  const box = document.getElementById(`parts-${chapterId}`);
  if (box.style.display === 'flex') {
    box.style.display = 'none';
    return;
  }
  box.style.display = 'flex';
  box.innerHTML = '<span style="font-size:13px;color:#64748b;">Loading parts...</span>';

  const sb = getSupabase(currentDB);
  const { count, error } = await sb
    .from('questions')
    .select('id', { count: 'exact', head: true })
    .eq('chapter_id', chapterId);

  if (error || !count) {
    box.innerHTML = '<span style="font-size:13px;color:#b45309;">No questions have been added to this chapter yet.</span>';
    return;
  }

  const timing = getExamTiming(currentCategory, selectedSubjectName);
  const totalParts = Math.ceil(count / timing.partSize);
  const safeTitle = encodeURIComponent(chapterName);
  const safeSub = encodeURIComponent(selectedSubjectName);
  let html = '';
  for (let p = 1; p <= totalParts; p++) {
    const startQ = (p - 1) * timing.partSize + 1;
    const endQ = Math.min(p * timing.partSize, count);
    html += `
      <a class="btn btn-light" style="border:1px solid #cbd5e1;" href="test.html?mode=test&part=${p}&db=${currentDB}&cat=${currentCategory}&subject=${safeSub}&chapter=${chapterId}&title=${safeTitle}&pos=${pos}&neg=${neg}">
        Part ${p} (Q${startQ}–Q${endQ} • ${timing.minutes} min)
      </a>
    `;
  }
  box.innerHTML = html;
}

// --- Dual Auth Modal: Password OR Email OTP ---
function setAuthMethod(method) {
  authMethod = method;
  const isPass = method === 'password';

  document.getElementById('tab-pass').classList.toggle('active', isPass);
  document.getElementById('tab-otp').classList.toggle('active', !isPass);
  document.getElementById('passwordSection').style.display = isPass ? 'block' : 'none';
  document.getElementById('otpSection').style.display = isPass ? 'none' : 'block';
  document.getElementById('emailGroup').style.display = 'block';
  document.getElementById('authMsg').textContent = '';

  if (isPass) {
    document.getElementById('nameGroup').style.display = passMode === 'signup' ? 'block' : 'none';
    document.getElementById('authTitle').textContent = passMode === 'signup' ? 'Create Account' : 'Login with Password';
  } else {
    document.getElementById('nameGroup').style.display = 'block';
    document.getElementById('authTitle').textContent = 'Login / Sign Up (OTP)';
    resetOtpForm();
  }
}

function togglePassMode() {
  passMode = passMode === 'login' ? 'signup' : 'login';
  const isSignup = passMode === 'signup';
  document.getElementById('nameGroup').style.display = isSignup ? 'block' : 'none';
  document.getElementById('authTitle').textContent = isSignup ? 'Create Account' : 'Login with Password';
  const btn = document.getElementById('passSubmitBtn');
  btn.textContent = isSignup ? 'Create Account' : 'Login with Password';
  btn.className = isSignup ? 'btn btn-success btn-block' : 'btn btn-primary btn-block';
  document.getElementById('passToggleText').innerHTML = isSignup
    ? `Already have an account? <button type="button" onclick="togglePassMode()">Login</button>`
    : `New user? <button type="button" onclick="togglePassMode()">Create Account</button>`;
  document.getElementById('authMsg').textContent = '';
}

function openAuthModal() {
  document.getElementById('authModal').style.display = 'flex';
  passMode = 'login';
  setAuthMethod('password');
}

function closeAuthModal() {
  document.getElementById('authModal').style.display = 'none';
}

function resetOtpForm() {
  document.getElementById('emailGroup').style.display = 'block';
  document.getElementById('nameGroup').style.display = 'block';
  document.getElementById('otpStep1').style.display = 'block';
  document.getElementById('otpStep2').style.display = 'none';
  document.getElementById('authMsg').textContent = '';
}

async function submitPasswordAuth() {
  const email = document.getElementById('authEmail').value.trim();
  const password = document.getElementById('authPassword').value.trim();
  const fullName = document.getElementById('authName').value.trim();
  const msg = document.getElementById('authMsg');

  if (!email || password.length < 6) {
    msg.textContent = 'Please enter a valid email and a password of at least 6 characters.';
    return;
  }

  if (passMode === 'signup') {
    if (!fullName) { msg.textContent = 'Please enter your full name.'; return; }
    msg.textContent = 'Creating account...';
    const { data, error } = await getSupabase('ssc').auth.signUp({
      email,
      password,
      options: { data: { full_name: fullName } }
    });
    if (error) { msg.textContent = 'Error: ' + error.message; return; }
    if (data && data.session) {
      closeAuthModal();
      renderAuthUser(data.user);
      document.querySelector('main.container').style.display = 'block';
      selectCategory('ssc');
    } else {
      msg.textContent = 'Account created! Please verify your email or log in.';
    }
  } else {
    msg.textContent = 'Logging in...';
    const { data, error } = await getSupabase('ssc').auth.signInWithPassword({ email, password });
    if (error) { msg.textContent = 'Error: ' + error.message; return; }
    closeAuthModal();
    renderAuthUser(data.user);
    document.querySelector('main.container').style.display = 'block';
    selectCategory('ssc');
  }
}

async function sendEmailOtp() {
  const fullName = document.getElementById('authName').value.trim();
  const email = document.getElementById('authEmail').value.trim();
  const msg = document.getElementById('authMsg');

  if (!email) {
    msg.textContent = 'Please enter a valid email address.';
    return;
  }

  pendingEmail = email;
  msg.textContent = 'Sending OTP...';

  const { error } = await getSupabase('ssc').auth.signInWithOtp({
    email: email,
    options: {
      shouldCreateUser: true,
      data: fullName ? { full_name: fullName } : undefined
    }
  });

  if (error) {
    msg.textContent = 'Error: ' + error.message;
    return;
  }

  document.getElementById('sentEmailText').textContent = email;
  document.getElementById('emailGroup').style.display = 'none';
  document.getElementById('nameGroup').style.display = 'none';
  document.getElementById('otpStep1').style.display = 'none';
  document.getElementById('otpStep2').style.display = 'block';
  msg.textContent = 'OTP sent! Please check your email inbox (or spam folder).';
}

async function verifyEmailOtp() {
  const token = document.getElementById('authOtp').value.trim();
  const msg = document.getElementById('authMsg');

  if (!token || token.length < 6) {
    msg.textContent = 'Please enter the 6-digit OTP.';
    return;
  }

  msg.textContent = 'Verifying OTP...';

  const { data, error } = await getSupabase('ssc').auth.verifyOtp({
    email: pendingEmail,
    token: token,
    type: 'email'
  });

  if (error) {
    msg.textContent = 'Invalid or expired OTP: ' + error.message;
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
  const fullName = user.user_metadata && user.user_metadata.full_name;
  const displayName = fullName || (user.email ? user.email.split('@')[0] : 'Student');
  document.getElementById('authArea').innerHTML = `
    <span style="font-size:13px;margin-right:8px;">Hi, ${displayName}</span>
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

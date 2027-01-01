// js/admin.js - NayanPrep Admin Uploader + UPI Payment Requests & Pro Subscriptions Manager
const statusEl = document.getElementById('status');
const getDB = () => getSupabase(document.getElementById('dbSelect').value);
let allSubscriptions = [];

function switchAdminTab(tab) {
  const isQ = tab === 'questions';
  document.getElementById('adminTab-questions').classList.toggle('active', isQ);
  document.getElementById('adminTab-subs').classList.toggle('active', !isQ);
  document.getElementById('sectionQuestions').style.display = isQ ? 'block' : 'none';
  document.getElementById('sectionSubs').style.display = isQ ? 'none' : 'block';
  if (!isQ) {
    loadPaymentRequests();
    loadSubscriptions();
  }
}

function toggleType() {
  const isMcq = document.getElementById('qType').value === 'mcq';
  document.getElementById('mcqBox').style.display = isMcq ? 'block' : 'none';
  document.getElementById('numBox').style.display = isMcq ? 'none' : 'block';
}

async function loadExams() {
  const sb = getDB();
  const { data, error } = await sb.from('exams').select('*').order('id');
  if (error) { statusEl.textContent = 'Error: ' + error.message; return; }
  const sel = document.getElementById('examSelect');
  sel.innerHTML = (data || []).map(e => `<option value="${e.id}">${e.name}</option>`).join('');
  loadSubjects();
}

async function loadSubjects() {
  const examId = document.getElementById('examSelect').value;
  if (!examId) return;
  const sb = getDB();
  const { data } = await sb.from('subjects').select('*').eq('exam_id', examId).order('id');
  const sel = document.getElementById('subjectSelect');
  sel.innerHTML = (data || []).map(s => `<option value="${s.id}">${s.name}</option>`).join('');
  loadChapters();
}

async function loadChapters() {
  const subId = document.getElementById('subjectSelect').value;
  const sel = document.getElementById('chapterSelect');
  if (!subId) { sel.innerHTML = ''; return; }
  const sb = getDB();
  const { data } = await sb.from('chapters').select('*').eq('subject_id', subId).order('id');
  sel.innerHTML = (data || []).map(c => `<option value="${c.id}">${c.name}</option>`).join('');
}

async function addSubject() {
  const examId = document.getElementById('examSelect').value;
  const name = document.getElementById('newSubjectName').value.trim();
  if (!examId || !name) return;
  const { error } = await getDB().from('subjects').insert({ exam_id: examId, name });
  if (error) { statusEl.textContent = 'Error: ' + error.message; return; }
  document.getElementById('newSubjectName').value = '';
  loadSubjects();
}

async function addChapter() {
  const subId = document.getElementById('subjectSelect').value;
  const name = document.getElementById('newChapterName').value.trim();
  if (!subId || !name) return;
  const { error } = await getDB().from('chapters').insert({ subject_id: subId, name });
  if (error) { statusEl.textContent = 'Error: ' + error.message; return; }
  document.getElementById('newChapterName').value = '';
  loadChapters();
}

async function saveQuestion() {
  const chapterId = document.getElementById('chapterSelect').value;
  if (!chapterId) { statusEl.textContent = 'Please select or add a chapter first.'; return; }

  const sb = getDB();
  let imageUrl = null;
  const file = document.getElementById('qImage').files[0];
  statusEl.textContent = 'Saving...';

  if (file) {
    const ext = file.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error: upErr } = await sb.storage.from(IMAGE_BUCKET).upload(fileName, file);
    if (upErr) { statusEl.textContent = 'Image Upload Error: ' + upErr.message; return; }
    const { data: pubData } = sb.storage.from(IMAGE_BUCKET).getPublicUrl(fileName);
    imageUrl = pubData.publicUrl;
  }

  const qType = document.getElementById('qType').value;
  const payload = {
    chapter_id: chapterId,
    q_type: qType,
    difficulty: document.getElementById('difficulty').value,
    q_en: document.getElementById('qEn').value.trim() || null,
    q_hi: document.getElementById('qHi').value.trim() || null,
    image_url: imageUrl,
    opt_a_en: document.getElementById('optAEn').value.trim() || null,
    opt_a_hi: document.getElementById('optAHi').value.trim() || null,
    opt_b_en: document.getElementById('optBEn').value.trim() || null,
    opt_b_hi: document.getElementById('optBHi').value.trim() || null,
    opt_c_en: document.getElementById('optCEn').value.trim() || null,
    opt_c_hi: document.getElementById('optCHi').value.trim() || null,
    opt_d_en: document.getElementById('optDEn').value.trim() || null,
    opt_d_hi: document.getElementById('optDHi').value.trim() || null,
    correct_ans: qType === 'mcq' ? document.getElementById('correctAns').value : null,
    numeric_ans: qType === 'numerical' ? document.getElementById('numericAns').value.trim() : null,
    sol_en: document.getElementById('solEn').value.trim() || null,
    sol_hi: document.getElementById('solHi').value.trim() || null
  };

  const { error } = await sb.from('questions').upsert(payload, { onConflict: 'chapter_id,q_en,opt_a_en' });
  if (error) { statusEl.textContent = 'Save Error: ' + error.message; return; }

  statusEl.textContent = 'Question saved / updated successfully!';
  ['qEn', 'qHi', 'optAEn', 'optAHi', 'optBEn', 'optBHi', 'optCEn', 'optCHi', 'optDEn', 'optDHi', 'numericAns', 'solEn', 'solHi'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('qImage').value = '';
}

// --- Pro Subscriptions & UPI Approvals (ssc-test-db) ---
function computeExpiryDate(planName, existingExpiry) {
  const days = planName === 'pro_6m' ? 180 : 365;
  const now = new Date();
  let base = now;
  if (existingExpiry) {
    const ex = new Date(existingExpiry);
    if (ex > now) base = ex;
  }
  return new Date(base.getTime() + days * 24 * 60 * 60 * 1000).toISOString();
}

async function loadPaymentRequests() {
  const box = document.getElementById('pendingRequestsList');
  box.innerHTML = '<p style="color:#64748b;font-size:14px;">Loading pending requests...</p>';
  const sb = getSupabase('ssc');
  const { data, error } = await sb
    .from('payment_requests')
    .select('*')
    .eq('status', 'pending')
    .order('created_at', { ascending: false });

  if (error) {
    box.innerHTML = `<p style="color:#b45309;font-size:13px;">Error: ${error.message}</p>`;
    return;
  }
  if (!data || data.length === 0) {
    box.innerHTML = '<p style="color:#64748b;font-size:14px;">No pending UPI payment requests.</p>';
    return;
  }

  box.innerHTML = data.map(r => {
    const planLabel = r.plan_name === 'pro_6m' ? '6 Months (₹29)' : '1 Year (₹49)';
    return `
      <div class="chapter-item">
        <div>
          <strong>${r.email}</strong>
          <div style="font-size:12px;color:#475569;">${planLabel} • UTR: <code>${r.utr_number}</code></div>
          <div style="font-size:11px;color:#64748b;">${new Date(r.created_at).toLocaleString('en-IN')}</div>
        </div>
        <div class="chapter-actions">
          <button class="btn btn-success" onclick='approveRequest(${JSON.stringify(r)})'>Approve</button>
          <button class="btn btn-danger" onclick="rejectRequest('${r.id}')">Reject</button>
        </div>
      </div>
    `;
  }).join('');
}

async function approveRequest(req) {
  const subStatus = document.getElementById('subStatus');
  subStatus.textContent = 'Activating...';
  const sb = getSupabase('ssc');

  const { data: existing } = await sb
    .from('subscriptions')
    .select('expires_at')
    .eq('user_id', req.user_id)
    .maybeSingle();

  const expiresAt = computeExpiryDate(req.plan_name, existing ? existing.expires_at : null);

  const { error: upErr } = await sb.from('subscriptions').upsert({
    user_id: req.user_id,
    email: req.email,
    plan_name: req.plan_name,
    amount: req.amount,
    utr_number: req.utr_number,
    status: 'active',
    expires_at: expiresAt,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });

  if (upErr) {
    subStatus.style.color = '#b45309';
    subStatus.textContent = 'Subscription Error: ' + upErr.message;
    return;
  }

  await sb.from('payment_requests').update({ status: 'approved' }).eq('id', req.id);
  subStatus.style.color = '#047857';
  subStatus.textContent = `Activated ${req.email} till ${new Date(expiresAt).toLocaleDateString('en-IN')}`;
  loadPaymentRequests();
  loadSubscriptions();
}

async function rejectRequest(reqId) {
  const sb = getSupabase('ssc');
  await sb.from('payment_requests').update({ status: 'rejected' }).eq('id', reqId);
  loadPaymentRequests();
}

async function manualActivatePro() {
  const email = document.getElementById('subSearchEmail').value.trim().toLowerCase();
  const planName = document.getElementById('manualPlan').value;
  let userId = document.getElementById('manualUserId').value.trim();
  const utr = document.getElementById('manualUtr').value.trim() || 'manual-whatsapp';
  const amount = planName === 'pro_6m' ? 29 : 49;
  const subStatus = document.getElementById('subStatus');

  if (!email) {
    subStatus.style.color = '#b45309';
    subStatus.textContent = 'Please enter student email.';
    return;
  }

  const sb = getSupabase('ssc');

  // Auto-find user_id from existing subscriptions or payment_requests if left blank
  if (!userId) {
    const matchSub = allSubscriptions.find(s => (s.email || '').toLowerCase() === email);
    if (matchSub) {
      userId = matchSub.user_id;
    } else {
      const { data: pr } = await sb.from('payment_requests').select('user_id').ilike('email', email).limit(1).maybeSingle();
      if (pr) userId = pr.user_id;
    }
  }

  if (!userId) {
    subStatus.style.color = '#b45309';
    subStatus.textContent = 'User ID nahi mila. Please Supabase Auth → Users se UUID copy karke paste karein (ya student se UTR submit karwayein).';
    return;
  }

  const existing = allSubscriptions.find(s => s.user_id === userId);
  const expiresAt = computeExpiryDate(planName, existing ? existing.expires_at : null);

  const { error } = await sb.from('subscriptions').upsert({
    user_id: userId,
    email: email,
    plan_name: planName,
    amount: amount,
    utr_number: utr,
    status: 'active',
    expires_at: expiresAt,
    updated_at: new Date().toISOString()
  }, { onConflict: 'user_id' });

  if (error) {
    subStatus.style.color = '#b45309';
    subStatus.textContent = 'Error: ' + error.message;
    return;
  }

  subStatus.style.color = '#047857';
  subStatus.textContent = `Activated ${email} (${planName}) till ${new Date(expiresAt).toLocaleDateString('en-IN')}`;
  document.getElementById('manualUtr').value = '';
  loadSubscriptions();
}

async function loadSubscriptions() {
  const box = document.getElementById('subscriptionsList');
  box.innerHTML = '<p style="color:#64748b;font-size:14px;">Loading subscriptions...</p>';
  const sb = getSupabase('ssc');
  const { data, error } = await sb
    .from('subscriptions')
    .select('*')
    .order('updated_at', { ascending: false });

  if (error) {
    box.innerHTML = `<p style="color:#b45309;font-size:13px;">Error: ${error.message}</p>`;
    return;
  }
  allSubscriptions = data || [];
  renderSubscriptions(allSubscriptions);
}

function filterSubscriptions() {
  const q = document.getElementById('subSearchEmail').value.trim().toLowerCase();
  if (!q) {
    renderSubscriptions(allSubscriptions);
    return;
  }
  renderSubscriptions(allSubscriptions.filter(s => (s.email || '').toLowerCase().includes(q)));
}

function renderSubscriptions(list) {
  const box = document.getElementById('subscriptionsList');
  if (!list || list.length === 0) {
    box.innerHTML = '<p style="color:#64748b;font-size:14px;">No matching subscriptions found.</p>';
    return;
  }
  box.innerHTML = list.map(s => {
    const exp = new Date(s.expires_at).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
    const active = s.status === 'active' && new Date(s.expires_at) > new Date();
    return `
      <div class="chapter-item">
        <div>
          <strong>${s.email}</strong>
          <span class="${active ? 'badge-free' : 'badge-pro'}">${active ? 'ACTIVE' : 'EXPIRED/REVOKED'}</span>
          <div style="font-size:12px;color:#475569;">Plan: ${s.plan_name} • Till: ${exp} • UTR: ${s.utr_number || '-'}</div>
        </div>
        <div class="chapter-actions">
          ${active ? `<button class="btn btn-danger" onclick="revokeSub('${s.user_id}')">Revoke</button>` : ''}
        </div>
      </div>
    `;
  }).join('');
}

async function revokeSub(userId) {
  const sb = getSupabase('ssc');
  await sb.from('subscriptions').update({ status: 'revoked', updated_at: new Date().toISOString() }).eq('user_id', userId);
  loadSubscriptions();
}

loadExams();

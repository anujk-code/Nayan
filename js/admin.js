// js/admin.js - Admin Uploader Logic (with automatic upsert on duplicate questions)
const statusEl = document.getElementById('status');
const getDB = () => getSupabase(document.getElementById('dbSelect').value);

function toggleType() {
  const isMcq = document.getElementById('qType').value === 'mcq';
  document.getElementById('mcqBox').style.display = isMcq ? 'block' : 'none';
  document.getElementById('numBox').style.display = isMcq ? 'none' : 'block';
}

async function loadExams() {
  const sb = getDB();
  const { data, error } = await sb.from('exams').select('*').order('id');
  if (error) {
    statusEl.textContent = 'Error: ' + error.message;
    return;
  }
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
  if (!chapterId) {
    statusEl.textContent = 'Please select or add a chapter first.';
    return;
  }

  const sb = getDB();
  let imageUrl = null;
  const file = document.getElementById('qImage').files[0];
  statusEl.textContent = 'Saving...';

  if (file) {
    const ext = file.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).slice(2)}.${ext}`;
    const { error: upErr } = await sb.storage.from(IMAGE_BUCKET).upload(fileName, file);
    if (upErr) {
      statusEl.textContent = 'Image Upload Error: ' + upErr.message;
      return;
    }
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

  // Automatically updates existing question if (chapter_id, q_en, opt_a_en) already exists
  const { error } = await sb
    .from('questions')
    .upsert(payload, { onConflict: 'chapter_id,q_en,opt_a_en' });

  if (error) {
    statusEl.textContent = 'Save Error: ' + error.message;
    return;
  }

  statusEl.textContent = 'Question saved / updated successfully!';
  ['qEn', 'qHi', 'optAEn', 'optAHi', 'optBEn', 'optBHi', 'optCEn', 'optCHi', 'optDEn', 'optDHi', 'numericAns', 'solEn', 'solHi'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('qImage').value = '';
}

loadExams();

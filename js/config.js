// js/config.js - Dual Supabase Project Switcher (Publishable Keys Only)

const SUPABASE_CONFIG = {
  ssc: {
    label: 'SSC Exams',
    url: 'https://lyfjruzmcfogzoalepem.supabase.co',
    key: 'sb_publishable_2QelR1KHNjRmZW3PamJsmg_UFoEe_08'
  },
  jeeneet: {
    label: 'JEE / NEET',
    url: 'https://pjhweuulmxcaplgumhll.supabase.co',
    key: 'sb_publishable_IaBlPm7O2pj-6soB6T1TpA_pJ46tnhE'
  }
};

const IMAGE_BUCKET = 'question-images';
const FREE_CHAPTERS_LIMIT = 2; // First 2 chapters per subject are free for everyone
const UPI_ID = 'anuj171105@okaxis';
const WHATSAPP_NUMBER = '919934782844';
const clients = {};

function getSupabase(projectKey = 'ssc') {
  const cfg = SUPABASE_CONFIG[projectKey];
  if (!cfg) {
    throw new Error('Invalid project key: ' + projectKey);
  }
  if (!clients[projectKey]) {
    clients[projectKey] = window.supabase.createClient(cfg.url, cfg.key);
  }
  return clients[projectKey];
}

const express = require('express');
const bodyParser = require('body-parser');
const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = 3001;
const JWT_SECRET = 'dquant9_partners_survey_2025_secret';
const DATA_FILE  = path.join(__dirname, 'data', 'responses.json');
const ADMIN_FILE = path.join(__dirname, 'data', 'admin.json');

/* ── init data files ── */
function initData() {
  const dir = path.join(__dirname, 'data');
  if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(DATA_FILE))  fs.writeFileSync(DATA_FILE,  JSON.stringify([], null, 2));
  if (!fs.existsSync(ADMIN_FILE)) {
    const hash = bcrypt.hashSync('@vnc1201', 10);
    fs.writeFileSync(ADMIN_FILE, JSON.stringify({ email: 'valuencores@gmail.com', password: hash }, null, 2));
  }
}
initData();

app.use(bodyParser.json());
app.use(bodyParser.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public')));

/* ── helpers ── */
const readResponses = () => { try { return JSON.parse(fs.readFileSync(DATA_FILE,'utf8')); } catch { return []; } };
const saveResponses = d => fs.writeFileSync(DATA_FILE, JSON.stringify(d, null, 2));
const readAdmin     = () => JSON.parse(fs.readFileSync(ADMIN_FILE,'utf8'));

/* ── auth middleware ── */
function auth(req, res, next) {
  const token = (req.headers['authorization']||'').split(' ')[1];
  if (!token) return res.status(401).json({ error: '인증 필요' });
  try { req.admin = jwt.verify(token, JWT_SECRET); next(); }
  catch { res.status(401).json({ error: '토큰 만료 또는 유효하지 않음' }); }
}

/* ════════════════════════════
   PUBLIC ROUTES
════════════════════════════ */

/* 설문 제출 */
app.post('/api/survey', (req, res) => {
  try {
    const all = readResponses();
    const entry = { id: uuidv4(), submitted_at: new Date().toISOString(), ...req.body };
    all.push(entry);
    saveResponses(all);
    res.json({ success: true, id: entry.id });
  } catch(e) {
    res.status(500).json({ error: '저장 오류' });
  }
});

/* ════════════════════════════
   ADMIN ROUTES
════════════════════════════ */

/* 로그인 */
app.post('/api/admin/login', async (req, res) => {
  const { email, password } = req.body;
  const admin = readAdmin();
  if (email !== admin.email) return res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
  const ok = await bcrypt.compare(password, admin.password);
  if (!ok) return res.status(401).json({ error: '이메일 또는 비밀번호가 올바르지 않습니다.' });
  const token = jwt.sign({ email }, JWT_SECRET, { expiresIn: '8h' });
  res.json({ success: true, token });
});

/* 전체 응답 목록 */
app.get('/api/admin/responses', auth, (req, res) => {
  const all = readResponses();
  res.json({ success: true, data: all, total: all.length });
});

/* 단건 조회 */
app.get('/api/admin/responses/:id', auth, (req, res) => {
  const item = readResponses().find(r => r.id === req.params.id);
  if (!item) return res.status(404).json({ error: '없음' });
  res.json({ success: true, data: item });
});

/* 삭제 */
app.delete('/api/admin/responses/:id', auth, (req, res) => {
  saveResponses(readResponses().filter(r => r.id !== req.params.id));
  res.json({ success: true });
});

/* 통계 */
app.get('/api/admin/stats', auth, (req, res) => {
  const all = readResponses();
  const today = new Date().toISOString().slice(0,10);
  const todayCount = all.filter(r => (r.submitted_at||'').startsWith(today)).length;
  const genderCounts={}, investCounts={}, satisfCounts={}, incomeCounts={};
  all.forEach(r => {
    if(r.gender)               genderCounts[r.gender]               = (genderCounts[r.gender]||0)+1;
    if(r.investment_experience) investCounts[r.investment_experience] = (investCounts[r.investment_experience]||0)+1;
    if(r.asset_satisfaction)   satisfCounts[r.asset_satisfaction]   = (satisfCounts[r.asset_satisfaction]||0)+1;
    if(r.income_structure)     incomeCounts[r.income_structure]     = (incomeCounts[r.income_structure]||0)+1;
  });
  res.json({ success:true, total:all.length, todayCount, genderCounts, investCounts, satisfCounts, incomeCounts });
});

/* CSV export */
app.get('/api/admin/export', auth, (req, res) => {
  const all = readResponses();
  const headers = ['제출일시','추천인','성명','주민등록번호','성별','국적','연락처','이메일',
    '직업및활동','D-QUANT9인지경로','투자경험','자산만족도','수입안정성','수입구조',
    '3년자산목표','개인정보동의','생명보험의향','손해보험의향','보안서약동의'];
  const keys    = ['submitted_at','candidate_name','full_name','rrn','gender','nationality','mobile','email',
    'job_and_activities','dquant9_awareness','investment_experience','asset_satisfaction','income_stability','income_structure',
    'asset_goal_3y','consent_personal_info','willing_life_exam','willing_nonlife_exam','consent_confidentiality'];
  let csv = '\uFEFF' + headers.join(',') + '\n';
  all.forEach(r => {
    csv += keys.map(k => '"' + String(r[k]??'').replace(/"/g,'""') + '"').join(',') + '\n';
  });
  res.setHeader('Content-Type','text/csv; charset=utf-8');
  res.setHeader('Content-Disposition','attachment; filename="dquant_survey_responses.csv"');
  res.send(csv);
});

/* admin SPA */
app.get('/admin', (req, res) => res.sendFile(path.join(__dirname,'public','admin.html')));

app.listen(PORT, () => console.log(`D.Quant Partners Survey — http://localhost:${PORT}`));

(() => {
  'use strict';

  const CORE = window.TV1_CORE || { weeks: [], modules: [], scenarios: [], focusGuide: { groups: [] }, sourceFiles: {} };
  const THEORY = window.TV1_THEORY || { chapters: [], lessons: [] };
  const ORAL = Array.isArray(window.TV1_ORAL) ? window.TV1_ORAL : [];
  const QUIZ = Array.isArray(window.TV1_QUIZ) ? window.TV1_QUIZ : [];
  const { weeks, modules, scenarios, focusGuide, sourceFiles } = CORE;
  const { chapters: THEORY_CHAPTERS, lessons: THEORY_LESSONS } = THEORY;

  // ==================== LABELS & CONSTANTS ====================
  const LETTERS = ['A', 'B', 'C', 'D'];
  const ORAL_GROUPS = {
    K1: 'Nhóm 1: Kiến thức trọng tâm',
    K2: 'Nhóm 2: Đọc hiểu code',
    K3: 'Nhóm 3: Kiến trúc & luồng xử lý',
    K4: 'Nhóm 4: Tình huống thực tế',
    K5: 'Nhóm 5: Phản biện & cải thiện'
  };
  const PRIORITY_LABELS = {
    A: 'Nhóm A · Cực kỳ quan trọng',
    B: 'Nhóm B · Liên quan trực tiếp',
    C: 'Nhóm C · Mở rộng & phản biện'
  };
  const LIKELIHOOD_LABELS = {
    high: 'Rất dễ bị hỏi',
    medium: 'Có khả năng bị hỏi',
    deep: 'Câu hỏi đào sâu'
  };
  const DIFF_LABELS = {
    easy: 'Dễ',
    medium: 'Trung bình',
    hard: 'Khó'
  };
  const LEVEL_LABELS = {
    1: 'Level 1 · Cơ bản',
    2: 'Level 2 · Giải thích code',
    3: 'Level 3 · Phản biện & tình huống'
  };
  const VIEW_LABELS = {
    dashboard: 'Dashboard',
    theory: 'Lý thuyết – Kiến thức cần nắm vững',
    roadmap: 'Lộ trình tuần 6–15',
    focus: 'Kiến thức trọng tâm (A · B · C)',
    backend: 'Backend & Code Explorer',
    bank: 'Câu hỏi vấn đáp',
    scenarios: 'Tình huống thực tế',
    quiz: 'Quiz luyện tập',
    'quiz-topics': 'Quiz theo chủ đề',
    mistakes: 'Ôn câu sai & Ôn thông minh',
    practice: 'Mô phỏng vấn đáp',
    progress: 'Tiến độ học tập',
    history: 'Lịch sử luyện tập'
  };
  const RUBRIC_CRITERIA = [
    { id: 'knowledge', label: 'Đúng kiến thức chuyên môn' },
    { id: 'nature', label: 'Giải thích được bản chất (WHY / HOW)' },
    { id: 'code', label: 'Liên hệ chính xác class, method & dòng code' },
    { id: 'scenario', label: 'Xử lý tốt tình huống & nhận diện hạn chế' }
  ];

  // ==================== LOCALSTORAGE PERSISTENCE ====================
  const STORAGE_KEY = 'tv1_auction_oral_prep_v3';
  const LEGACY_KEY = 'tv1_auction_oral_prep_v2';

  let store = {
    ratings: {},       // oralId -> 'known' | 'review'
    important: [],     // [oralId]
    notes: {},         // oralId -> string
    weekDone: {},      // weekNum -> boolean
    theoryStatus: {},  // lessonId -> 'done' | 'review'
    oralSessions: [],  // { at, mode, modeLabel, total, knownCount, avgRubric }
    quizHistory: [],   // { at, mode, modeLabel, gradingMode, total, correct, wrong, accuracy, score10, durationSec, weakTopics, wrongIds }
    quizStats: {}      // quizId -> { wrongCount, rightCount, lastWrongAt, resolved }
  };

  function loadStore() {
    try {
      let raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) raw = localStorage.getItem(LEGACY_KEY);
      if (raw) {
        const d = JSON.parse(raw);
        if (d && typeof d === 'object') {
          store.ratings = d.ratings && typeof d.ratings === 'object' ? d.ratings : {};
          store.important = Array.isArray(d.important) ? d.important : [];
          store.notes = d.notes && typeof d.notes === 'object' ? d.notes : {};
          store.weekDone = d.weekDone && typeof d.weekDone === 'object' ? d.weekDone : {};
          store.theoryStatus = d.theoryStatus && typeof d.theoryStatus === 'object' ? d.theoryStatus : {};
          store.oralSessions = Array.isArray(d.oralSessions) ? d.oralSessions : (Array.isArray(d.sessions) ? d.sessions : []);
          store.quizHistory = Array.isArray(d.quizHistory) ? d.quizHistory : [];
          store.quizStats = d.quizStats && typeof d.quizStats === 'object' ? d.quizStats : {};
        }
      }
    } catch (e) { /* ignore storage errors */ }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
      const el = $('#sync-status');
      if (el) el.textContent = '● LocalStorage';
    } catch (e) {
      const el = $('#sync-status');
      if (el) el.textContent = '● Chỉ lưu phiên';
    }
    updateSidebarStats();
  }
  loadStore();

  // ==================== RUNTIME UI STATE ====================
  const ALL_QUIZ_TOPICS = Array.from(new Set(QUIZ.map(q => q.topic)));
  const ALL_ORAL_TOPICS = Array.from(new Set(ORAL.map(q => q.topic)));

  const state = {
    view: 'dashboard',
    activeTheoryId: THEORY_LESSONS[0]?.id || '',
    theoryFilter: 'all', // all | BẮT BUỘC | QUAN TRỌNG | MỞ RỘNG | review
    activeWeek: 6,
    backendTab: 'modules', // 'modules' | 'explorer'
    activeModule: modules[0]?.id || '',
    explorerFile: Object.keys(sourceFiles)[0] || '',
    explorerSearch: '',
    oralFilters: {
      search: '', week: 'all', module: 'all', topic: 'all', group: 'all',
      level: 'all', priority: 'all', likelihood: 'all', status: 'all'
    },
    oralLimit: 15,
    qUI: {},     // oralId -> { hint, answer, code }
    scOpen: {},  // scenarioId -> boolean
    mistakeFilterTopic: 'all',
    mistakeSmartMode: true,
    mistakeShowResolved: false,
    mistakeOpen: {},
    quizConfig: {
      mode: 'quick',           // quick | topic | week | chapter | comprehensive | scenario | code | mistakes | smart
      topic: ALL_QUIZ_TOPICS[0] || 'TV1 Core',
      week: 6,
      chapterId: THEORY_CHAPTERS[0]?.id || 'ch1',
      gradingMode: 'practice', // practice | exam
      useTimer: true
    },
    quizRun: null, // { ids, modeLabel, gradingMode, useTimer, idx, chosen:{}, flagged:{}, startedAt, elapsedSec, timerId, submitted, showAllAnswers }
    practice: {
      mode: 'random', week: 6, moduleId: modules[0]?.id || '', file: Object.keys(sourceFiles)[0] || '',
      count: 5, seconds: 90, active: null
    }
  };

  // ==================== UTILITIES ====================
  const $ = sel => document.querySelector(sel);
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const fmtText = s => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  const norm = s => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').toLowerCase();

  let toastTimer = null;
  function toast(msg) {
    const el = $('#toast');
    if (!el) return;
    el.textContent = msg;
    el.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 2500);
  }

  function shuffle(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function formatDuration(sec) {
    const s = Math.max(0, Math.floor(sec || 0));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
  }

  // ==================== OFFLINE JAVA SYNTAX HIGHLIGHTER ====================
  const JAVA_KW = new Set([
    'abstract','assert','boolean','break','byte','case','catch','char','class','const','continue',
    'default','do','double','else','enum','extends','final','finally','float','for','if','implements',
    'import','instanceof','int','interface','long','native','new','package','private','protected',
    'public','record','return','sealed','short','static','strictfp','super','switch','synchronized',
    'this','throw','throws','transient','try','var','void','volatile','while','yield','true','false','null'
  ]);

  function highlightJavaLine(line) {
    let out = '', i = 0;
    const n = line.length;
    while (i < n) {
      if (line[i] === '/' && line[i + 1] === '/') {
        out += '<span class="tok-com">' + esc(line.slice(i)) + '</span>';
        break;
      }
      if (line[i] === '/' && line[i + 1] === '*') {
        const end = line.indexOf('*/', i + 2);
        const chunk = end === -1 ? line.slice(i) : line.slice(i, end + 2);
        out += '<span class="tok-com">' + esc(chunk) + '</span>';
        i += chunk.length;
        continue;
      }
      if (line[i] === '"' || line[i] === "'") {
        const q = line[i];
        let j = i + 1;
        while (j < n && line[j] !== q) { if (line[j] === '\\') j++; j++; }
        if (j < n) j++;
        out += '<span class="tok-str">' + esc(line.slice(i, j)) + '</span>';
        i = j;
        continue;
      }
      if (line[i] === '@' && /[A-Za-z_]/.test(line[i + 1] || '')) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++;
        out += '<span class="tok-ann">' + esc(line.slice(i, j)) + '</span>';
        i = j;
        continue;
      }
      if (/[0-9]/.test(line[i]) && (i === 0 || !/[A-Za-z0-9_]/.test(line[i - 1]))) {
        let j = i + 1;
        while (j < n && /[0-9_xXa-fA-FLl.]/.test(line[j])) j++;
        out += '<span class="tok-num">' + esc(line.slice(i, j)) + '</span>';
        i = j;
        continue;
      }
      if (/[A-Za-z_]/.test(line[i])) {
        let j = i + 1;
        while (j < n && /[A-Za-z0-9_]/.test(line[j])) j++;
        const word = line.slice(i, j);
        if (JAVA_KW.has(word)) out += '<span class="tok-kw">' + esc(word) + '</span>';
        else if (/^[A-Z][A-Za-z0-9_]*$/.test(word)) out += '<span class="tok-type">' + esc(word) + '</span>';
        else out += esc(word);
        i = j;
        continue;
      }
      out += esc(line[i]);
      i++;
    }
    return out;
  }

  function renderCodeHtml(code, startLine = 1) {
    return String(code || '').split('\n').map((ln, idx) =>
      `<div class="code-line"><span class="code-ln">${startLine + idx}</span><span class="code-txt">${highlightJavaLine(ln)}</span></div>`
    ).join('');
  }

  function renderCodeBlock(ref) {
    if (!ref || !ref.code) return '';
    const hasFull = Boolean(sourceFiles[ref.path]);
    return `
      <div class="code-card">
        <div class="code-meta">
          <div class="code-meta-grid">
            <div class="code-meta-item"><span>File:</span><code>${esc(ref.file)}</code></div>
            <div class="code-meta-item"><span>Class:</span><code>${esc(ref.cls)}</code></div>
            <div class="code-meta-item"><span>Method:</span><code>${esc(ref.method)}</code></div>
          </div>
          <div style="display:flex;gap:6px;">
            ${hasFull ? `<button class="btn xs" style="background:#334155;color:#f8fafc;border-color:#475569;" data-open-file="${esc(ref.path)}">Xem toàn bộ file</button>` : ''}
            <button class="btn xs" style="background:#1e293b;color:#cbd5e1;border-color:#334155;" data-copy-block="1">Copy</button>
          </div>
        </div>
        <div class="code-path">Đường dẫn: ${esc(ref.path)} (dòng ${ref.startLine}–${ref.endLine})</div>
        <pre class="code-pre">${renderCodeHtml(ref.code, ref.startLine || 1)}</pre>
      </div>`;
  }

  function openSourceModal(path) {
    const content = sourceFiles[path];
    if (!content) { toast('File không nằm trong bộ nhúng; hãy mở trực tiếp trong IDE: ' + path); return; }
    $('#modal-title').textContent = path;
    $('#modal-body').innerHTML = `<pre class="code-pre">${renderCodeHtml(content, 1)}</pre>`;
    $('#modal-copy').dataset.copyText = content;
    $('#source-modal').showModal();
  }

  // ==================== ANALYTICS & STATS HELPERS ====================
  function getOralStats() {
    const total = ORAL.length;
    const known = ORAL.filter(q => store.ratings[q.id] === 'known').length;
    const review = ORAL.filter(q => store.ratings[q.id] === 'review').length;
    const unstudied = total - known - review;
    const important = store.important.filter(id => ORAL.some(q => q.id === id)).length;
    const pct = total ? Math.round((known / total) * 100) : 0;
    return { total, known, review, unstudied, important, pct };
  }

  function getQuizOverallStats() {
    let totalAnswered = 0, totalRight = 0, totalWrong = 0;
    Object.values(store.quizStats).forEach(st => {
      totalRight += (st.rightCount || 0);
      totalWrong += (st.wrongCount || 0);
    });
    totalAnswered = totalRight + totalWrong;
    const accuracy = totalAnswered ? Math.round((totalRight / totalAnswered) * 100) : null;
    const unresolvedMistakes = QUIZ.filter(q => {
      const s = store.quizStats[q.id];
      return s && s.wrongCount > 0 && !s.resolved;
    }).length;
    const allMistakes = QUIZ.filter(q => (store.quizStats[q.id]?.wrongCount || 0) > 0).length;
    return { totalQuiz: QUIZ.length, completedQuizzes: store.quizHistory.length, totalAnswered, totalRight, totalWrong, accuracy, unresolvedMistakes, allMistakes };
  }

  function getTopicAccuracy() {
    return ALL_QUIZ_TOPICS.map(topic => {
      const qs = QUIZ.filter(q => q.topic === topic);
      let right = 0, wrong = 0, unresolved = 0;
      qs.forEach(q => {
        const s = store.quizStats[q.id];
        if (s) {
          right += s.rightCount || 0;
          wrong += s.wrongCount || 0;
          if (s.wrongCount > 0 && !s.resolved) unresolved++;
        }
      });
      const attempts = right + wrong;
      const acc = attempts ? Math.round((right / attempts) * 100) : null;
      return { topic, total: qs.length, right, wrong, attempts, acc, unresolved };
    });
  }

  function weekOralProgress(wNum) {
    const wq = ORAL.filter(q => q.week === wNum);
    const known = wq.filter(q => store.ratings[q.id] === 'known').length;
    const quizCnt = QUIZ.filter(q => q.week === wNum).length;
    return { total: wq.length, known, pct: wq.length ? Math.round((known / wq.length) * 100) : 0, quizCnt };
  }

  function getSmartMistakeList(includeResolved = false) {
    const prioW = { A: 4, B: 2, C: 1 };
    return QUIZ.filter(q => {
      const s = store.quizStats[q.id];
      if (!s || !(s.wrongCount > 0)) return false;
      return includeResolved ? true : !s.resolved;
    }).map(q => {
      const s = store.quizStats[q.id];
      const smartScore = (s.wrongCount * 3) + (prioW[q.priority] || 1) + (s.resolved ? 0 : 5) - Math.min(2, s.rightCount || 0);
      return { q, stats: s, smartScore };
    }).sort((a, b) => b.smartScore - a.smartScore);
  }

  function getTheoryStats() {
    const total = THEORY_LESSONS.length;
    const done = THEORY_LESSONS.filter(l => store.theoryStatus[l.id] === 'done').length;
    const review = THEORY_LESSONS.filter(l => store.theoryStatus[l.id] === 'review').length;
    const pct = total ? Math.round((done / total) * 100) : 0;
    return { total, done, review, pct };
  }

  function findLesson(id) {
    return THEORY_LESSONS.find(l => l.id === id) || null;
  }

  function updateSidebarStats() {
    const os = getOralStats();
    const qs = getQuizOverallStats();
    const ts = getTheoryStats();
    if ($('#sb-pct')) $('#sb-pct').textContent = os.pct + '%';
    if ($('#sb-bar')) $('#sb-bar').style.width = os.pct + '%';
    if ($('#sb-quiz-acc')) $('#sb-quiz-acc').textContent = qs.accuracy === null ? 'Chưa làm' : qs.accuracy + '%';
    if ($('#nav-theory-count')) $('#nav-theory-count').textContent = `${ts.done}/${ts.total}`;
    if ($('#nav-oral-count')) $('#nav-oral-count').textContent = os.total;
    if ($('#nav-quiz-count')) $('#nav-quiz-count').textContent = qs.totalQuiz;
    if ($('#nav-mistake-count')) {
      $('#nav-mistake-count').textContent = qs.unresolvedMistakes;
      $('#nav-mistake-count').classList.toggle('alert', qs.unresolvedMistakes > 0);
    }
  }

  function priorityBadge(p) {
    if (p === 'A') return '<span class="badge rose">Nhóm A · Rất quan trọng</span>';
    if (p === 'B') return '<span class="badge amber">Nhóm B · Liên quan</span>';
    return '<span class="badge violet">Nhóm C · Mở rộng</span>';
  }
  function likelihoodBadge(l) {
    if (l === 'high') return '<span class="badge blue">Rất dễ bị hỏi</span>';
    if (l === 'medium') return '<span class="badge">Có khả năng bị hỏi</span>';
    return '<span class="badge violet">Câu hỏi đào sâu</span>';
  }

  // ==================== VIEW 1: DASHBOARD ====================
  function renderDashboard() {
    const os = getOralStats();
    const qs = getQuizOverallStats();
    const ts = getTheoryStats();
    const topicAcc = getTopicAccuracy();
    const weakTopics = topicAcc.filter(t => t.attempts > 0 && t.acc < 75).sort((a, b) => a.acc - b.acc);

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">HỆ THỐNG TỰ HỌC LÝ THUYẾT · VẤN ĐÁP · QUIZ CHUYÊN SÂU · TV1</div>
          <h1>Dashboard — Java Auction Project</h1>
          <p>Quy trình học khép kín: <strong>${ts.total} bài lý thuyết chuyên sâu (5 chương)</strong> → <strong>${os.total} câu vấn đáp</strong> → <strong>${qs.totalQuiz} câu Quiz</strong>, bám sát 100% mã nguồn thật trong <code>UET_BTL/src</code>.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn primary" data-view="theory">📚 Học Lý thuyết (${ts.done}/${ts.total})</button>
          <button class="btn soft" data-quick-quiz="quick">⚡ Quiz nhanh (10 câu)</button>
        </div>
      </div>

      <section class="hero-banner">
        <div>
          <div class="eyebrow">ĐỌC LÝ THUYẾT → XEM CODE DỰ ÁN → TRẢ LỜI VẤN ĐÁP → LÀM QUIZ</div>
          <h2>Hiểu bản chất Java. Đọc thông code TV1.<br>Tự tin bảo vệ mọi câu hỏi truy vấn sâu.</h2>
          <p>Học có hệ thống qua 5 chương lý thuyết từ dễ đến khó (Bắt buộc → Quan trọng → Mở rộng), đối chiếu 47 file mã nguồn thật, luyện 120 câu vấn đáp và kiểm tra nhanh qua 120 câu Quiz tự động gom lỗi sai về mục Ôn thông minh.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn" style="background:#38bdf8;border-color:#38bdf8;color:#0f172a;" data-view="theory">Bắt đầu học Lý thuyết</button>
            <button class="btn" style="background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);color:#fff;" data-view="quiz">Trung tâm Quiz</button>
            <button class="btn" style="background:rgba(255,255,255,.1);border-color:rgba(255,255,255,.22);color:#fff;" data-view="bank">Mở ${os.total} câu vấn đáp</button>
            ${qs.unresolvedMistakes > 0 ? `<button class="btn" style="background:#f59e0b;border-color:#f59e0b;color:#0f172a;" data-view="mistakes">Ôn ngay ${qs.unresolvedMistakes} câu sai</button>` : ''}
          </div>
        </div>
        <div class="hero-meta">
          <div class="hero-meta-row"><span>Lý thuyết chuyên sâu</span><strong>${ts.done}/${ts.total} bài (5 chương · ${ts.pct}%)</strong></div>
          <div class="hero-meta-row"><span>Ngân hàng vấn đáp</span><strong>${os.total} câu (5 nhóm · A/B/C)</strong></div>
          <div class="hero-meta-row"><span>Ngân hàng Quiz</span><strong>${qs.totalQuiz} câu (7 chế độ)</strong></div>
          <div class="hero-meta-row"><span>Mã nguồn nhúng</span><strong>${Object.keys(sourceFiles).length} file Java thực tế</strong></div>
          <div class="hero-meta-row"><span>Tỷ lệ đúng Quiz</span><strong>${qs.accuracy === null ? 'Chưa làm bài' : qs.accuracy + '% (' + qs.totalRight + '/' + qs.totalAnswered + ')'}</strong></div>
        </div>
      </section>

      <div class="grid-5" style="margin-bottom:18px;">
        <div class="kpi-card">
          <div class="kpi-label">Bài lý thuyết đã xong</div>
          <div class="kpi-val" style="color:var(--primary);">${ts.done}<span style="font-size:14px;color:var(--muted);">/${ts.total}</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${ts.pct}%"></div></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Vấn đáp đã nắm vững</div>
          <div class="kpi-val" style="color:var(--emerald);">${os.known}<span style="font-size:14px;color:var(--muted);">/${os.total}</span></div>
          <div class="progress-track"><div class="progress-fill" style="width:${os.pct}%"></div></div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Cần ôn lại</div>
          <div class="kpi-val" style="color:var(--amber);">${os.review + ts.review}</div>
          <div class="kpi-sub">${ts.review} lý thuyết · ${os.review} vấn đáp · ${qs.unresolvedMistakes} Quiz sai</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Số Quiz đã hoàn thành</div>
          <div class="kpi-val" style="color:var(--primary);">${qs.completedQuizzes}</div>
          <div class="kpi-sub">${store.oralSessions.length} lượt mô phỏng vấn đáp</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-label">Tỷ lệ trả lời đúng Quiz</div>
          <div class="kpi-val" style="color:${qs.accuracy !== null && qs.accuracy < 70 ? 'var(--rose)' : 'var(--emerald)'};">${qs.accuracy === null ? '—' : qs.accuracy + '%'}</div>
          <div class="kpi-sub">${qs.totalAnswered ? `${qs.totalRight} đúng / ${qs.totalWrong} sai` : 'Làm Quiz đầu tiên để đo'}</div>
        </div>
      </div>

      <div class="grid-2" style="margin-bottom:18px;">
        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <h3 style="font-size:15.5px;">Các chủ đề còn yếu (theo kết quả Quiz)</h3>
              <p style="font-size:12px;color:var(--muted);">Tự động cảnh báo các chủ đề có tỷ lệ đúng dưới 75% hoặc có câu sai chưa xử lý.</p>
            </div>
            <button class="btn xs soft" data-view="quiz-topics">Tất cả chủ đề</button>
          </div>
          ${weakTopics.length ? weakTopics.map(t => `
            <div style="margin-bottom:11px;">
              <div style="display:flex;justify-content:space-between;font-size:13px;">
                <span><strong>${esc(t.topic)}</strong> (${t.unresolved} câu sai chưa hiểu)</span>
                <strong style="color:var(--rose);">${t.acc}%</strong>
              </div>
              <div class="progress-track"><div class="progress-fill danger" style="width:${t.acc}%"></div></div>
            </div>
          `).join('') : `
            <div class="sc-box" style="color:var(--muted);font-size:13px;">
              ${qs.totalAnswered === 0
                ? 'Bạn chưa làm bài Quiz nào. Hãy thử <strong>Quiz nhanh 10 câu</strong> hoặc <strong>Quiz tổng hợp 20 câu</strong> để hệ thống chẩn đoán chủ đề còn yếu!'
                : 'Tuyệt vời! Hiện không có chủ đề nào dưới 75% độ chính xác.'}
            </div>
          `}
        </div>

        <div class="card">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;">
            <div>
              <h3 style="font-size:15.5px;">Phân bổ ưu tiên ôn tập (Nhóm A · B · C)</h3>
              <p style="font-size:12px;color:var(--muted);">Tập trung tối đa vào Nhóm A — những chức năng TV1 trực tiếp code.</p>
            </div>
            <button class="btn xs soft" data-view="focus">Xem chi tiết</button>
          </div>
          ${['A', 'B', 'C'].map(p => {
            const pOral = ORAL.filter(q => q.priority === p);
            const pKnown = pOral.filter(q => store.ratings[q.id] === 'known').length;
            const pQuiz = QUIZ.filter(q => q.priority === p).length;
            const pct = pOral.length ? Math.round((pKnown / pOral.length) * 100) : 0;
            return `
              <div style="margin-bottom:12px;">
                <div style="display:flex;justify-content:space-between;font-size:12.5px;gap:8px;">
                  <span><strong>${PRIORITY_LABELS[p]}</strong></span>
                  <span>${pKnown}/${pOral.length} vấn đáp · ${pQuiz} Quiz</span>
                </div>
                <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;flex-wrap:wrap;gap:10px;">
          <div>
            <h3 style="font-size:16px;">Tiến độ theo từng tuần (Tuần 6 – Tuần 15)</h3>
            <p style="font-size:12.5px;color:var(--muted);">Nhấn vào từng tuần để mở nhiệm vụ chi tiết, file Java, câu hỏi vấn đáp và Quiz riêng của tuần đó.</p>
          </div>
          <button class="btn xs" data-view="roadmap">Mở lộ trình chi tiết →</button>
        </div>
        <div class="grid-5">
          ${weeks.map(w => {
            const wp = weekOralProgress(w.week);
            return `
              <button class="week-tab" data-open-week="${w.week}">
                <div class="wt-top"><span>TUẦN ${w.week}</span><span>${wp.known}/${wp.total} ✓</span></div>
                <div class="wt-title">${esc(w.title)}</div>
                <div style="font-size:11px;color:var(--muted);margin-top:4px;">${wp.quizCnt} câu Quiz</div>
                <div class="progress-track" style="height:5px;"><div class="progress-fill" style="width:${wp.pct}%"></div></div>
              </button>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  // ==================== VIEW 1B: THEORY HUB (LÝ THUYẾT – KIẾN THỨC CẦN NẮM VỮNG) ====================
  function theoryLevelBadge(level) {
    if (level === 'BẮT BUỘC') return '<span class="badge rose">BẮT BUỘC</span>';
    if (level === 'QUAN TRỌNG') return '<span class="badge amber">QUAN TRỌNG</span>';
    return '<span class="badge violet">MỞ RỘNG</span>';
  }

  function renderTheory() {
    const ts = getTheoryStats();
    const tf = state.theoryFilter;
    const filteredLessons = THEORY_LESSONS.filter(l => {
      if (tf === 'all') return true;
      if (tf === 'review') return store.theoryStatus[l.id] === 'review';
      return l.level === tf;
    });
    const lesson = findLesson(state.activeTheoryId) || filteredLessons[0] || THEORY_LESSONS[0];
    if (!lesson) return '<div class="card">Chưa có dữ liệu lý thuyết.</div>';

    const curIdx = THEORY_LESSONS.findIndex(x => x.id === lesson.id);
    const prevL = curIdx > 0 ? THEORY_LESSONS[curIdx - 1] : null;
    const nextL = curIdx < THEORY_LESSONS.length - 1 ? THEORY_LESSONS[curIdx + 1] : null;
    const st = store.theoryStatus[lesson.id];
    const relOral = ORAL.filter(q => q.theoryId === lesson.id);
    const relQuiz = QUIZ.filter(q => q.theoryId === lesson.id);
    const chQuizCount = QUIZ.filter(q => q.chapterId === lesson.chapterId).length;

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">LÝ THUYẾT – KIẾN THỨC CẦN NẮM VỮNG · 5 CHƯƠNG · ${THEORY_LESSONS.length} BÀI HỌC</div>
          <h1>Hệ thống Lý thuyết Java theo Dự án TV1</h1>
          <p>Học từ bản chất → ví dụ minh họa đơn giản → đối chiếu trực tiếp source code dự án → luyện câu hỏi vấn đáp &amp; làm Quiz kiểm chứng.</p>
        </div>
        <div style="display:flex;gap:7px;flex-wrap:wrap;">
          ${[
            ['all', `Tất cả (${THEORY_LESSONS.length})`],
            ['BẮT BUỘC', `Bắt buộc (${THEORY_LESSONS.filter(x => x.level === 'BẮT BUỘC').length})`],
            ['QUAN TRỌNG', `Quan trọng (${THEORY_LESSONS.filter(x => x.level === 'QUAN TRỌNG').length})`],
            ['MỞ RỘNG', `Mở rộng (${THEORY_LESSONS.filter(x => x.level === 'MỞ RỘNG').length})`],
            ['review', `Cần ôn (${ts.review})`]
          ].map(([k, lbl]) => `<button class="btn xs ${tf === k ? 'primary' : ''}" data-theory-filter="${k}">${lbl}</button>`).join('')}
        </div>
      </div>

      <div class="theory-layout">
        <!-- Left Curriculum Sidebar -->
        <aside class="theory-nav" aria-label="Danh sách chương và bài học">
          <div style="margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid var(--line);">
            <div style="display:flex;justify-content:space-between;font-size:12px;">
              <strong>Tiến độ toàn khóa</strong>
              <strong style="color:var(--primary);">${ts.done}/${ts.total} bài (${ts.pct}%)</strong>
            </div>
            <div class="progress-track" style="height:6px;"><div class="progress-fill" style="width:${ts.pct}%"></div></div>
          </div>

          ${THEORY_CHAPTERS.map(ch => {
            const chLessons = filteredLessons.filter(l => l.chapterId === ch.id);
            if (!chLessons.length) return '';
            const allCh = THEORY_LESSONS.filter(l => l.chapterId === ch.id);
            const chDone = allCh.filter(l => store.theoryStatus[l.id] === 'done').length;
            const chPct = allCh.length ? Math.round((chDone / allCh.length) * 100) : 0;
            return `
              <div class="th-chapter">
                <div class="th-ch-head">
                  <div class="th-ch-title">${esc(ch.title)}</div>
                  <span style="font:600 10.5px var(--mono);color:var(--muted);flex-shrink:0;">${chDone}/${allCh.length}</span>
                </div>
                <div class="progress-track" style="height:4px;margin:4px 0 6px;"><div class="progress-fill" style="width:${chPct}%"></div></div>
                ${chLessons.map(l => {
                  const lst = store.theoryStatus[l.id];
                  return `
                    <button class="th-lesson-btn ${l.id === lesson.id ? 'active' : ''}" data-select-theory="${l.id}">
                      <span class="th-num">${l.order}</span>
                      <span style="line-height:1.4;">${esc(l.title)}</span>
                      <span class="th-status-dot">${lst === 'done' ? '<span style="color:var(--emerald);">✓</span>' : lst === 'review' ? '<span style="color:var(--amber);">↻</span>' : ''}</span>
                    </button>`;
                }).join('')}
              </div>`;
          }).join('') || '<p style="font-size:12.5px;color:var(--muted);">Không có bài học nào trong bộ lọc này.</p>'}
        </aside>

        <!-- Main Theory Reading Panel -->
        <article class="theory-article">
          <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
            <div>
              <div class="eyebrow">${esc(lesson.chapterTitle)} · BÀI ${lesson.order}</div>
              <h2 style="font-size:22px;color:var(--navy);margin:5px 0 8px;line-height:1.35;">${esc(lesson.title)}</h2>
              <div style="display:flex;flex-wrap:wrap;gap:6px;align-items:center;">
                ${theoryLevelBadge(lesson.level)}
                <span class="badge blue">${esc(lesson.weeks)}</span>
                <span class="badge">⏱ ${esc(lesson.readTime)}</span>
                <span class="badge">${relOral.length} câu vấn đáp</span>
                <span class="badge emerald">${relQuiz.length} câu Quiz</span>
              </div>
            </div>
            <div style="display:flex;gap:7px;flex-wrap:wrap;">
              <button class="btn emerald sm ${st === 'done' ? 'active' : ''}" data-theory-status="done" data-tid="${lesson.id}">
                ${st === 'done' ? '✓ Đã hoàn thành' : '✓ Đánh dấu hoàn thành'}
              </button>
              <button class="btn amber sm ${st === 'review' ? 'active' : ''}" data-theory-status="review" data-tid="${lesson.id}">
                ${st === 'review' ? '↻ Đang cần ôn lại' : '↻ Cần xem lại'}
              </button>
              ${relQuiz.length ? `<button class="btn primary sm" data-start-lesson-quiz="${lesson.id}">☑ Làm Quiz bài này (${relQuiz.length})</button>` : ''}
            </div>
          </div>

          <p style="margin-top:12px;font-size:14px;color:var(--muted);">${fmtText(lesson.summaryLine)}</p>

          <!-- In-lesson TOC -->
          <nav class="theory-toc" aria-label="Mục lục bài học">
            <a class="toc-link" href="#sec-overview">3.1 Tổng quan</a>
            <a class="toc-link" href="#sec-essence">3.2 Bản chất chi tiết</a>
            <a class="toc-link" href="#sec-example">3.3 Ví dụ minh họa</a>
            <a class="toc-link" href="#sec-project">3.4 Áp dụng vào dự án</a>
            <a class="toc-link" href="#sec-pitfalls">3.5 Lỗi thường gặp</a>
            <a class="toc-link" href="#sec-summary">3.6 Tóm tắt &amp; Ghi nhớ</a>
            <a class="toc-link" href="#sec-practice-loop">Câu hỏi &amp; Quiz</a>
          </nav>

          <!-- 3.1 Tổng quan -->
          <details open class="theory-sec" id="sec-overview">
            <summary>3.1. Tổng quan — Hiểu vấn đề trước khi đọc code</summary>
            <div class="theory-sec-body">
              <div class="grid-2" style="margin-bottom:12px;">
                <div class="sc-box"><h4>Khái niệm là gì?</h4><p>${fmtText(lesson.overview.what)}</p></div>
                <div class="sc-box"><h4>Giải quyết vấn đề gì?</h4><p>${fmtText(lesson.overview.problem)}</p></div>
                <div class="sc-box"><h4>Tại sao lập trình viên cần dùng?</h4><p>${fmtText(lesson.overview.whyNeed)}</p></div>
                <div class="sc-box"><h4>Dùng trong trường hợp nào?</h4><p>${fmtText(lesson.overview.whenUse)}</p></div>
              </div>
              <div class="callout info" style="margin-top:0;">
                <strong>💡 Ví dụ đời thường dễ hình dung</strong>
                ${fmtText(lesson.overview.analogy)}
              </div>
              <p style="margin-top:10px;font-size:13.5px;"><strong>Liên hệ với các bài khác:</strong> ${fmtText(lesson.overview.relations)}</p>
            </div>
          </details>

          <!-- 3.2 Giải thích bản chất -->
          <details open class="theory-sec" id="sec-essence">
            <summary>3.2. Giải thích bản chất &amp; Cơ chế hoạt động chi tiết</summary>
            <div class="theory-sec-body">
              <p style="white-space:pre-line;"><strong>Cơ chế bên trong Java / JVM:</strong><br>${fmtText(lesson.essence.mechanism)}</p>
              <div class="grid-2" style="margin:12px 0;">
                <div class="sc-box">
                  <h4>Thành phần cấu tạo &amp; Vai trò</h4>
                  <ul class="list-clean">${lesson.essence.components.map(c => `<li>${fmtText(c)}</li>`).join('')}</ul>
                </div>
                <div class="sc-box">
                  <h4>Quy trình hoạt động từng bước</h4>
                  <ul class="list-clean">${lesson.essence.steps.map(s => `<li>${fmtText(s)}</li>`).join('')}</ul>
                </div>
              </div>
              <div class="callout warn" style="margin-top:0;">
                <strong>Quy tắc &amp; Nguyên lý bắt buộc phải nhớ</strong>
                <ul class="list-clean" style="color:#78350f;">${lesson.essence.rules.map(r => `<li>${fmtText(r)}</li>`).join('')}</ul>
              </div>
              <div class="grid-2" style="margin-top:11px;">
                <div class="sc-box"><h4>Ưu điểm &amp; Nhược điểm</h4><p>${fmtText(lesson.essence.prosCons)}</p></div>
                <div class="sc-box"><h4>Khi nào KHÔNG nên sử dụng?</h4><p>${fmtText(lesson.essence.whenNot)}</p></div>
              </div>
            </div>
          </details>

          <!-- 3.3 Ví dụ minh họa -->
          <details open class="theory-sec" id="sec-example">
            <summary>3.3. Ví dụ minh họa (Code mẫu ngoài dự án — Đúng vs Chưa tốt)</summary>
            <div class="theory-sec-body">
              <span class="badge amber" style="margin-bottom:8px;">⚠ ${esc(lesson.example.note)}</span>
              <div class="grid-2">
                <div>
                  <div style="font:700 11.5px var(--mono);color:var(--emerald);margin-bottom:4px;">✓ CÁCH LÀM ĐÚNG (NÊN DÙNG)</div>
                  <div class="code-card" style="margin:0;"><pre class="code-pre">${renderCodeHtml(lesson.example.goodCode, 1)}</pre></div>
                </div>
                <div>
                  <div style="font:700 11.5px var(--mono);color:var(--rose);margin-bottom:4px;">✕ CÁCH LÀM CHƯA TỐT / DỄ GÂY LỖI</div>
                  <div class="code-card" style="margin:0;border-color:#7f1d1d;"><pre class="code-pre">${renderCodeHtml(lesson.example.badCode, 1)}</pre></div>
                </div>
              </div>
              <div class="sc-box" style="margin-top:12px;">
                <h4>Giải thích từng khối lệnh quan trọng</h4>
                <ul class="list-clean">${lesson.example.explanation.map(x => `<li>${fmtText(x)}</li>`).join('')}</ul>
                <div style="margin-top:8px;padding:7px 10px;background:#0f172a;color:#86efac;border-radius:6px;font:12px var(--mono);overflow-x:auto;">
                  Output / Kết quả: ${esc(lesson.example.output)}
                </div>
              </div>
            </div>
          </details>

          <!-- 3.4 Áp dụng vào dự án -->
          <details open class="theory-sec" id="sec-project">
            <summary>3.4. Áp dụng trực tiếp vào dự án Java Auction (Code thật 100%)</summary>
            <div class="theory-sec-body">
              <span class="badge emerald" style="margin-bottom:6px;">✓ TRÍCH NGUYÊN VĂN TỪ SOURCE CODE DỰ ÁN</span>
              <p style="margin-top:6px;"><strong>Vai trò trong dự án:</strong> ${fmtText(lesson.project.role)}</p>
              ${renderCodeBlock(lesson.project.ref)}
              <div class="sc-box" style="margin-top:10px;">
                <h4>Phân tích cách đoạn code hoạt động từng bước</h4>
                <ul class="list-clean">${lesson.project.stepByStep.map(s => `<li>${fmtText(s)}</li>`).join('')}</ul>
              </div>
              <div class="grid-2" style="margin-top:10px;">
                <div class="callout info" style="margin-top:0;"><strong>Vì sao nhóm chọn cách triển khai này?</strong>${fmtText(lesson.project.whyTeamChose)}</div>
                <div class="callout warn" style="margin-top:0;"><strong>Phương án thay thế &amp; So sánh</strong>${fmtText(lesson.project.alternatives)}</div>
              </div>
            </div>
          </details>

          <!-- 3.5 Lỗi & nhầm lẫn thường gặp -->
          <details open class="theory-sec" id="sec-pitfalls">
            <summary>3.5. Những lỗi &amp; nhầm lẫn thường gặp khi đi vấn đáp</summary>
            <div class="theory-sec-body">
              ${lesson.pitfalls.map(pf => `
                <div class="pitfall-row">
                  <div class="pf-bad"><strong>✕ Dễ nhầm / Sai:</strong><br>${fmtText(pf.wrong)}</div>
                  <div class="pf-good"><strong>✓ Bản chất đúng:</strong><br>${fmtText(pf.right)}</div>
                </div>`).join('')}
            </div>
          </details>

          <!-- 3.6 Tóm tắt & Ghi nhớ nhanh -->
          <details open class="theory-sec" id="sec-summary">
            <summary>3.6. Tóm tắt kiến thức &amp; Ghi nhớ nhanh trước giờ thi</summary>
            <div class="theory-sec-body">
              <ul class="list-clean" style="margin-bottom:12px;">${lesson.takeaways.map(t => `<li>${fmtText(t)}</li>`).join('')}</ul>
              ${lesson.diagram ? `
                <div class="diagram-box" style="margin-bottom:12px;">
                  <div class="eyebrow" style="margin-bottom:8px;">SƠ ĐỒ TƯ DUY / QUAN HỆ NHANH</div>
                  <div class="mermaid-render" data-mermaid="${esc(lesson.diagram)}"><div class="mermaid-fallback">${esc(lesson.diagram)}</div></div>
                </div>` : ''}
              <div class="callout success" style="margin-top:0;">
                <strong>⚡ Ghi nhớ 30 giây trước khi vào phòng vấn đáp</strong>
                ${fmtText(lesson.quickTip)}
              </div>
            </div>
          </details>

          <!-- Bottom Connected Practice Loop -->
          <div id="sec-practice-loop" class="sc-box" style="margin-top:18px;background:var(--primary-soft);border-color:var(--primary-border);">
            <div style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin-bottom:10px;">
              <div>
                <h4 style="font-size:12.5px;">Kiểm tra mức độ hiểu Bài ${lesson.order} (Lý thuyết → Vấn đáp → Quiz)</h4>
                <p style="font-size:12.5px;color:var(--muted);">Ôn câu hỏi vấn đáp bên dưới rồi bấm làm Quiz để tự kiểm chứng.</p>
              </div>
              <div style="display:flex;gap:7px;flex-wrap:wrap;">
                ${relQuiz.length ? `<button class="btn primary sm" data-start-lesson-quiz="${lesson.id}">☑ Làm Quiz bài này (${relQuiz.length} câu)</button>` : ''}
                ${chQuizCount ? `<button class="btn soft sm" data-start-chapter-quiz="${lesson.chapterId}">☑ Làm Quiz cả Chương (${chQuizCount} câu)</button>` : ''}
              </div>
            </div>
            <div style="display:grid;gap:6px;max-height:260px;overflow-y:auto;">
              ${relOral.map(q => `
                <button class="btn xs" style="justify-content:space-between;text-align:left;font-weight:500;" data-jump-oral="${q.id}">
                  <span><strong>[${q.id.toUpperCase()}]</strong> ${esc(q.title)}</span>
                  <span class="badge ${store.ratings[q.id] === 'known' ? 'emerald' : 'blue'}">${store.ratings[q.id] === 'known' ? '✓ Nắm vững' : 'Tuần ' + q.week}</span>
                </button>`).join('')}
            </div>
          </div>

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:18px;padding-top:14px;border-top:1px solid var(--line);gap:10px;flex-wrap:wrap;">
            <button class="btn sm" ${prevL ? `data-select-theory="${prevL.id}"` : 'disabled'}>← ${prevL ? 'Bài ' + prevL.order + ': ' + esc(prevL.title.slice(0, 32)) + '…' : 'Bài đầu tiên'}</button>
            <button class="btn primary sm" ${nextL ? `data-select-theory="${nextL.id}"` : 'disabled'}>${nextL ? 'Bài ' + nextL.order + ': ' + esc(nextL.title.slice(0, 32)) + '…' : 'Đã hết chương trình'} →</button>
          </div>
        </article>
      </div>
    `;
  }

  // ==================== VIEW 2: ROADMAP (WEEKS 6-15) ====================
  function renderRoadmap() {
    const w = weeks.find(x => x.week === state.activeWeek) || weeks[0];
    const isDone = Boolean(store.weekDone[w.week]);
    const wOral = ORAL.filter(q => q.week === w.week);
    const wQuizCount = QUIZ.filter(q => q.week === w.week).length;

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">LỘ TRÌNH CÔNG VIỆC TV1 · KE_HOACH_BTL_THEO_PDF.MD</div>
          <h1>Timeline Tuần 6 – Tuần 15</h1>
          <p>Phân rạch ròi nhiệm vụ TV1 từng tuần và ranh giới phối hợp với TV2, TV3, TV4.</p>
        </div>
        <button class="btn ${isDone ? 'emerald active' : 'emerald'} sm" data-toggle-week-done="${w.week}">
          ${isDone ? '✓ Đã hoàn tất ôn tuần ' + w.week : 'Đánh dấu ôn xong tuần ' + w.week}
        </button>
      </div>

      <div class="week-tabs">
        ${weeks.map(item => {
          const wp = weekOralProgress(item.week);
          return `
            <button class="week-tab ${item.week === w.week ? 'active' : ''}" data-select-week="${item.week}">
              <div class="wt-top"><span>TUẦN ${item.week} ${store.weekDone[item.week] ? '★' : ''}</span><span>${wp.known}/${wp.total}</span></div>
              <div class="wt-title">${esc(item.title)}</div>
            </button>`;
        }).join('')}
      </div>

      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;">
          <div>
            <span class="badge blue">TUẦN ${w.week}</span>
            <span class="badge">${wOral.length} câu vấn đáp</span>
            <span class="badge emerald">${wQuizCount} câu Quiz</span>
            <h2 style="font-size:21px;margin-top:8px;">${esc(w.title)}</h2>
            <p style="color:var(--muted);font-size:13.5px;margin-top:3px;">${esc(w.subtitle)}</p>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn primary sm" data-start-week-quiz="${w.week}">☑ Làm Quiz Tuần ${w.week} (${wQuizCount} câu)</button>
            <button class="btn soft sm" data-practice-week="${w.week}">◷ Vấn đáp Tuần ${w.week}</button>
          </div>
        </div>

        <div class="callout info" style="margin-top:14px;">
          <strong>1. Nhiệm vụ TV1 được giao (trích đúng kế hoạch)</strong>
          ${esc(w.planQuote)}
        </div>
        <div class="callout warn">
          <strong>Ranh giới TV1 vs TV2 / TV3 / TV4 trong tuần ${w.week}</strong>
          ${esc(w.boundaryNote)}
        </div>

        <div class="grid-2" style="margin-top:14px;">
          <div class="sc-box"><h4>2. Mục tiêu cần đạt</h4><ul class="list-clean">${w.goals.map(g => `<li>${esc(g)}</li>`).join('')}</ul></div>
          <div class="sc-box"><h4>3. Các chức năng đã triển khai</h4><ul class="list-clean">${w.features.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
          <div class="sc-box"><h4>5. Class & Method quan trọng</h4><ul class="list-clean">${w.keyClasses.map(k => `<li><strong><code>${esc(k.cls)}</code></strong>: ${esc(k.methods)}</li>`).join('')}</ul></div>
          <div class="sc-box"><h4>6. Kiến thức Java cần hiểu</h4><ul class="list-clean">${w.javaKnowledge.map(k => `<li>${esc(k)}</li>`).join('')}</ul></div>
        </div>

        <div style="margin-top:16px;">
          <h4 style="font-size:12.5px;text-transform:uppercase;color:var(--primary);margin-bottom:8px;">4. File Java & tài liệu liên quan (nhấn xem mã nguồn thật)</h4>
          <div>${w.files.map(fp => `<button class="file-chip" data-open-file="${esc(fp)}" title="${esc(fp)}"><span>${sourceFiles[fp] ? '📄' : '🔗'}</span><span>${esc(fp.split('/').pop())}</span></button>`).join('')}</div>
        </div>

        <div class="grid-2" style="margin-top:16px;">
          <div class="sc-box">
            <h4>7. Câu hỏi vấn đáp tuần ${w.week} (${wOral.length} câu)</h4>
            <div style="display:grid;gap:7px;margin-top:8px;max-height:290px;overflow-y:auto;">
              ${wOral.map(q => `
                <button class="btn xs" style="justify-content:space-between;text-align:left;font-weight:500;" data-jump-oral="${q.id}">
                  <span><strong>[${q.id.toUpperCase()}]</strong> ${esc(q.title)}</span>
                  <span class="badge ${store.ratings[q.id] === 'known' ? 'emerald' : q.priority === 'A' ? 'rose' : ''}">${store.ratings[q.id] === 'known' ? '✓' : q.priority}</span>
                </button>`).join('')}
            </div>
          </div>
          <div class="sc-box">
            <h4>8. Tình huống thực tế trọng điểm</h4>
            <ul class="list-clean">${w.scenarios.map(s => `<li>${esc(s)}</li>`).join('')}</ul>
            <button class="btn soft xs" style="margin-top:10px;" data-view="scenarios">Mở 10 tình huống thực tế →</button>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== VIEW 3: PRIORITY FOCUS GUIDE (A / B / C) ====================
  function renderFocus() {
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">PHÂN LOẠI TRỌNG TÂM KIẾN THỨC ÔN TẬP</div>
          <h1>Kiến thức trọng tâm (Nhóm A · B · C)</h1>
          <p>Không biến ôn tập thành giáo trình Java tổng quát — tập trung đúng những gì TV1 thực sự triển khai, những phần phối hợp trực tiếp và những điểm phản biện có cơ sở.</p>
        </div>
      </div>

      <div class="callout warn" style="margin-top:0;margin-bottom:18px;">
        <strong>Lưu ý đánh giá mức độ ưu tiên</strong>
        ${esc(focusGuide.disclaimer)}
      </div>

      <div style="display:grid;gap:16px;margin-bottom:18px;">
        ${focusGuide.groups.map(g => {
          const gOral = ORAL.filter(q => q.priority === g.id);
          const gKnown = gOral.filter(q => store.ratings[q.id] === 'known').length;
          const gQuiz = QUIZ.filter(q => q.priority === g.id);
          const pct = gOral.length ? Math.round((gKnown / gOral.length) * 100) : 0;
          return `
            <div class="card" style="border-top:4px solid ${g.id === 'A' ? 'var(--rose)' : g.id === 'B' ? 'var(--amber)' : 'var(--violet)'};">
              <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;margin-bottom:10px;">
                <div>
                  ${priorityBadge(g.id)} <span class="badge">${esc(g.badge)}</span>
                  <h2 style="font-size:19px;margin-top:7px;">${esc(g.title)}</h2>
                  <p style="font-size:13.5px;color:var(--muted);margin-top:3px;">${esc(g.description)}</p>
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;">
                  <button class="btn soft sm" data-filter-oral-priority="${g.id}">Xem ${gOral.length} câu vấn đáp (${gKnown} ✓)</button>
                  <button class="btn primary sm" data-start-priority-quiz="${g.id}">☑ Làm Quiz Nhóm ${g.id} (${gQuiz.length} câu)</button>
                </div>
              </div>
              <div class="progress-track" style="margin-bottom:12px;"><div class="progress-fill" style="width:${pct}%"></div></div>
              <ul class="list-clean">${g.items.map(it => `<li>${esc(it)}</li>`).join('')}</ul>
            </div>`;
        }).join('')}
      </div>

      <div class="card">
        <h3 style="margin-bottom:10px;">Phân loại theo mức độ ưu tiên dễ bị hỏi</h3>
        <div class="grid-3">
          ${[
            ['high', 'Rất dễ bị hỏi', 'Chức năng TV1 trực tiếp code, method cốt lõi, invariant, phân quyền, khử trùng UUID chart.', 'blue'],
            ['medium', 'Có khả năng bị hỏi', 'Giải thích luồng liên kết giữa TV1 ↔ TV2/TV3/TV4, cơ chế lock, DTO, exception mapping, UI binding.', 'amber'],
            ['deep', 'Câu hỏi đào sâu', 'Phản biện hiệu năng (PBKDF2 trong lock, N+1), OCP Factory, hướng mở rộng & giới hạn hiện tại.', 'violet']
          ].map(([key, title, desc, color]) => {
            const oCnt = ORAL.filter(q => q.likelihood === key).length;
            const qCnt = QUIZ.filter(q => q.likelihood === key).length;
            return `
              <div class="sc-box">
                <span class="badge ${color}" style="margin-bottom:6px;">${title}</span>
                <p style="font-size:13px;color:var(--ink-2);margin-bottom:10px;">${desc}</p>
                <div style="display:flex;justify-content:space-between;align-items:center;">
                  <span style="font-size:12px;color:var(--muted);">${oCnt} vấn đáp · ${qCnt} Quiz</span>
                  <button class="btn xs soft" data-filter-oral-like="${key}">Lọc câu hỏi →</button>
                </div>
              </div>`;
          }).join('')}
        </div>
      </div>
    `;
  }

  // ==================== VIEW 4: BACKEND & CODE EXPLORER ====================
  function renderBackend() {
    const isExplorer = state.backendTab === 'explorer';
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">KIẾN THỨC BACKEND CHUYÊN SÂU & TRUY VẾT MÃ NGUỒN</div>
          <h1>Backend &amp; Code Explorer</h1>
          <p>Phân tích kiến trúc, sơ đồ Mermaid UML/Flowchart và đọc trực tiếp toàn bộ ${Object.keys(sourceFiles).length} file Java thật trong dự án.</p>
        </div>
        <div style="display:flex;gap:8px;">
          <button class="btn ${!isExplorer ? 'primary' : ''} sm" data-backend-tab="modules">7 Chuyên đề Backend</button>
          <button class="btn ${isExplorer ? 'primary' : ''} sm" data-backend-tab="explorer">Code Explorer (${Object.keys(sourceFiles).length} file)</button>
        </div>
      </div>
      ${isExplorer ? renderCodeExplorer() : renderBackendModules()}
    `;
  }

  function renderBackendModules() {
    const m = modules.find(x => x.id === state.activeModule) || modules[0];
    const modOral = ORAL.filter(q => q.moduleId === m.id);
    return `
      <div class="module-tabs">
        ${modules.map((mod, idx) => `<button class="mod-tab ${mod.id === m.id ? 'active' : ''}" data-select-module="${mod.id}">${idx + 1}. ${esc(mod.title.split('(')[0].trim())}</button>`).join('')}
      </div>
      <div class="card">
        <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
          <div>
            <span class="badge blue">${esc(m.badge)}</span>
            <span class="badge mono">${esc(m.weeks)}</span>
            <span class="badge">${modOral.length} câu vấn đáp</span>
            <h2 style="font-size:21px;margin-top:6px;">${esc(m.title)}</h2>
          </div>
          <button class="btn soft sm" data-practice-module="${m.id}">◷ Vấn đáp chuyên đề này</button>
        </div>

        <h3 style="font-size:15px;margin:14px 0 8px;">1. Tổng quan chức năng</h3>
        <div class="grid-2">
          <div class="sc-box"><h4>Chức năng dùng để làm gì?</h4><p>${esc(m.summary.purpose)}</p></div>
          <div class="sc-box"><h4>Giải quyết vấn đề gì?</h4><p>${esc(m.summary.problem)}</p></div>
          <div class="sc-box"><h4>Đầu vào &amp; Đầu ra</h4><p>${esc(m.summary.io)}</p></div>
          <div class="sc-box"><h4>Thành phần tương tác</h4><p>${esc(m.summary.interactions)}</p></div>
        </div>

        <h3 style="font-size:15px;margin:18px 0 8px;">2. Kiến trúc &amp; Sơ đồ hoạt động</h3>
        <div class="grid-2">
          <div class="sc-box">
            <h4>Các class tham gia &amp; vai trò</h4>
            <ul class="list-clean">${m.architecture.classes.map(c => `<li><strong><code>${esc(c.name)}</code></strong>: ${esc(c.role)}</li>`).join('')}</ul>
          </div>
          <div class="sc-box">
            <h4>Quan hệ, Luồng gọi &amp; Dữ liệu</h4>
            <p><strong>Quan hệ:</strong> ${esc(m.architecture.relations)}</p>
            <p style="margin-top:6px;"><strong>Luồng gọi:</strong> ${esc(m.architecture.flow)}</p>
            <p style="margin-top:6px;"><strong>Dữ liệu:</strong> ${esc(m.architecture.dataFlow)}</p>
          </div>
        </div>

        <div class="diagram-box">
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px;">
            <span class="eyebrow">SƠ ĐỒ THỰC TẾ (MERMAID UML / FLOW)</span>
            <button class="btn xs" data-toggle-mmd="mmd-src-${m.id}">Xem mã Mermaid</button>
          </div>
          <div class="mermaid-render" id="mmd-render-${m.id}" data-mermaid="${esc(m.architecture.mermaid)}">
            <div class="mermaid-fallback">${esc(m.architecture.mermaid)}</div>
          </div>
          <pre class="mermaid-fallback" id="mmd-src-${m.id}" style="display:none;margin-top:10px;">${esc(m.architecture.mermaid)}</pre>
        </div>

        <h3 style="font-size:15px;margin:20px 0 8px;">3. Phân tích code thực tế từng dòng</h3>
        ${m.codeAnalyses.map((ca, i) => `
          <div style="margin-top:14px;padding-top:${i ? '14px' : '0'};border-top:${i ? '1px solid var(--line)' : '0'};">
            ${renderCodeBlock(ca)}
            <div class="grid-2" style="margin-top:10px;">
              <div class="sc-box">
                <h4>Nhiệm vụ &amp; Ý nghĩa từng dòng</h4>
                <p style="margin-bottom:6px;"><strong>Nhiệm vụ:</strong> ${esc(ca.what)}</p>
                <ul class="list-clean">${ca.lineByLine.map(l => `<li>${esc(l)}</li>`).join('')}</ul>
              </div>
              <div style="display:flex;flex-direction:column;gap:9px;">
                <div class="callout info" style="margin-top:0;"><strong>Vì sao viết vậy? (WHY)</strong>${esc(ca.why)}</div>
                <div class="callout warn" style="margin-top:0;"><strong>Nếu bỏ/đổi điều kiện? (WHAT IF)</strong>${esc(ca.whatIf)}</div>
                <div class="sc-box"><h4>Liên hệ Class / Method</h4><p>${esc(ca.links)}</p></div>
              </div>
            </div>
          </div>
        `).join('')}
      </div>
    `;
  }

  function renderCodeExplorer() {
    const allPaths = Object.keys(sourceFiles);
    const kw = norm(state.explorerSearch);
    const shownPaths = allPaths.filter(p => !kw || norm(p).includes(kw));
    if (!sourceFiles[state.explorerFile]) state.explorerFile = shownPaths[0] || allPaths[0];
    const curPath = state.explorerFile;
    const content = sourceFiles[curPath] || '';
    const relOral = ORAL.filter(q => q.codeRef?.path === curPath);
    const relQuiz = QUIZ.filter(q => q.codeRef?.path === curPath);

    return `
      <div class="explorer-grid">
        <div class="explorer-list">
          <input type="search" id="exp-search" value="${esc(state.explorerSearch)}" placeholder="Lọc tên file .java…" style="width:100%;padding:7px 9px;border-radius:7px;border:1px solid var(--line-2);margin-bottom:8px;font-size:12.5px;">
          ${shownPaths.map(fp => {
            const base = fp.split('/').pop();
            const cnt = ORAL.filter(q => q.codeRef?.path === fp).length + QUIZ.filter(q => q.codeRef?.path === fp).length;
            return `<button class="exp-file-btn ${fp === curPath ? 'active' : ''}" data-exp-file="${esc(fp)}" title="${esc(fp)}">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(base)}</span>
              ${cnt ? `<span style="opacity:.75;font-size:10.5px;">${cnt}</span>` : ''}
            </button>`;
          }).join('')}
        </div>

        <div class="card" style="padding:16px;">
          <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px;">
            <div>
              <div style="font:700 14px var(--mono);color:var(--navy);">${esc(curPath.split('/').pop())}</div>
              <div style="font:11.5px var(--mono);color:var(--muted);">${esc(curPath)}</div>
            </div>
            <div style="display:flex;gap:6px;flex-wrap:wrap;">
              <span class="badge blue">${relOral.length} câu vấn đáp</span>
              <span class="badge emerald">${relQuiz.length} câu Quiz</span>
              ${relQuiz.length ? `<button class="btn primary xs" data-start-file-quiz="${esc(curPath)}">Làm Quiz file này</button>` : ''}
            </div>
          </div>

          <div class="code-card" style="margin-top:8px;">
            <pre class="code-pre" style="max-height:460px;overflow:auto;">${renderCodeHtml(content, 1)}</pre>
          </div>

          ${relOral.length ? `
            <div style="margin-top:14px;">
              <h4 style="font-size:12px;text-transform:uppercase;color:var(--primary);margin-bottom:7px;">Câu hỏi vấn đáp liên quan trực tiếp đến file này</h4>
              <div style="display:grid;gap:6px;">
                ${relOral.map(q => `
                  <button class="btn xs" style="justify-content:space-between;text-align:left;font-weight:500;" data-jump-oral="${q.id}">
                    <span><strong>[${q.id.toUpperCase()}]</strong> ${esc(q.title)}</span>
                    <span class="badge">${q.codeRef.method}</span>
                  </button>`).join('')}
              </div>
            </div>` : ''}
        </div>
      </div>
    `;
  }

  // ==================== VIEW 5: ORAL QUESTION BANK (120 QUESTIONS) ====================
  function filteredOral() {
    const f = state.oralFilters;
    const kw = norm(f.search);
    return ORAL.filter(q => {
      if (f.week !== 'all' && q.week !== Number(f.week)) return false;
      if (f.module !== 'all' && q.moduleId !== f.module) return false;
      if (f.topic !== 'all' && q.topic !== f.topic) return false;
      if (f.group !== 'all' && q.group !== f.group) return false;
      if (f.level !== 'all' && q.level !== Number(f.level)) return false;
      if (f.priority !== 'all' && q.priority !== f.priority) return false;
      if (f.likelihood !== 'all' && q.likelihood !== f.likelihood) return false;
      if (f.status === 'known' && store.ratings[q.id] !== 'known') return false;
      if (f.status === 'review' && store.ratings[q.id] !== 'review') return false;
      if (f.status === 'unstudied' && store.ratings[q.id]) return false;
      if (f.status === 'important' && !store.important.includes(q.id)) return false;
      if (kw) {
        const hay = norm([q.id, q.title, q.hint, q.shortAnswer, q.topic, q.scope, q.codeRef?.file, q.codeRef?.path, q.codeRef?.cls, q.codeRef?.method].join(' '));
        if (!hay.includes(kw)) return false;
      }
      return true;
    });
  }

  function renderOralCard(q) {
    const ui = state.qUI[q.id] || { hint: false, answer: false, code: false };
    const rating = store.ratings[q.id];
    const isImp = store.important.includes(q.id);
    const lesson = findLesson(q.theoryId);
    return `
      <article class="q-card ${rating === 'known' ? 'is-known' : rating === 'review' ? 'is-review' : ''}" id="card-${q.id}">
        <div class="q-head">
          <span class="badge mono">${q.id.toUpperCase()}</span>
          <span class="badge blue">Tuần ${q.week}</span>
          ${priorityBadge(q.priority)}
          ${likelihoodBadge(q.likelihood)}
          <span class="badge violet">${esc(ORAL_GROUPS[q.group]?.split(':')[0] || q.group)}</span>
          <span class="badge">${esc(q.topic)}</span>
          <span class="badge mono">${esc(q.codeRef.file)}</span>
        </div>
        <h3 class="q-title">${esc(q.title)}</h3>
        <div class="q-actions">
          <button class="btn sm" data-q-toggle="hint" data-qid="${q.id}">${ui.hint ? 'Ẩn gợi ý' : '💡 Hiện gợi ý'}</button>
          <button class="btn primary sm" data-q-toggle="answer" data-qid="${q.id}">${ui.answer ? 'Ẩn đáp án' : '📖 Hiện đáp án'}</button>
          <button class="btn soft sm" data-q-toggle="code" data-qid="${q.id}">${ui.code ? 'Ẩn code liên quan' : '&lt;/&gt; Hiện code'}</button>
          ${lesson ? `<button class="btn sm" data-open-theory="${lesson.id}" title="${esc(lesson.title)}">📚 Lý thuyết (${lesson.order})</button>` : ''}
          <button class="btn emerald sm ${rating === 'known' ? 'active' : ''}" data-rate="known" data-qid="${q.id}">✓ Đã nắm vững</button>
          <button class="btn amber sm ${rating === 'review' ? 'active' : ''}" data-rate="review" data-qid="${q.id}">↻ Cần ôn lại</button>
          <button class="btn sm ${isImp ? 'amber active' : ''}" data-imp="${q.id}">${isImp ? '★ Quan trọng' : '☆ Quan trọng'}</button>
        </div>

        ${ui.hint ? `<div class="callout info"><strong>Gợi ý tư duy</strong>${esc(q.hint)}</div>` : ''}
        ${ui.code && !ui.answer ? `<div style="margin-top:10px;">${renderCodeBlock(q.codeRef)}</div>` : ''}

        ${ui.answer ? `
          <div class="answer-panel">
            <div style="margin-bottom:12px;">
              <span class="ans-label">1. Câu trả lời ngắn gọn (trả lời tự nhiên 2–5 câu)</span>
              <div class="ans-short">${esc(q.shortAnswer)}</div>
            </div>
            <div style="margin-bottom:12px;">
              <span class="ans-label">2. Giải thích chuyên sâu</span>
              <p style="font-size:13.5px;color:var(--ink-2);line-height:1.72;">${esc(q.deepExplanation)}</p>
            </div>
            <div style="margin-bottom:12px;">
              <span class="ans-label">3. Mã nguồn thực tế liên quan</span>
              ${renderCodeBlock(q.codeRef)}
            </div>
            <div class="grid-2">
              <div class="callout info" style="margin-top:0;">
                <strong>4. Giảng viên có thể hỏi tiếp</strong>
                <ul class="list-clean" style="color:#1e3a8a;">${q.followUps.map(x => `<li>${esc(x)}</li>`).join('')}</ul>
              </div>
              <div class="callout danger" style="margin-top:0;">
                <strong>5. Lưu ý lỗi dễ mắc</strong>
                ${esc(q.pitfall)}
              </div>
            </div>
            <div style="margin-top:11px;">
              <label style="display:block;font-size:11.5px;font-weight:700;color:var(--muted);margin-bottom:4px;">Ghi chú cá nhân (tự lưu):</label>
              <textarea class="practice-textarea" style="min-height:66px;" data-note-qid="${q.id}" placeholder="Ghi lại ý diễn đạt của riêng bạn...">${esc(store.notes[q.id] || '')}</textarea>
            </div>
          </div>` : ''}
      </article>`;
  }

  function renderBank() {
    const f = state.oralFilters;
    const list = filteredOral();
    const visible = list.slice(0, state.oralLimit);
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">NGÂN HÀNG CÂU HỎI VẤN ĐÁP CHUYÊN SÂU · ${ORAL.length} CÂU</div>
          <h1>Câu hỏi vấn đáp TV1</h1>
          <p>Hỗ trợ lọc đa chiều theo tuần, chức năng, chủ đề, nhóm câu hỏi, độ khó, mức độ ưu tiên (A/B/C), mức dễ bị hỏi và trạng thái học.</p>
        </div>
        <button class="btn sm" data-action="reset-oral-filters">Xóa bộ lọc</button>
      </div>

      <div class="filter-bar">
        <input type="search" id="f-search" value="${esc(f.search)}" placeholder="Tìm câu hỏi, class, method, file .java (VD: UserService, requireEditable, BidHistoryChart)...">
        <select id="f-priority"><option value="all">Mọi ưu tiên (A/B/C)</option><option value="A" ${f.priority==='A'?'selected':''}>Nhóm A · Rất quan trọng</option><option value="B" ${f.priority==='B'?'selected':''}>Nhóm B · Liên quan</option><option value="C" ${f.priority==='C'?'selected':''}>Nhóm C · Mở rộng</option></select>
        <select id="f-likelihood"><option value="all">Mọi mức dễ bị hỏi</option><option value="high" ${f.likelihood==='high'?'selected':''}>Rất dễ bị hỏi</option><option value="medium" ${f.likelihood==='medium'?'selected':''}>Có khả năng bị hỏi</option><option value="deep" ${f.likelihood==='deep'?'selected':''}>Câu hỏi đào sâu</option></select>
        <select id="f-group"><option value="all">Tất cả 5 nhóm</option>${Object.entries(ORAL_GROUPS).map(([k,v]) => `<option value="${k}" ${f.group===k?'selected':''}>${esc(v)}</option>`).join('')}</select>
        <select id="f-week"><option value="all">Tất cả tuần (6–15)</option>${weeks.map(w => `<option value="${w.week}" ${f.week===String(w.week)?'selected':''}>Tuần ${w.week}</option>`).join('')}</select>
        <select id="f-module"><option value="all">Tất cả chức năng</option>${modules.map(m => `<option value="${m.id}" ${f.module===m.id?'selected':''}>${esc(m.title.split('(')[0].trim())}</option>`).join('')}</select>
        <select id="f-topic"><option value="all">Mọi chủ đề</option>${ALL_ORAL_TOPICS.map(t => `<option value="${esc(t)}" ${f.topic===t?'selected':''}>${esc(t)}</option>`).join('')}</select>
        <select id="f-level"><option value="all">Mọi mức độ (L1–L3)</option><option value="1" ${f.level==='1'?'selected':''}>Level 1 · Cơ bản</option><option value="2" ${f.level==='2'?'selected':''}>Level 2 · Giải thích code</option><option value="3" ${f.level==='3'?'selected':''}>Level 3 · Phản biện & tình huống</option></select>
        <select id="f-status"><option value="all">Mọi trạng thái</option><option value="unstudied" ${f.status==='unstudied'?'selected':''}>Chưa học</option><option value="review" ${f.status==='review'?'selected':''}>Cần ôn lại</option><option value="known" ${f.status==='known'?'selected':''}>Đã nắm vững</option><option value="important" ${f.status==='important'?'selected':''}>★ Quan trọng</option></select>
      </div>

      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:13px;color:var(--muted);">
        <span>Đang hiển thị <strong id="oral-shown-cnt" style="color:var(--ink);">${visible.length}</strong> / <strong id="oral-total-cnt" style="color:var(--ink);">${list.length}</strong> câu phù hợp (tổng ${ORAL.length})</span>
        <button class="btn xs" data-action="collapse-all-oral">Thu gọn tất cả đáp án</button>
      </div>

      <div id="oral-list">
        ${visible.length ? visible.map(renderOralCard).join('') : `<div class="card" style="text-align:center;padding:36px;color:var(--muted);">Không có câu hỏi nào khớp bộ lọc.<br><button class="btn sm" style="margin-top:10px;" data-action="reset-oral-filters">Đặt lại bộ lọc</button></div>`}
      </div>
      ${list.length > visible.length ? `
        <div style="text-align:center;margin-top:14px;">
          <button class="btn soft" data-action="load-more-oral">Hiển thị thêm (${list.length - visible.length} câu còn lại)</button>
        </div>` : ''}
    `;
  }

  // ==================== VIEW 6: SCENARIOS ====================
  function renderScenarios() {
    const scOralCount = ORAL.filter(q => q.group === 'K4').length;
    const scQuizCount = QUIZ.filter(q => q.category === 'scenario').length;
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">TÌNH HUỐNG THỰC TẾ · PHÂN TÍCH 7 PHẦN</div>
          <h1>10 Tình huống thực tế trọng điểm</h1>
          <p>Trình bày thẳng thắn cả cách hệ thống hiện tại đang xử lý lẫn hạn chế và hướng cải thiện — không khẳng định cơ chế chưa có trong source code.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn primary sm" data-quick-quiz="scenario">☑ Làm Quiz tình huống (${scQuizCount} câu)</button>
          <button class="btn soft sm" data-filter-oral-group="K4">Xem ${scOralCount} câu vấn đáp tình huống</button>
        </div>
      </div>

      ${scenarios.map((sc, idx) => {
        const open = Boolean(state.scOpen[sc.id]);
        return `
          <article class="card" style="margin-bottom:14px;">
            <div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:8px;">
              <span class="badge rose">TÌNH HUỐNG #${idx + 1}</span>
              <span class="badge blue">Tuần ${sc.week}</span>
              <span class="badge">${esc(sc.scope)}</span>
              <span class="badge mono">${esc(sc.codeRef.file)}</span>
            </div>
            <h2 style="font-size:17.5px;color:var(--navy);margin-bottom:10px;">${esc(sc.title)}</h2>
            <div class="sc-box" style="background:var(--primary-soft);border-color:var(--primary-border);">
              <h4>1. Mô tả tình huống</h4>
              <p style="color:var(--navy);">${esc(sc.situation)}</p>
            </div>
            <div style="margin-top:11px;">
              <button class="btn ${open ? '' : 'primary'} sm" data-toggle-sc="${sc.id}">${open ? 'Ẩn phân tích' : 'Xem phân tích 7 bước & mã nguồn thật'}</button>
            </div>
            ${open ? `
              <div class="answer-panel">
                <div class="grid-2">
                  <div class="sc-box"><h4>2. Vấn đề kỹ thuật cần giải quyết</h4><p>${esc(sc.problem)}</p></div>
                  <div class="sc-box"><h4>3. Cách hệ thống hiện tại đang xử lý</h4><p>${esc(sc.currentHandling)}</p></div>
                </div>
                <div class="sc-box" style="margin-top:11px;">
                  <h4>4. Class và Method liên quan</h4>
                  <p style="font-family:var(--mono);font-size:12px;">${esc(sc.relatedClasses)}</p>
                </div>
                <div style="margin-top:11px;">
                  <span class="ans-label">5. Đoạn code thực tế liên quan</span>
                  ${renderCodeBlock(sc.codeRef)}
                </div>
                <div class="callout success"><strong>6. Cách trả lời mẫu khi giảng viên hỏi</strong>${esc(sc.howToAnswer)}</div>
                <div class="callout warn"><strong>7. Hạn chế hiện tại &amp; Hướng cải thiện (Trung thực theo source)</strong>${esc(sc.limitations)}</div>
              </div>` : ''}
          </article>`;
      }).join('')}
    `;
  }

  // ==================== VIEW 7: QUIZ ENGINE (6 MODES + PRACTICE/EXAM + RESULTS) ====================
  function buildQuizPool(mode, extra = {}) {
    if (mode === 'quick') return shuffle(QUIZ).slice(0, 10);
    if (mode === 'comprehensive') {
      // 20 questions prioritizing Group A (~13 A, ~5 B, ~2 C)
      const a = shuffle(QUIZ.filter(q => q.priority === 'A')).slice(0, 13);
      const b = shuffle(QUIZ.filter(q => q.priority === 'B')).slice(0, 5);
      const c = shuffle(QUIZ.filter(q => q.priority === 'C')).slice(0, 2);
      const picked = [...a, ...b, ...c];
      const used = new Set(picked.map(x => x.id));
      const fill = shuffle(QUIZ.filter(q => !used.has(q.id))).slice(0, Math.max(0, 20 - picked.length));
      return shuffle([...picked, ...fill]);
    }
    if (mode === 'topic') {
      const t = extra.topic || state.quizConfig.topic;
      return shuffle(QUIZ.filter(q => q.topic === t));
    }
    if (mode === 'week') {
      const w = Number(extra.week || state.quizConfig.week);
      return shuffle(QUIZ.filter(q => q.week === w));
    }
    if (mode === 'chapter') {
      const ch = extra.chapterId || state.quizConfig.chapterId;
      return shuffle(QUIZ.filter(q => q.chapterId === ch));
    }
    if (mode === 'lesson') {
      const tid = extra.theoryId;
      return shuffle(QUIZ.filter(q => q.theoryId === tid));
    }
    if (mode === 'scenario') return shuffle(QUIZ.filter(q => q.category === 'scenario'));
    if (mode === 'code') return shuffle(QUIZ.filter(q => q.category === 'code'));
    if (mode === 'priority') {
      const p = extra.priority || 'A';
      return shuffle(QUIZ.filter(q => q.priority === p));
    }
    if (mode === 'file') {
      return shuffle(QUIZ.filter(q => q.codeRef?.path === extra.file));
    }
    if (mode === 'mistakes') {
      const m = getSmartMistakeList(false).map(x => x.q);
      return shuffle(m);
    }
    if (mode === 'smart') {
      const smart = getSmartMistakeList(false).map(x => x.q);
      if (smart.length >= 10) return smart.slice(0, 15);
      const used = new Set(smart.map(x => x.id));
      const padA = shuffle(QUIZ.filter(q => !used.has(q.id) && q.priority === 'A')).slice(0, 10 - smart.length);
      return [...smart, ...padA];
    }
    return shuffle(QUIZ).slice(0, 10);
  }

  function startQuiz(mode, extra = {}) {
    const pool = buildQuizPool(mode, extra);
    if (!pool.length) {
      toast('Chưa có câu hỏi nào trong phạm vi đã chọn!');
      return;
    }
    if (state.quizRun?.timerId) clearInterval(state.quizRun.timerId);
    const modeNames = {
      quick: 'Quiz nhanh (10 câu)',
      topic: 'Quiz chủ đề: ' + (extra.topic || state.quizConfig.topic),
      week: 'Quiz Tuần ' + (extra.week || state.quizConfig.week),
      chapter: 'Quiz ' + (THEORY_CHAPTERS.find(c => c.id === (extra.chapterId || state.quizConfig.chapterId))?.title || 'theo Chương'),
      lesson: 'Quiz Bài ' + (findLesson(extra.theoryId)?.order || '') + ': ' + (findLesson(extra.theoryId)?.title || ''),
      comprehensive: 'Quiz tổng hợp (20 câu · Ưu tiên A)',
      scenario: 'Quiz tình huống thực tế',
      code: 'Quiz đọc hiểu code',
      priority: 'Quiz ưu tiên Nhóm ' + (extra.priority || 'A'),
      file: 'Quiz file: ' + (extra.file ? extra.file.split('/').pop() : ''),
      mistakes: 'Ôn lại các câu làm sai',
      smart: 'Ôn tập thông minh (Câu sai + Nhóm A)'
    };
    const gradingMode = extra.gradingMode || state.quizConfig.gradingMode;
    const useTimer = extra.useTimer !== undefined ? extra.useTimer : state.quizConfig.useTimer;

    state.quizRun = {
      mode,
      extra,
      modeLabel: modeNames[mode] || mode,
      gradingMode,
      useTimer,
      ids: pool.map(q => q.id),
      idx: 0,
      chosen: {},
      flagged: {},
      startedAt: Date.now(),
      elapsedSec: 0,
      submitted: false,
      showAllAnswers: false,
      recorded: false,
      timerId: useTimer ? setInterval(tickQuizTimer, 1000) : null
    };
    state.view = 'quiz';
    closeMobileSidebar();
    render(true);
  }

  function tickQuizTimer() {
    const run = state.quizRun;
    if (!run || run.submitted || !run.useTimer) return;
    run.elapsedSec = Math.floor((Date.now() - run.startedAt) / 1000);
    const el = $('#quiz-timer');
    if (el) el.textContent = '⏱ ' + formatDuration(run.elapsedSec);
  }

  function recordSingleAnswerStat(qid, isCorrect) {
    const cur = store.quizStats[qid] || { wrongCount: 0, rightCount: 0, lastWrongAt: null, resolved: false };
    if (isCorrect) {
      cur.rightCount = (cur.rightCount || 0) + 1;
    } else {
      cur.wrongCount = (cur.wrongCount || 0) + 1;
      cur.lastWrongAt = new Date().toISOString();
      cur.resolved = false;
    }
    store.quizStats[qid] = cur;
  }

  function submitQuiz() {
    const run = state.quizRun;
    if (!run || run.submitted) return;
    if (run.timerId) clearInterval(run.timerId);
    run.elapsedSec = Math.floor((Date.now() - run.startedAt) / 1000);
    run.submitted = true;

    let correct = 0;
    const wrongIds = [];
    const topicScore = {};
    run.ids.forEach(qid => {
      const q = QUIZ.find(x => x.id === qid);
      const sel = run.chosen[qid];
      const ok = sel === q.answer;
      if (ok) correct++;
      else wrongIds.push(qid);

      if (!topicScore[q.topic]) topicScore[q.topic] = { ok: 0, total: 0 };
      topicScore[q.topic].total++;
      if (ok) topicScore[q.topic].ok++;

      // Record per-question stats (only once per submission)
      if (!run.recorded && sel !== undefined) {
        recordSingleAnswerStat(qid, ok);
      }
    });
    run.recorded = true;

    const total = run.ids.length;
    const wrong = total - correct;
    const accuracy = total ? Math.round((correct / total) * 100) : 0;
    const score10 = total ? ((correct / total) * 10).toFixed(1) : '0.0';
    const weakTopics = Object.entries(topicScore)
      .filter(([, v]) => (v.ok / v.total) < 0.7)
      .map(([k]) => k);

    store.quizHistory.push({
      at: new Date().toISOString(),
      mode: run.mode,
      modeLabel: run.modeLabel,
      gradingMode: run.gradingMode,
      total,
      correct,
      wrong,
      accuracy,
      score10,
      durationSec: run.elapsedSec,
      weakTopics,
      wrongIds
    });
    saveStore();
    render(true);
  }

  function renderQuizExplanationBox(q, chosenIdx, hideCode = false) {
    const isOk = chosenIdx === q.answer;
    const lesson = findLesson(q.theoryId);
    return `
      <div class="callout ${isOk ? 'success' : 'danger'}" style="margin-top:14px;">
        <strong>${isOk ? '✓ Chính xác! ' : '✕ Chưa chính xác — '}Đáp án đúng là ${LETTERS[q.answer]}</strong>
        <p style="margin-top:4px;">${esc(q.explainRight)}</p>
      </div>
      <div class="sc-box" style="margin-top:10px;">
        <h4>Vì sao các phương án còn lại sai?</h4>
        <ul class="list-clean">
          ${[0, 1, 2, 3].filter(i => i !== q.answer).map(i => `
            <li><strong>${LETTERS[i]}:</strong> ${esc(q.wrongReasons[String(i)] || '')}</li>
          `).join('')}
        </ul>
      </div>
      ${lesson ? `
        <div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap;padding:9px 12px;border-radius:8px;background:var(--primary-soft);border:1px solid var(--primary-border);font-size:12.5px;">
          <span>📚 <strong>Lý thuyết liên quan:</strong> Bài ${lesson.order} — ${esc(lesson.title)}</span>
          <button class="btn soft xs" data-open-theory="${lesson.id}">Mở bài lý thuyết học lại →</button>
        </div>` : ''}
      ${(!hideCode && q.codeRef) ? `<div style="margin-top:10px;">${renderCodeBlock(q.codeRef)}</div>` : ''}
    `;
  }

  function renderQuiz() {
    if (state.quizRun && state.quizRun.submitted) return renderQuizResults();
    if (state.quizRun) return renderQuizActive();

    const c = state.quizConfig;
    const qs = getQuizOverallStats();
    const previewPool = buildQuizPool(c.mode);

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">HỆ THỐNG TRẮC NGHIỆM CHUYÊN SÂU · ${QUIZ.length} CÂU HỎI ĐỘC LẬP</div>
          <h1>Quiz luyện tập TV1</h1>
          <p>40% kiến thức &amp; chức năng TV1 · 25% đọc hiểu code thực tế · 20% tình huống thực tế · 15% Java Backend &amp; kiến trúc. Đáp án A/B/C/D cân bằng đều và có giải thích từng phương án sai.</p>
        </div>
        <button class="btn soft sm" data-view="quiz-topics">Xem ma trận theo chủ đề →</button>
      </div>

      <div class="quiz-shell">
        <div class="card">
          <h2 style="font-size:17px;margin-bottom:4px;">1. Chọn chế độ Quiz (7 chế độ)</h2>
          <p style="font-size:12.5px;color:var(--muted);margin-bottom:14px;">Mọi câu hỏi đều có đúng 1 đáp án duy nhất, bám sát mã nguồn thực tế và liên kết thẳng tới bài lý thuyết.</p>

          <div class="grid-3" style="margin-bottom:18px;">
            ${[
              ['quick', '⚡ 1. Quiz nhanh', '10 câu hỏi ngẫu nhiên, phù hợp kiểm tra nhanh và làm lại nhiều lần.'],
              ['topic', '⊞ 2. Quiz theo chủ đề', 'Chọn 1 trong 8 chủ đề thực sự dùng trong dự án (TV1, OOP, Code, Exception...).'],
              ['week', '📅 3. Quiz theo tuần', 'Kiểm tra sát nhiệm vụ TV1 từng tuần từ Tuần 6 đến Tuần 15.'],
              ['chapter', '📚 4. Quiz theo Chương lý thuyết', 'Kiểm tra ngay sau khi học xong 1 trong 5 chương lý thuyết.'],
              ['comprehensive', '🎯 5. Quiz tổng hợp', '20 câu đa chủ đề (Dễ/TB/Khó), ưu tiên kiến thức Nhóm A cốt lõi.'],
              ['scenario', '🔥 6. Quiz tình huống', '24 tình huống đấu giá thực tế — chọn hướng xử lý đúng nhất theo code.'],
              ['code', '💻 7. Quiz đọc code', '30 câu hiển thị trực tiếp đoạn mã thật kèm File, Class, Method.']
            ].map(([id, title, desc]) => `
              <button class="quiz-mode-card ${c.mode === id ? 'active' : ''}" data-qmode="${id}">
                <strong>${title}</strong>
                <small>${desc}</small>
              </button>`).join('')}
          </div>

          <div class="grid-3" style="margin-bottom:18px;">
            ${c.mode === 'chapter' ? `
              <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">
                Chọn chương lý thuyết
                <select id="qz-chapter" style="padding:8.5px;border-radius:8px;border:1px solid var(--line-2);">
                  ${THEORY_CHAPTERS.map(ch => `<option value="${ch.id}" ${c.chapterId === ch.id ? 'selected' : ''}>${esc(ch.title)} (${QUIZ.filter(q => q.chapterId === ch.id).length} câu)</option>`).join('')}
                </select>
              </label>` : ''}
            ${c.mode === 'topic' ? `
              <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">
                Chọn chủ đề
                <select id="qz-topic" style="padding:8.5px;border-radius:8px;border:1px solid var(--line-2);">
                  ${ALL_QUIZ_TOPICS.map(t => `<option value="${esc(t)}" ${c.topic === t ? 'selected' : ''}>${esc(t)} (${QUIZ.filter(q => q.topic === t).length} câu)</option>`).join('')}
                </select>
              </label>` : ''}

            ${c.mode === 'week' ? `
              <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">
                Chọn tuần (6–15)
                <select id="qz-week" style="padding:8.5px;border-radius:8px;border:1px solid var(--line-2);">
                  ${weeks.map(w => `<option value="${w.week}" ${Number(c.week) === w.week ? 'selected' : ''}>Tuần ${w.week} · ${esc(w.title)} (${QUIZ.filter(q => q.week === w.week).length} câu)</option>`).join('')}
                </select>
              </label>` : ''}

            <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">
              Chế độ chấm &amp; giải thích
              <select id="qz-grading" style="padding:8.5px;border-radius:8px;border:1px solid var(--line-2);">
                <option value="practice" ${c.gradingMode === 'practice' ? 'selected' : ''}>Luyện tập (xem ngay đúng/sai &amp; giải thích)</option>
                <option value="exam" ${c.gradingMode === 'exam' ? 'selected' : ''}>Kiểm tra (nộp bài xong mới xem đáp án)</option>
              </select>
            </label>

            <label style="display:flex;align-items:center;gap:9px;font-size:13px;font-weight:600;padding-top:20px;cursor:pointer;">
              <input type="checkbox" id="qz-timer" ${c.useTimer ? 'checked' : ''} style="width:16px;height:16px;accent-color:var(--primary);">
              Bật đồng hồ đếm thời gian
            </label>
          </div>

          <div class="callout info" style="margin-bottom:16px;">
            <strong>Sẵn sàng bắt đầu: ${previewPool.length} câu hỏi</strong>
            Chế độ <strong>${c.gradingMode === 'practice' ? 'Luyện tập' : 'Kiểm tra'}</strong> · Có thể chuyển tới/lui, đổi lựa chọn trước khi nộp, gắn cờ câu cần xem lại và chấm phân tích theo từng chủ đề.
          </div>

          <div style="display:flex;gap:10px;flex-wrap:wrap;">
            <button class="btn primary" data-action="launch-quiz">Bắt đầu làm Quiz ngay →</button>
            ${qs.unresolvedMistakes > 0 ? `<button class="btn amber" data-quick-quiz="smart">🧠 Ôn tập thông minh (${qs.unresolvedMistakes} câu sai + Nhóm A)</button>` : ''}
          </div>
        </div>
      </div>
    `;
  }

  function renderQuizActive() {
    const run = state.quizRun;
    const qid = run.ids[run.idx];
    const q = QUIZ.find(x => x.id === qid);
    const chosen = run.chosen[qid];
    const answeredCount = Object.keys(run.chosen).length;
    const showFeedback = run.gradingMode === 'practice' && chosen !== undefined;
    const pct = Math.round(((run.idx + 1) / run.ids.length) * 100);

    return `
      <div class="quiz-shell">
        <div class="quiz-top-strip">
          <div>
            <div class="eyebrow">${esc(run.modeLabel)} · ${run.gradingMode === 'practice' ? 'CHẾ ĐỘ LUYỆN TẬP' : 'CHẾ ĐỘ KIỂM TRA'}</div>
            <div style="font-size:13px;color:var(--muted);margin-top:2px;">
              Câu <strong>${run.idx + 1}</strong> / ${run.ids.length} · Đã chọn <strong>${answeredCount}</strong>/${run.ids.length}
            </div>
          </div>
          <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            ${run.useTimer ? `<span class="timer-pill" id="quiz-timer">⏱ ${formatDuration(run.elapsedSec)}</span>` : ''}
            <button class="btn ${run.flagged[qid] ? 'amber active' : ''} sm" data-action="quiz-flag">
              ${run.flagged[qid] ? '⚑ Đã đánh dấu xem lại' : '⚐ Đánh dấu xem lại'}
            </button>
            <button class="btn primary sm" data-action="quiz-submit">Nộp bài &amp; Xem kết quả</button>
          </div>
        </div>

        <div class="progress-track" style="margin-bottom:16px;"><div class="progress-fill" style="width:${pct}%"></div></div>

        <div class="quiz-q-card">
          <div class="q-head">
            <span class="badge mono">CÂU ${run.idx + 1}/${run.ids.length}</span>
            <span class="badge blue">Tuần ${q.week}</span>
            <span class="badge violet">${esc(q.topic)}</span>
            <span class="badge ${q.difficulty === 'hard' ? 'rose' : q.difficulty === 'medium' ? 'amber' : 'emerald'}">${DIFF_LABELS[q.difficulty]}</span>
            ${priorityBadge(q.priority)}
            ${likelihoodBadge(q.likelihood)}
          </div>

          <h2 class="quiz-q-text">${esc(q.question)}</h2>

          ${(q.category === 'code' && q.codeRef) ? renderCodeBlock(q.codeRef) : ''}

          <div class="quiz-options">
            ${q.options.map((opt, idx) => {
              let cls = 'quiz-opt';
              if (showFeedback) {
                if (idx === q.answer) cls += ' correct';
                else if (idx === chosen) cls += ' wrong';
              } else if (idx === chosen) {
                cls += ' selected';
              }
              return `
                <button class="${cls}" data-quiz-pick="${idx}">
                  <span class="quiz-opt-letter">${LETTERS[idx]}</span>
                  <span>${esc(opt)}</span>
                </button>`;
            }).join('')}
          </div>

          ${showFeedback ? renderQuizExplanationBox(q, chosen, q.category === 'code') : ''}

          <div style="display:flex;justify-content:space-between;align-items:center;margin-top:20px;padding-top:16px;border-top:1px solid var(--line);gap:10px;flex-wrap:wrap;">
            <button class="btn sm" data-action="quiz-prev" ${run.idx === 0 ? 'disabled' : ''}>← Câu trước</button>
            <div style="display:flex;gap:8px;">
              ${run.idx < run.ids.length - 1
                ? `<button class="btn primary sm" data-action="quiz-next">Câu tiếp theo →</button>`
                : `<button class="btn emerald active sm" data-action="quiz-submit">✓ Nộp bài hoàn tất</button>`}
            </div>
          </div>

          <div class="quiz-nav-dots" aria-label="Điều hướng nhanh các câu hỏi">
            ${run.ids.map((id, i) => {
              const sel = run.chosen[id];
              const item = QUIZ.find(x => x.id === id);
              let cls = 'q-dot';
              if (i === run.idx) cls += ' current';
              else if (run.gradingMode === 'practice' && sel !== undefined) cls += (sel === item.answer ? ' dot-ok' : ' dot-bad');
              else if (sel !== undefined) cls += ' answered';
              if (run.flagged[id]) cls += ' flagged';
              return `<button class="${cls}" data-quiz-jump="${i}" title="Câu ${i + 1}">${i + 1}</button>`;
            }).join('')}
          </div>
        </div>
      </div>
    `;
  }

  function renderQuizResults() {
    const run = state.quizRun;
    const total = run.ids.length;
    let correct = 0;
    const wrongList = [];
    const topicMap = {};

    run.ids.forEach((qid, idx) => {
      const q = QUIZ.find(x => x.id === qid);
      const sel = run.chosen[qid];
      const ok = sel === q.answer;
      if (ok) correct++;
      else wrongList.push({ q, idx: idx + 1, sel });
      if (!topicMap[q.topic]) topicMap[q.topic] = { ok: 0, total: 0 };
      topicMap[q.topic].total++;
      if (ok) topicMap[q.topic].ok++;
    });

    const wrong = total - correct;
    const pct = total ? Math.round((correct / total) * 100) : 0;
    const score10 = total ? ((correct / total) * 10).toFixed(1) : '0.0';
    const goodTopics = Object.entries(topicMap).filter(([, v]) => (v.ok / v.total) >= 0.75);
    const weakTopics = Object.entries(topicMap).filter(([, v]) => (v.ok / v.total) < 0.75);

    return `
      <div class="quiz-shell">
        <div class="page-header">
          <div>
            <div class="eyebrow">KẾT QUẢ BÀI QUIZ · ${esc(run.modeLabel)}</div>
            <h1>Điểm số: ${score10} / 10 (${pct}%)</h1>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn primary sm" data-action="quiz-retry">↻ Làm lại bài Quiz</button>
            ${wrongList.length ? `<button class="btn amber sm" data-action="quiz-retry-wrong">Ôn lại ${wrongList.length} câu sai</button>` : ''}
            <button class="btn soft sm" data-action="quiz-toggle-all">${run.showAllAnswers ? 'Chỉ xem câu sai' : 'Xem toàn bộ đáp án'}</button>
            <button class="btn sm" data-action="quiz-back">Quay lại trang Quiz</button>
          </div>
        </div>

        <div class="grid-5" style="margin-bottom:16px;">
          <div class="kpi-card"><div class="kpi-label">Tổng số câu</div><div class="kpi-val">${total}</div></div>
          <div class="kpi-card"><div class="kpi-label">Số câu đúng</div><div class="kpi-val" style="color:var(--emerald);">${correct}</div></div>
          <div class="kpi-card"><div class="kpi-label">Số câu sai</div><div class="kpi-val" style="color:var(--rose);">${wrong}</div></div>
          <div class="kpi-card"><div class="kpi-label">Tỷ lệ chính xác</div><div class="kpi-val" style="color:var(--primary);">${pct}%</div></div>
          <div class="kpi-card"><div class="kpi-label">Thời gian</div><div class="kpi-val" style="font-size:21px;">${formatDuration(run.elapsedSec)}</div></div>
        </div>

        <div class="grid-2" style="margin-bottom:18px;">
          <div class="card">
            <h3 style="color:var(--emerald);margin-bottom:8px;">Chủ đề làm tốt (≥ 75%)</h3>
            ${goodTopics.length ? goodTopics.map(([t, v]) => `
              <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px;">
                <span>${esc(t)}</span><strong>${v.ok}/${v.total} (${Math.round(v.ok/v.total*100)}%)</strong>
              </div>`).join('') : '<p style="font-size:13px;color:var(--muted);">Chưa có chủ đề đạt ≥ 75% trong lượt này.</p>'}
          </div>
          <div class="card">
            <h3 style="color:var(--rose);margin-bottom:8px;">Chủ đề cần củng cố (&lt; 75%)</h3>
            ${weakTopics.length ? weakTopics.map(([t, v]) => `
              <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);font-size:13px;">
                <span>${esc(t)}</span><strong style="color:var(--rose);">${v.ok}/${v.total} (${Math.round(v.ok/v.total*100)}%)</strong>
              </div>`).join('') : '<p style="font-size:13px;color:var(--emerald);">Xuất sắc! Không có chủ đề yếu trong bài này.</p>'}
          </div>
        </div>

        <h2 style="font-size:17px;margin-bottom:12px;">
          ${run.showAllAnswers ? `Toàn bộ đáp án và giải thích (${total} câu)` : `Danh sách câu trả lời sai (${wrongList.length} câu)`}
        </h2>

        ${(run.showAllAnswers ? run.ids.map((id, i) => ({ q: QUIZ.find(x => x.id === id), idx: i + 1, sel: run.chosen[id] })) : wrongList).map(item => {
          const ok = item.sel === item.q.answer;
          return `
            <div class="card" style="margin-bottom:12px;border-left:4px solid ${ok ? 'var(--emerald)' : 'var(--rose)'};">
              <div class="q-head">
                <span class="badge mono">CÂU ${item.idx}</span>
                <span class="badge blue">Tuần ${item.q.week}</span>
                <span class="badge violet">${esc(item.q.topic)}</span>
                <span class="badge ${ok ? 'emerald' : 'rose'}">${ok ? '✓ Đúng' : (item.sel === undefined ? 'Chưa chọn' : '✕ Chọn sai (' + LETTERS[item.sel] + ')')}</span>
              </div>
              <h3 class="q-title" style="margin-bottom:8px;">${esc(item.q.question)}</h3>
              <div style="font-size:13px;color:var(--ink-2);margin-bottom:6px;">
                ${item.sel !== undefined && !ok ? `<div style="color:var(--rose);">Bạn chọn <strong>${LETTERS[item.sel]}</strong>: ${esc(item.q.options[item.sel])}</div>` : ''}
                <div style="color:var(--emerald);">Đáp án đúng <strong>${LETTERS[item.q.answer]}</strong>: ${esc(item.q.options[item.q.answer])}</div>
              </div>
              ${renderQuizExplanationBox(item.q, item.sel)}
            </div>`;
        }).join('') || `<div class="card" style="text-align:center;padding:30px;color:var(--emerald);font-weight:600;">🎉 Không có câu sai nào! Bạn đã trả lời chính xác toàn bộ bài Quiz.</div>`}
      </div>
    `;
  }

  // ==================== VIEW 8: QUIZ BY TOPIC ====================
  function renderQuizTopics() {
    const topicAcc = getTopicAccuracy();
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">CHỌN CHỦ ĐỀ THỰC TẾ TRONG DỰ ÁN JAVA AUCTION</div>
          <h1>Quiz theo chủ đề</h1>
          <p>Chỉ hiển thị 8 chủ đề thực sự tồn tại trong source code TV1 và phần tích hợp — không đưa các chủ đề ngoài dự án như SQL/ORM.</p>
        </div>
        <button class="btn primary sm" data-quick-quiz="comprehensive">Làm Quiz tổng hợp 20 câu</button>
      </div>

      <div class="grid-3">
        ${topicAcc.map(t => `
          <div class="card" style="display:flex;flex-direction:column;justify-content:space-between;gap:12px;">
            <div>
              <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
                <span class="badge blue">${t.total} câu</span>
                <span class="badge ${t.acc === null ? '' : t.acc >= 75 ? 'emerald' : 'rose'}">
                  ${t.acc === null ? 'Chưa làm' : 'Đúng ' + t.acc + '%'}
                </span>
              </div>
              <h3 style="font-size:16px;color:var(--navy);">${esc(t.topic)}</h3>
              <p style="font-size:12.5px;color:var(--muted);margin-top:4px;">
                ${t.attempts ? `${t.right} lượt đúng · ${t.wrong} lượt sai · ${t.unresolved} câu sai chưa xử lý` : 'Nhấn bắt đầu để kiểm tra mức độ nắm vững chủ đề này.'}
              </p>
              <div class="progress-track"><div class="progress-fill ${t.acc !== null && t.acc < 75 ? 'danger' : ''}" style="width:${t.acc || 0}%"></div></div>
            </div>
            <button class="btn soft sm" data-start-topic-quiz="${esc(t.topic)}">Bắt đầu Quiz ${esc(t.topic)} →</button>
          </div>
        `).join('')}
      </div>
    `;
  }

  // ==================== VIEW 9: MISTAKE REVIEW & SMART REVIEW ====================
  function renderMistakes() {
    const allMistakes = getSmartMistakeList(state.mistakeShowResolved);
    const filtered = state.mistakeFilterTopic === 'all'
      ? allMistakes
      : allMistakes.filter(x => x.q.topic === state.mistakeFilterTopic);
    const unresolvedCount = getSmartMistakeList(false).length;

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">HỆ THỐNG GHI NHỚ LỖI SAI &amp; ÔN TẬP THÔNG MINH</div>
          <h1>Ôn câu sai (${unresolvedCount} chưa hiểu)</h1>
          <p>Tự động lưu mọi câu Quiz làm sai, theo dõi số lần sai/đúng và xếp hạng ưu tiên theo số lần sai kết hợp độ quan trọng Nhóm A.</p>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn primary sm" data-quick-quiz="smart">🧠 Bắt đầu Ôn tập thông minh</button>
          <button class="btn amber sm" data-quick-quiz="mistakes" ${unresolvedCount ? '' : 'disabled'}>↻ Làm lại riêng ${unresolvedCount} câu sai</button>
        </div>
      </div>

      <div class="filter-bar" style="align-items:center;">
        <select id="m-topic">
          <option value="all">Tất cả chủ đề có câu sai</option>
          ${ALL_QUIZ_TOPICS.map(t => `<option value="${esc(t)}" ${state.mistakeFilterTopic === t ? 'selected' : ''}>${esc(t)}</option>`).join('')}
        </select>
        <label style="display:flex;align-items:center;gap:7px;font-size:13px;font-weight:600;margin-left:6px;cursor:pointer;">
          <input type="checkbox" id="m-show-resolved" ${state.mistakeShowResolved ? 'checked' : ''} style="accent-color:var(--emerald);">
          Hiện cả các câu đã đánh dấu "Đã hiểu"
        </label>
      </div>

      ${filtered.length ? filtered.map(({ q, stats, smartScore }) => {
        const open = Boolean(state.mistakeOpen[q.id]);
        return `
          <article class="card" style="margin-bottom:13px;border-left:4px solid ${stats.resolved ? 'var(--emerald)' : 'var(--rose)'};">
            <div class="q-head">
              <span class="badge mono">${q.id.toUpperCase()}</span>
              <span class="badge rose">Sai ${stats.wrongCount} lần</span>
              <span class="badge emerald">Đúng ${stats.rightCount || 0} lần</span>
              <span class="badge blue">${esc(q.topic)}</span>
              ${priorityBadge(q.priority)}
              <span class="badge mono">Điểm ưu tiên ôn: ${smartScore}</span>
            </div>
            <h3 class="q-title" style="margin-bottom:10px;">${esc(q.question)}</h3>
            <div class="q-actions">
              <button class="btn soft sm" data-toggle-mistake="${q.id}">${open ? 'Ẩn đáp án & giải thích' : '📖 Xem đáp án & giải thích'}</button>
              <button class="btn emerald sm ${stats.resolved ? 'active' : ''}" data-resolve-mistake="${q.id}">
                ${stats.resolved ? '✓ Đã hiểu (nhấn để mở lại)' : '✓ Đánh dấu đã hiểu'}
              </button>
            </div>
            ${open ? `
              <div class="answer-panel">
                <div style="font-size:13.5px;color:var(--emerald);font-weight:600;margin-bottom:6px;">
                  Đáp án đúng ${LETTERS[q.answer]}: ${esc(q.options[q.answer])}
                </div>
                ${renderQuizExplanationBox(q, q.answer)}
              </div>` : ''}
          </article>`;
      }).join('') : `
        <div class="card" style="text-align:center;padding:42px;color:var(--muted);">
          <h3 style="color:var(--navy);margin-bottom:6px;">Chưa có câu sai nào trong danh sách!</h3>
          <p style="font-size:13.5px;">Hãy làm các bài Quiz luyện tập; bất kỳ câu nào làm sai sẽ tự động được lưu về đây kèm số lần sai và đề xuất ôn tập thông minh.</p>
          <button class="btn primary sm" style="margin-top:14px;" data-quick-quiz="quick">Làm Quiz nhanh 10 câu ngay</button>
        </div>`}
    `;
  }

  // ==================== VIEW 10: ORAL PRACTICE SIMULATOR ====================
  function getPracticePool() {
    const p = state.practice;
    if (p.mode === 'week') return ORAL.filter(q => q.week === Number(p.week));
    if (p.mode === 'module') return ORAL.filter(q => q.moduleId === p.moduleId);
    if (p.mode === 'file') return ORAL.filter(q => q.codeRef?.path === p.file);
    if (p.mode === 'scenarios') return ORAL.filter(q => q.group === 'K4');
    if (p.mode === 'weak') return ORAL.filter(q => store.ratings[q.id] !== 'known');
    if (p.mode === 'priorityA') return ORAL.filter(q => q.priority === 'A');
    return [...ORAL];
  }

  function renderPractice() {
    const p = state.practice;
    if (p.active?.done) return renderPracticeSummary();
    if (p.active) return renderPracticeActive();

    const pool = getPracticePool();
    const javaFiles = Object.keys(sourceFiles).filter(f => ORAL.some(q => q.codeRef?.path === f));

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">MÔ PHỎNG VẤN ĐÁP TRỰC TIẾP · TỰ DIỄN ĐẠT &amp; CHẤM RUBRIC</div>
          <h1>Mô phỏng vấn đáp TV1</h1>
          <p>Tự suy nghĩ và nhập câu trả lời trước khi mở đáp án tham khảo, sau đó tự đánh giá theo 4 tiêu chí vấn đáp.</p>
        </div>
      </div>

      <div class="quiz-shell">
        <div class="card">
          <div class="grid-3" style="margin-bottom:16px;">
            ${[
              ['priorityA', '🎯 Ưu tiên Nhóm A', 'Chỉ bốc từ ' + ORAL.filter(q => q.priority === 'A').length + ' câu cốt lõi TV1'],
              ['random', '🎲 Ngẫu nhiên toàn bộ', 'Trộn đều từ ' + ORAL.length + ' câu hỏi vấn đáp'],
              ['week', '📅 Theo từng tuần', 'Luyện sát nhiệm vụ Tuần 6–15'],
              ['module', '⚙ Theo chức năng', 'Đào sâu 1 trong 7 chuyên đề Backend'],
              ['file', '📄 Theo file Java', 'Bị chỉ trực tiếp vào 1 file .java'],
              ['scenarios', '⚡ Câu hỏi tình huống', 'Tập trung 21 câu tình huống thực tế'],
              ['weak', '↻ Chỉ câu chưa vững', 'Luyện các câu chưa ôn hoặc cần ôn lại']
            ].map(([id, label, desc]) => `
              <button class="quiz-mode-card ${p.mode === id ? 'active' : ''}" data-p-mode="${id}">
                <strong>${label}</strong><small>${desc}</small>
              </button>`).join('')}
          </div>

          <div class="grid-3" style="margin-bottom:16px;">
            ${p.mode === 'week' ? `<label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">Chọn tuần<select id="p-week" style="padding:8px;border-radius:8px;border:1px solid var(--line-2);">${weeks.map(w => `<option value="${w.week}" ${Number(p.week)===w.week?'selected':''}>Tuần ${w.week} · ${esc(w.title)}</option>`).join('')}</select></label>` : ''}
            ${p.mode === 'module' ? `<label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">Chọn chức năng<select id="p-module" style="padding:8px;border-radius:8px;border:1px solid var(--line-2);">${modules.map(m => `<option value="${m.id}" ${p.moduleId===m.id?'selected':''}>${esc(m.title)}</option>`).join('')}</select></label>` : ''}
            ${p.mode === 'file' ? `<label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">Chọn file Java<select id="p-file" style="padding:8px;border-radius:8px;border:1px solid var(--line-2);">${javaFiles.map(fp => `<option value="${esc(fp)}" ${p.file===fp?'selected':''}>${esc(fp.split('/').pop())}</option>`).join('')}</select></label>` : ''}
            <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">Số câu<select id="p-count" style="padding:8px;border-radius:8px;border:1px solid var(--line-2);">${[['3','3 câu'],['5','5 câu'],['10','10 câu'],['99','Tất cả']].map(([v,l]) => `<option value="${v}" ${String(p.count)===v?'selected':''}>${l}</option>`).join('')}</select></label>
            <label style="display:grid;gap:5px;font-size:12.5px;font-weight:600;">Thời gian/câu<select id="p-time" style="padding:8px;border-radius:8px;border:1px solid var(--line-2);">${[['60','60 giây'],['90','90 giây'],['120','120 giây'],['0','Không giới hạn']].map(([v,l]) => `<option value="${v}" ${String(p.seconds)===v?'selected':''}>${l}</option>`).join('')}</select></label>
          </div>

          <div class="callout info" style="margin-bottom:14px;"><strong>Phạm vi sẵn sàng: ${pool.length} câu hỏi vấn đáp</strong></div>
          <button class="btn primary" data-action="start-practice" ${pool.length ? '' : 'disabled'}>Bắt đầu buổi vấn đáp →</button>
        </div>
      </div>
    `;
  }

  function renderPracticeActive() {
    const act = state.practice.active;
    const q = ORAL.find(x => x.id === act.ids[act.idx]);
    const pct = Math.round((act.idx / act.ids.length) * 100);
    return `
      <div class="quiz-shell">
        <div class="quiz-top-strip">
          <div>
            <div class="eyebrow">MÔ PHỎNG VẤN ĐÁP · CÂU ${act.idx + 1}/${act.ids.length}</div>
            <div style="font-size:13px;color:var(--muted);">Tự trả lời trước rồi mở đáp án đối chiếu</div>
          </div>
          <div style="display:flex;gap:8px;align-items:center;">
            ${act.seconds > 0 ? `<span class="timer-pill" id="p-timer">--:--</span>` : ''}
            <button class="btn rose sm" data-action="end-practice">Kết thúc</button>
          </div>
        </div>
        <div class="progress-track" style="margin-bottom:15px;"><div class="progress-fill" style="width:${pct}%"></div></div>
        <div class="quiz-q-card">
          <div class="q-head">
            <span class="badge mono">${q.id.toUpperCase()}</span>
            <span class="badge blue">Tuần ${q.week}</span>
            ${priorityBadge(q.priority)}
            <span class="badge mono">${esc(q.codeRef.file)}</span>
          </div>
          <h2 class="quiz-q-text">${esc(q.title)}</h2>
          <textarea class="practice-textarea" id="p-draft" placeholder="Nhập các ý trả lời của bạn (class, method, luồng xử lý, điều kiện kiểm tra)...">${esc(act.userDraft)}</textarea>
          <div style="display:flex;gap:8px;margin-top:12px;flex-wrap:wrap;">
            <button class="btn sm" data-action="p-hint">${act.showHint ? 'Ẩn gợi ý' : '💡 Gợi ý'}</button>
            <button class="btn primary sm" data-action="p-reveal">Xem đáp án tham khảo &amp; Chấm rubric</button>
          </div>
          ${act.showHint ? `<div class="callout info"><strong>Gợi ý</strong>${esc(q.hint)}</div>` : ''}
          ${act.revealed ? `
            <div class="answer-panel">
              <span class="ans-label">Câu trả lời ngắn gọn mẫu</span>
              <div class="ans-short" style="margin-bottom:12px;">${esc(q.shortAnswer)}</div>
              <span class="ans-label">Giải thích chuyên sâu</span>
              <p style="font-size:13.5px;color:var(--ink-2);margin-bottom:12px;">${esc(q.deepExplanation)}</p>
              ${renderCodeBlock(q.codeRef)}
              <div class="sc-box" style="margin-top:12px;background:#f8fafc;border-color:var(--primary-border);">
                <h4>Tự chấm câu trả lời của bạn (4 tiêu chí)</h4>
                <div class="rubric-grid">
                  ${RUBRIC_CRITERIA.map(c => `
                    <label class="rubric-item ${act.rubric[c.id] ? 'checked' : ''}">
                      <input type="checkbox" data-rubric="${c.id}" ${act.rubric[c.id] ? 'checked' : ''}>
                      <span>${esc(c.label)}</span>
                    </label>`).join('')}
                </div>
                <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:10px;">
                  <button class="btn amber sm" data-p-next="review">↻ Cần luyện lại &amp; Câu tiếp</button>
                  <button class="btn emerald active sm" data-p-next="known">✓ Đã nắm vững &amp; Câu tiếp</button>
                </div>
              </div>
            </div>` : ''}
        </div>
      </div>
    `;
  }

  function renderPracticeSummary() {
    const act = state.practice.active;
    const total = act.answers.length;
    const knownCnt = act.answers.filter(a => a.rating === 'known').length;
    const avg = total ? (act.answers.reduce((s, a) => s + a.rubricScore, 0) / total).toFixed(1) : '0.0';
    return `
      <div class="quiz-shell">
        <div class="card">
          <div class="eyebrow">HOÀN THÀNH LƯỢT MÔ PHỎNG VẤN ĐÁP</div>
          <h2 style="margin:6px 0 14px;">Kết quả tự đánh giá</h2>
          <div class="grid-3" style="margin-bottom:16px;">
            <div class="kpi-card"><div class="kpi-label">Đã trả lời</div><div class="kpi-val">${total}</div></div>
            <div class="kpi-card"><div class="kpi-label">Nắm vững</div><div class="kpi-val" style="color:var(--emerald);">${knownCnt}/${total}</div></div>
            <div class="kpi-card"><div class="kpi-label">Rubric TB</div><div class="kpi-val" style="color:var(--primary);">${avg}/4</div></div>
          </div>
          <div style="display:flex;gap:8px;flex-wrap:wrap;">
            <button class="btn primary sm" data-action="restart-practice">Luyện lượt mới</button>
            <button class="btn soft sm" data-view="history">Xem lịch sử luyện tập</button>
          </div>
        </div>
      </div>
    `;
  }

  // ==================== VIEW 11: PROGRESS & NOTES ====================
  function renderProgress() {
    const os = getOralStats();
    const qs = getQuizOverallStats();
    const ts = getTheoryStats();
    const topicAcc = getTopicAccuracy();
    const weakOral = ORAL.filter(q => store.ratings[q.id] === 'review');
    const reviewLessons = THEORY_LESSONS.filter(l => store.theoryStatus[l.id] === 'review');
    const impOral = ORAL.filter(q => store.important.includes(q.id));
    const notedOral = ORAL.filter(q => (store.notes[q.id] || '').trim().length > 0);

    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">THỐNG KÊ TOÀN DIỆN &amp; SAO LƯU LOCALSTORAGE</div>
          <h1>Tiến độ học tập TV1</h1>
        </div>
        <div style="display:flex;gap:8px;flex-wrap:wrap;">
          <button class="btn sm" data-action="export-json">⬇ Xuất JSON sao lưu</button>
          <label class="btn sm" style="margin:0;">⬆ Nhập JSON<input type="file" id="import-json" accept="application/json" style="display:none;"></label>
          <button class="btn rose sm" data-action="reset-progress">Xóa tiến độ</button>
        </div>
      </div>

      <div class="grid-5" style="margin-bottom:16px;">
        <div class="kpi-card"><div class="kpi-label">Lý thuyết đã học</div><div class="kpi-val" style="color:var(--primary);">${ts.done}/${ts.total}</div><div class="progress-track"><div class="progress-fill" style="width:${ts.pct}%"></div></div><div class="kpi-sub">${ts.review} bài cần xem lại</div></div>
        <div class="kpi-card"><div class="kpi-label">Vấn đáp nắm vững</div><div class="kpi-val" style="color:var(--emerald);">${os.known}/${os.total}</div><div class="progress-track"><div class="progress-fill" style="width:${os.pct}%"></div></div></div>
        <div class="kpi-card"><div class="kpi-label">Độ chính xác Quiz</div><div class="kpi-val" style="color:var(--primary);">${qs.accuracy === null ? '—' : qs.accuracy + '%'}</div><div class="kpi-sub">${qs.completedQuizzes} bài đã làm</div></div>
        <div class="kpi-card"><div class="kpi-label">Câu Quiz sai chưa hiểu</div><div class="kpi-val" style="color:var(--rose);">${qs.unresolvedMistakes}</div><div class="kpi-sub">Tổng ${qs.allMistakes} câu từng sai</div></div>
        <div class="kpi-card"><div class="kpi-label">Sổ tay &amp; Đánh dấu</div><div class="kpi-val">${impOral.length} ★</div><div class="kpi-sub">${notedOral.length} ghi chú cá nhân</div></div>
      </div>

      <div class="card" style="margin-bottom:16px;">
        <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:12px;">
          <h3>📚 Tiến độ Lý thuyết theo ${THEORY_CHAPTERS.length} Chương (${ts.done}/${ts.total} bài · ${ts.pct}%)</h3>
          <button class="btn xs soft" data-view="theory">Mở Khu vực Lý thuyết →</button>
        </div>
        <div class="grid-2">
          ${THEORY_CHAPTERS.map(ch => {
            const chLessons = THEORY_LESSONS.filter(l => l.chapterId === ch.id);
            const doneCnt = chLessons.filter(l => store.theoryStatus[l.id] === 'done').length;
            const revCnt = chLessons.filter(l => store.theoryStatus[l.id] === 'review').length;
            const pct = chLessons.length ? Math.round((doneCnt / chLessons.length) * 100) : 0;
            const nextL = chLessons.find(l => store.theoryStatus[l.id] !== 'done') || chLessons[0];
            return `
              <div class="sc-box">
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
                  <strong style="font-size:13px;color:var(--navy);">${esc(ch.title)}</strong>
                  <span class="badge ${pct === 100 ? 'emerald' : 'blue'}">${doneCnt}/${chLessons.length} (${pct}%)</span>
                </div>
                <div class="progress-track" style="height:6px;margin:7px 0;"><div class="progress-fill" style="width:${pct}%"></div></div>
                <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:12px;color:var(--muted);">
                  <span>${revCnt ? `↻ ${revCnt} bài đánh dấu xem lại` : 'Tiến độ chương'}</span>
                  <div style="display:flex;gap:6px;">
                    ${nextL ? `<button class="btn xs" data-open-theory="${nextL.id}">${pct === 100 ? 'Xem lại' : 'Học tiếp'} →</button>` : ''}
                    <button class="btn xs soft" data-start-chapter-quiz="${ch.id}">Quiz chương</button>
                  </div>
                </div>
              </div>`;
          }).join('')}
        </div>
        ${reviewLessons.length ? `
          <div style="margin-top:12px;padding-top:10px;border-top:1px solid var(--line);display:flex;align-items:center;gap:8px;flex-wrap:wrap;">
            <span style="font-size:12px;font-weight:700;color:var(--amber);">↻ Bài lý thuyết cần xem lại:</span>
            ${reviewLessons.map(l => `<button class="btn xs amber" data-open-theory="${l.id}">Bài ${esc(l.order)}: ${esc(l.title)}</button>`).join('')}
          </div>` : ''}
      </div>

      <div class="grid-2" style="margin-bottom:16px;">
        <div class="card">
          <h3 style="margin-bottom:12px;">Độ chính xác Quiz theo chủ đề</h3>
          ${topicAcc.map(t => `
            <div style="margin-bottom:10px;">
              <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                <span>${esc(t.topic)}</span>
                <strong>${t.acc === null ? 'Chưa làm' : `${t.acc}% (${t.right}/${t.attempts})`}</strong>
              </div>
              <div class="progress-track" style="height:6px;"><div class="progress-fill ${t.acc !== null && t.acc < 75 ? 'danger' : ''}" style="width:${t.acc || 0}%"></div></div>
            </div>`).join('')}
        </div>

        <div class="card">
          <h3 style="margin-bottom:12px;">Tiến độ vấn đáp theo 5 nhóm câu hỏi</h3>
          ${Object.entries(ORAL_GROUPS).map(([k, label]) => {
            const gq = ORAL.filter(q => q.group === k);
            const gk = gq.filter(q => store.ratings[q.id] === 'known').length;
            const gpct = gq.length ? Math.round((gk / gq.length) * 100) : 0;
            return `
              <div style="margin-bottom:10px;">
                <div style="display:flex;justify-content:space-between;font-size:12.5px;">
                  <span>${esc(label)}</span><strong>${gk}/${gq.length} (${gpct}%)</strong>
                </div>
                <div class="progress-track" style="height:6px;"><div class="progress-fill" style="width:${gpct}%"></div></div>
              </div>`;
          }).join('')}
        </div>
      </div>

      <div class="grid-3">
        <div class="card">
          <h3 style="margin-bottom:9px;">Cần ôn lại (${weakOral.length})</h3>
          ${weakOral.length ? weakOral.slice(0, 12).map(q => `
            <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);gap:6px;font-size:12.5px;">
              <span><strong>[${q.id.toUpperCase()}]</strong> ${esc(q.title)}</span>
              <button class="btn xs soft" data-jump-oral="${q.id}">Mở</button>
            </div>`).join('') : '<p style="font-size:12.5px;color:var(--muted);">Chưa có câu cần ôn lại.</p>'}
        </div>
        <div class="card">
          <h3 style="margin-bottom:9px;">Đánh dấu quan trọng (${impOral.length})</h3>
          ${impOral.length ? impOral.slice(0, 12).map(q => `
            <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line);gap:6px;font-size:12.5px;">
              <span><strong>★ [${q.id.toUpperCase()}]</strong> ${esc(q.title)}</span>
              <button class="btn xs soft" data-jump-oral="${q.id}">Mở</button>
            </div>`).join('') : '<p style="font-size:12.5px;color:var(--muted);">Chưa có câu đánh dấu ★.</p>'}
        </div>
        <div class="card">
          <h3 style="margin-bottom:9px;">Ghi chú của tôi (${notedOral.length})</h3>
          ${notedOral.length ? notedOral.slice(0, 8).map(q => `
            <div class="sc-box" style="margin-bottom:8px;">
              <div style="display:flex;justify-content:space-between;gap:6px;">
                <strong style="font-size:12px;">[${q.id.toUpperCase()}]</strong>
                <button class="btn xs" data-jump-oral="${q.id}">Sửa</button>
              </div>
              <p style="white-space:pre-wrap;font-size:12.5px;margin-top:4px;">${esc(store.notes[q.id])}</p>
            </div>`).join('') : '<p style="font-size:12.5px;color:var(--muted);">Mở đáp án câu hỏi để thêm ghi chú.</p>'}
        </div>
      </div>
    `;
  }

  // ==================== VIEW 12: PRACTICE & QUIZ HISTORY ====================
  function renderHistory() {
    return `
      <div class="page-header">
        <div>
          <div class="eyebrow">NHẬT KÝ KIỂM TRA &amp; MÔ PHỎNG</div>
          <h1>Lịch sử luyện tập</h1>
          <p>Theo dõi sự tiến bộ qua từng lượt làm Quiz và từng buổi mô phỏng vấn đáp.</p>
        </div>
      </div>

      <div class="card" style="margin-bottom:18px;overflow-x:auto;">
        <h3 style="margin-bottom:12px;">Lịch sử làm Quiz (${store.quizHistory.length} lượt)</h3>
        ${store.quizHistory.length ? `
          <table class="data-table">
            <thead>
              <tr>
                <th>Thời gian</th><th>Chế độ Quiz</th><th>Hình thức</th><th>Đúng / Tổng</th><th>Điểm</th><th>Thời gian làm</th><th>Chủ đề yếu</th>
              </tr>
            </thead>
            <tbody>
              ${store.quizHistory.slice().reverse().map(h => `
                <tr>
                  <td style="white-space:nowrap;">${new Date(h.at).toLocaleString('vi-VN')}</td>
                  <td><strong>${esc(h.modeLabel)}</strong></td>
                  <td><span class="badge">${h.gradingMode === 'practice' ? 'Luyện tập' : 'Kiểm tra'}</span></td>
                  <td><span class="badge ${h.accuracy >= 75 ? 'emerald' : 'rose'}">${h.correct}/${h.total} (${h.accuracy}%)</span></td>
                  <td><strong>${h.score10}/10</strong></td>
                  <td>${formatDuration(h.durationSec)}</td>
                  <td style="font-size:12px;color:var(--muted);">${h.weakTopics?.length ? esc(h.weakTopics.join(', ')) : '—'}</td>
                </tr>`).join('')}
            </tbody>
          </table>` : `<p style="font-size:13.5px;color:var(--muted);">Chưa có bài Quiz nào hoàn thành. <button class="btn xs primary" style="margin-left:8px;" data-quick-quiz="quick">Làm Quiz nhanh</button></p>`}
      </div>

      <div class="card" style="overflow-x:auto;">
        <h3 style="margin-bottom:12px;">Lịch sử Mô phỏng vấn đáp (${store.oralSessions.length} lượt)</h3>
        ${store.oralSessions.length ? `
          <table class="data-table">
            <thead>
              <tr><th>Thời gian</th><th>Chế độ luyện</th><th>Nắm vững / Tổng</th><th>Điểm Rubric TB</th></tr>
            </thead>
            <tbody>
              ${store.oralSessions.slice().reverse().map(s => `
                <tr>
                  <td>${new Date(s.at).toLocaleString('vi-VN')}</td>
                  <td><strong>${esc(s.modeLabel || s.mode)}</strong></td>
                  <td><span class="badge emerald">${s.knownCount}/${s.total}</span></td>
                  <td><span class="badge blue">${s.avgRubric} / 4</span></td>
                </tr>`).join('')}
            </tbody>
          </table>` : `<p style="font-size:13.5px;color:var(--muted);">Chưa có buổi mô phỏng vấn đáp nào.</p>`}
      </div>
    `;
  }

  // ==================== MERMAID & TIMERS ====================
  let mermaidInited = false;
  async function renderMermaid() {
    if (typeof window.mermaid === 'undefined') return;
    if (!mermaidInited) {
      window.mermaid.initialize({
        startOnLoad: false, theme: 'base',
        themeVariables: { primaryColor: '#eff6ff', primaryBorderColor: '#2563eb', primaryTextColor: '#0f172a', lineColor: '#475569', fontFamily: 'Be Vietnam Pro, sans-serif' }
      });
      mermaidInited = true;
    }
    const nodes = document.querySelectorAll('.mermaid-render[data-mermaid]');
    for (let i = 0; i < nodes.length; i++) {
      const el = nodes[i];
      try {
        const { svg } = await window.mermaid.render('mmd-' + Date.now() + '-' + i, el.getAttribute('data-mermaid'));
        el.innerHTML = svg;
      } catch (e) { /* keep text fallback */ }
    }
  }

  function updatePracticeTimer() {
    const act = state.practice.active;
    if (!act || act.done || !act.seconds) return;
    const el = $('#p-timer');
    if (!el) return;
    const rem = Math.max(0, Math.ceil((act.deadline - Date.now()) / 1000));
    el.textContent = rem > 0 ? formatDuration(rem) : 'Hết giờ';
  }

  function startPractice() {
    const pool = getPracticePool();
    if (!pool.length) { toast('Không có câu hỏi trong phạm vi đã chọn!'); return; }
    const picked = shuffle(pool).slice(0, Math.min(Number(state.practice.count) || 5, pool.length));
    const sec = Number(state.practice.seconds) || 0;
    if (state.practice.active?.timerId) clearInterval(state.practice.active.timerId);
    const labels = {
      priorityA: 'Ưu tiên Nhóm A', random: 'Ngẫu nhiên toàn bộ', week: 'Tuần ' + state.practice.week,
      module: (modules.find(m => m.id === state.practice.moduleId)?.title || '').split('(')[0].trim(),
      file: state.practice.file.split('/').pop(), scenarios: 'Tình huống thực tế', weak: 'Câu chưa vững'
    };
    state.practice.active = {
      ids: picked.map(q => q.id), modeLabel: labels[state.practice.mode] || state.practice.mode,
      idx: 0, userDraft: '', showHint: false, revealed: false, rubric: {}, answers: [],
      seconds: sec, deadline: Date.now() + sec * 1000, done: false,
      timerId: sec > 0 ? setInterval(updatePracticeTimer, 500) : null
    };
    render(true);
  }

  function finishPractice() {
    const act = state.practice.active;
    if (!act || act.done) return;
    if (act.timerId) clearInterval(act.timerId);
    act.done = true;
    if (act.answers.length) {
      const knownCount = act.answers.filter(a => a.rating === 'known').length;
      const avgRubric = (act.answers.reduce((s, a) => s + a.rubricScore, 0) / act.answers.length).toFixed(1);
      store.oralSessions.push({ at: new Date().toISOString(), mode: state.practice.mode, modeLabel: act.modeLabel, total: act.answers.length, knownCount, avgRubric });
      saveStore();
    }
    render(true);
  }

  // ==================== ROUTER & RENDER ====================
  function render(scrollTop = false) {
    document.querySelectorAll('#sidebar-nav .nav-btn').forEach(b => b.classList.toggle('active', b.dataset.view === state.view));
    if ($('#crumb')) $('#crumb').textContent = VIEW_LABELS[state.view] || 'Dashboard';
    updateSidebarStats();

    const views = {
      dashboard: renderDashboard,
      theory: renderTheory,
      roadmap: renderRoadmap,
      focus: renderFocus,
      backend: renderBackend,
      bank: renderBank,
      scenarios: renderScenarios,
      quiz: renderQuiz,
      'quiz-topics': renderQuizTopics,
      mistakes: renderMistakes,
      practice: renderPractice,
      progress: renderProgress,
      history: renderHistory
    };
    $('#main').innerHTML = (views[state.view] || renderDashboard)();
    if (scrollTop) window.scrollTo({ top: 0, behavior: 'instant' });
    if ((state.view === 'backend' && state.backendTab === 'modules') || state.view === 'theory') renderMermaid();
    if (state.view === 'practice' && state.practice.active && !state.practice.active.done) updatePracticeTimer();
  }

  function goTo(v) {
    state.view = v;
    closeMobileSidebar();
    render(true);
  }

  function jumpToOral(qid) {
    state.oralFilters = { search: '', week: 'all', module: 'all', topic: 'all', group: 'all', level: 'all', priority: 'all', likelihood: 'all', status: 'all' };
    const idx = ORAL.findIndex(q => q.id === qid);
    if (idx >= state.oralLimit) state.oralLimit = idx + 5;
    state.view = 'bank';
    closeMobileSidebar();
    render(false);
    setTimeout(() => { document.getElementById('card-' + qid)?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 35);
  }

  function closeMobileSidebar() {
    $('#sidebar').classList.remove('mobile-open');
    $('#overlay').classList.remove('show');
  }

  // ==================== EVENTS ====================
  $('#toggle-sidebar').addEventListener('click', () => {
    if (window.innerWidth <= 820) {
      const open = $('#sidebar').classList.toggle('mobile-open');
      $('#overlay').classList.toggle('show', open);
    } else {
      const col = $('#sidebar').classList.toggle('collapsed');
      $('#shell').classList.toggle('expanded', col);
    }
  });
  $('#overlay').addEventListener('click', closeMobileSidebar);

  $('#global-search').addEventListener('keydown', e => {
    if (e.key === 'Enter') {
      state.oralFilters = { search: e.target.value.trim(), week: 'all', module: 'all', topic: 'all', group: 'all', level: 'all', priority: 'all', likelihood: 'all', status: 'all' };
      state.oralLimit = 20;
      goTo('bank');
    }
  });

  $('#modal-close').addEventListener('click', () => $('#source-modal').close());
  $('#modal-copy').addEventListener('click', e => {
    navigator.clipboard?.writeText(e.currentTarget.dataset.copyText || '').then(() => toast('Đã sao chép toàn bộ mã nguồn file!'));
  });
  window.addEventListener('scroll', () => $('#back-to-top').classList.toggle('show', window.scrollY > 340));
  $('#back-to-top').addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeMobileSidebar(); });

  document.addEventListener('click', e => {
    const btn = e.target.closest('button');
    if (!btn) return;

    if (btn.dataset.view) { goTo(btn.dataset.view); return; }
    if (btn.dataset.openTheory) { state.activeTheoryId = btn.dataset.openTheory; state.theoryFilter = 'all'; goTo('theory'); return; }
    if (btn.dataset.selectTheory) { state.activeTheoryId = btn.dataset.selectTheory; render(true); return; }
    if (btn.dataset.theoryFilter) { state.theoryFilter = btn.dataset.theoryFilter; render(false); return; }
    if (btn.dataset.theoryStatus) {
      const tid = btn.dataset.tid, val = btn.dataset.theoryStatus;
      if (store.theoryStatus[tid] === val) delete store.theoryStatus[tid];
      else store.theoryStatus[tid] = val;
      saveStore(); render(false);
      toast(store.theoryStatus[tid] === 'done' ? 'Đã đánh dấu hoàn thành bài học ✓' : store.theoryStatus[tid] === 'review' ? 'Đã lưu bài học vào mục cần xem lại ↻' : 'Đã bỏ trạng thái bài học.');
      return;
    }
    if (btn.dataset.startLessonQuiz) { startQuiz('lesson', { theoryId: btn.dataset.startLessonQuiz }); return; }
    if (btn.dataset.startChapterQuiz) { startQuiz('chapter', { chapterId: btn.dataset.startChapterQuiz }); return; }
    if (btn.dataset.openWeek) { state.activeWeek = Number(btn.dataset.openWeek); goTo('roadmap'); return; }
    if (btn.dataset.selectWeek) { state.activeWeek = Number(btn.dataset.selectWeek); render(false); return; }
    if (btn.dataset.toggleWeekDone) {
      const w = Number(btn.dataset.toggleWeekDone);
      store.weekDone[w] = !store.weekDone[w]; saveStore(); render(false);
      toast(store.weekDone[w] ? `Đã đánh dấu hoàn tất Tuần ${w}!` : `Đã bỏ đánh dấu Tuần ${w}.`);
      return;
    }
    if (btn.dataset.backendTab) { state.backendTab = btn.dataset.backendTab; render(false); return; }
    if (btn.dataset.selectModule) { state.activeModule = btn.dataset.selectModule; render(false); return; }
    if (btn.dataset.expFile) { state.explorerFile = btn.dataset.expFile; render(false); return; }
    if (btn.dataset.openFile) { openSourceModal(btn.dataset.openFile); return; }
    if (btn.dataset.copyBlock) {
      const card = btn.closest('.code-card');
      const txt = card ? Array.from(card.querySelectorAll('.code-txt')).map(x => x.textContent).join('\n') : '';
      navigator.clipboard?.writeText(txt).then(() => toast('Đã sao chép đoạn code!'));
      return;
    }
    if (btn.dataset.toggleMmd) {
      const el = document.getElementById(btn.dataset.toggleMmd);
      if (el) el.style.display = el.style.display === 'none' ? 'block' : 'none';
      return;
    }
    if (btn.dataset.jumpOral) { jumpToOral(btn.dataset.jumpOral); return; }
    if (btn.dataset.filterOralPriority) {
      state.oralFilters = { search: '', week: 'all', module: 'all', topic: 'all', group: 'all', level: 'all', priority: btn.dataset.filterOralPriority, likelihood: 'all', status: 'all' };
      state.oralLimit = 20; goTo('bank'); return;
    }
    if (btn.dataset.filterOralLike) {
      state.oralFilters = { search: '', week: 'all', module: 'all', topic: 'all', group: 'all', level: 'all', priority: 'all', likelihood: btn.dataset.filterOralLike, status: 'all' };
      state.oralLimit = 20; goTo('bank'); return;
    }
    if (btn.dataset.filterOralGroup) {
      state.oralFilters = { search: '', week: 'all', module: 'all', topic: 'all', group: btn.dataset.filterOralGroup, level: 'all', priority: 'all', likelihood: 'all', status: 'all' };
      state.oralLimit = 25; goTo('bank'); return;
    }

    // Oral card actions
    if (btn.dataset.qToggle) {
      const id = btn.dataset.qid, k = btn.dataset.qToggle;
      state.qUI[id] = state.qUI[id] || { hint: false, answer: false, code: false };
      state.qUI[id][k] = !state.qUI[id][k];
      const q = ORAL.find(x => x.id === id);
      const card = document.getElementById('card-' + id);
      if (card && q) card.outerHTML = renderOralCard(q);
      return;
    }
    if (btn.dataset.rate) {
      const id = btn.dataset.qid, val = btn.dataset.rate;
      if (store.ratings[id] === val) delete store.ratings[id];
      else store.ratings[id] = val;
      saveStore();
      const q = ORAL.find(x => x.id === id);
      const card = document.getElementById('card-' + id);
      if (card && q) card.outerHTML = renderOralCard(q);
      return;
    }
    if (btn.dataset.imp) {
      const id = btn.dataset.imp;
      store.important = store.important.includes(id) ? store.important.filter(x => x !== id) : [...store.important, id];
      saveStore();
      const q = ORAL.find(x => x.id === id);
      const card = document.getElementById('card-' + id);
      if (card && q) card.outerHTML = renderOralCard(q);
      return;
    }
    if (btn.dataset.toggleSc) { state.scOpen[btn.dataset.toggleSc] = !state.scOpen[btn.dataset.toggleSc]; render(false); return; }

    // Quiz entry triggers
    if (btn.dataset.qmode) { state.quizConfig.mode = btn.dataset.qmode; render(false); return; }
    if (btn.dataset.quickQuiz) { startQuiz(btn.dataset.quickQuiz); return; }
    if (btn.dataset.startTopicQuiz) { startQuiz('topic', { topic: btn.dataset.startTopicQuiz }); return; }
    if (btn.dataset.startWeekQuiz) { startQuiz('week', { week: Number(btn.dataset.startWeekQuiz) }); return; }
    if (btn.dataset.startPriorityQuiz) { startQuiz('priority', { priority: btn.dataset.startPriorityQuiz }); return; }
    if (btn.dataset.startFileQuiz) { startQuiz('file', { file: btn.dataset.startFileQuiz }); return; }

    // Active Quiz interactions
    if (btn.dataset.quizPick !== undefined && state.quizRun && !state.quizRun.submitted) {
      const run = state.quizRun;
      const qid = run.ids[run.idx];
      run.chosen[qid] = Number(btn.dataset.quizPick);
      render(false);
      return;
    }
    if (btn.dataset.quizJump !== undefined && state.quizRun) {
      state.quizRun.idx = Number(btn.dataset.quizJump);
      render(false);
      return;
    }

    // Mistakes interactions
    if (btn.dataset.toggleMistake) {
      const id = btn.dataset.toggleMistake;
      state.mistakeOpen[id] = !state.mistakeOpen[id];
      render(false); return;
    }
    if (btn.dataset.resolveMistake) {
      const id = btn.dataset.resolveMistake;
      if (store.quizStats[id]) {
        store.quizStats[id].resolved = !store.quizStats[id].resolved;
        saveStore(); render(false);
        toast(store.quizStats[id].resolved ? 'Đã đánh dấu hiểu câu này ✓' : 'Đã mở lại vào danh sách cần ôn.');
      }
      return;
    }

    // Practice entry & actions
    if (btn.dataset.practiceWeek) { state.practice.active = null; state.practice.mode = 'week'; state.practice.week = Number(btn.dataset.practiceWeek); goTo('practice'); return; }
    if (btn.dataset.practiceModule) { state.practice.active = null; state.practice.mode = 'module'; state.practice.moduleId = btn.dataset.practiceModule; goTo('practice'); return; }
    if (btn.dataset.pMode) { state.practice.mode = btn.dataset.pMode; render(false); return; }
    if (btn.dataset.pNext && state.practice.active) {
      const act = state.practice.active;
      const qid = act.ids[act.idx];
      const rating = btn.dataset.pNext;
      const rubricScore = RUBRIC_CRITERIA.filter(c => act.rubric[c.id]).length;
      store.ratings[qid] = rating; saveStore();
      act.answers.push({ id: qid, rating, rubricScore });
      act.idx++;
      if (act.idx >= act.ids.length) finishPractice();
      else { act.userDraft = ''; act.showHint = false; act.revealed = false; act.rubric = {}; act.deadline = Date.now() + act.seconds * 1000; render(true); }
      return;
    }

    // General named actions
    const a = btn.dataset.action;
    if (!a) return;
    if (a === 'reset-oral-filters') {
      state.oralFilters = { search: '', week: 'all', module: 'all', topic: 'all', group: 'all', level: 'all', priority: 'all', likelihood: 'all', status: 'all' };
      state.oralLimit = 15; render(false);
    } else if (a === 'collapse-all-oral') { state.qUI = {}; render(false); }
    else if (a === 'load-more-oral') { state.oralLimit += 20; render(false); }
    else if (a === 'launch-quiz') { startQuiz(state.quizConfig.mode); }
    else if (a === 'quiz-prev' && state.quizRun && state.quizRun.idx > 0) { state.quizRun.idx--; render(true); }
    else if (a === 'quiz-next' && state.quizRun && state.quizRun.idx < state.quizRun.ids.length - 1) { state.quizRun.idx++; render(true); }
    else if (a === 'quiz-flag' && state.quizRun) {
      const id = state.quizRun.ids[state.quizRun.idx];
      state.quizRun.flagged[id] = !state.quizRun.flagged[id];
      render(false);
    }
    else if (a === 'quiz-submit') { submitQuiz(); }
    else if (a === 'quiz-retry' && state.quizRun) { startQuiz(state.quizRun.mode, state.quizRun.extra); }
    else if (a === 'quiz-retry-wrong' && state.quizRun) {
      const wrongIds = state.quizRun.ids.filter(id => state.quizRun.chosen[id] !== QUIZ.find(x => x.id === id).answer);
      if (!wrongIds.length) { toast('Không có câu sai!'); return; }
      const run = state.quizRun;
      state.quizRun = {
        mode: 'mistakes', extra: {}, modeLabel: 'Làm lại các câu sai vừa rồi', gradingMode: 'practice', useTimer: run.useTimer,
        ids: shuffle(wrongIds), idx: 0, chosen: {}, flagged: {}, startedAt: Date.now(), elapsedSec: 0,
        submitted: false, showAllAnswers: false, recorded: false, timerId: run.useTimer ? setInterval(tickQuizTimer, 1000) : null
      };
      render(true);
    }
    else if (a === 'quiz-toggle-all' && state.quizRun) { state.quizRun.showAllAnswers = !state.quizRun.showAllAnswers; render(false); }
    else if (a === 'quiz-back') {
      if (state.quizRun?.timerId) clearInterval(state.quizRun.timerId);
      state.quizRun = null; render(true);
    }
    else if (a === 'start-practice') { startPractice(); }
    else if (a === 'end-practice') { finishPractice(); }
    else if (a === 'restart-practice') { if (state.practice.active?.timerId) clearInterval(state.practice.active.timerId); state.practice.active = null; render(true); }
    else if (a === 'p-hint' && state.practice.active) { state.practice.active.showHint = !state.practice.active.showHint; render(false); }
    else if (a === 'p-reveal' && state.practice.active) { state.practice.active.revealed = true; render(false); }
    else if (a === 'export-json') {
      const blob = new Blob([JSON.stringify({ app: 'TV1 Backend Mastery v4', exportedAt: new Date().toISOString(), ...store }, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob), link = document.createElement('a');
      link.href = url; link.download = 'tv1-auction-study-backup-v4.json'; link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('Đã xuất file JSON sao lưu tiến độ Lý thuyết, Vấn đáp & Quiz!');
    }
    else if (a === 'reset-progress') {
      if (confirm('Xóa toàn bộ tiến độ lý thuyết, vấn đáp, lịch sử Quiz, danh sách câu sai và ghi chú?')) {
        store = { ratings: {}, important: [], notes: {}, weekDone: {}, theoryStatus: {}, oralSessions: [], quizHistory: [], quizStats: {} };
        saveStore(); render(false);
        toast('Đã đặt lại toàn bộ dữ liệu học tập.');
      }
    }
  });

  document.addEventListener('input', e => {
    const id = e.target.id;
    if (id === 'f-search') {
      state.oralFilters.search = e.target.value;
      state.oralLimit = 15;
      const list = filteredOral();
      const vis = list.slice(0, state.oralLimit);
      if ($('#oral-shown-cnt')) $('#oral-shown-cnt').textContent = String(vis.length);
      if ($('#oral-total-cnt')) $('#oral-total-cnt').textContent = String(list.length);
      if ($('#oral-list')) $('#oral-list').innerHTML = vis.length ? vis.map(renderOralCard).join('') : `<div class="card" style="text-align:center;padding:36px;color:var(--muted);">Không có câu hỏi nào khớp từ khóa.</div>`;
    } else if (id === 'exp-search') {
      state.explorerSearch = e.target.value;
      render(false);
      const inp = $('#exp-search');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    } else if (e.target.dataset.noteQid) {
      store.notes[e.target.dataset.noteQid] = e.target.value;
      saveStore();
    } else if (id === 'p-draft' && state.practice.active) {
      state.practice.active.userDraft = e.target.value;
    }
  });

  document.addEventListener('change', e => {
    const id = e.target.id, val = e.target.value;
    if (id === 'f-priority') { state.oralFilters.priority = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-likelihood') { state.oralFilters.likelihood = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-group') { state.oralFilters.group = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-week') { state.oralFilters.week = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-module') { state.oralFilters.module = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-topic') { state.oralFilters.topic = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-level') { state.oralFilters.level = val; state.oralLimit = 15; render(false); }
    else if (id === 'f-status') { state.oralFilters.status = val; state.oralLimit = 15; render(false); }
    else if (id === 'qz-chapter') { state.quizConfig.chapterId = val; render(false); }
    else if (id === 'qz-topic') { state.quizConfig.topic = val; render(false); }
    else if (id === 'qz-week') { state.quizConfig.week = Number(val); render(false); }
    else if (id === 'qz-grading') { state.quizConfig.gradingMode = val; render(false); }
    else if (id === 'qz-timer') { state.quizConfig.useTimer = e.target.checked; render(false); }
    else if (id === 'm-topic') { state.mistakeFilterTopic = val; render(false); }
    else if (id === 'm-show-resolved') { state.mistakeShowResolved = e.target.checked; render(false); }
    else if (id === 'p-week') { state.practice.week = Number(val); render(false); }
    else if (id === 'p-module') { state.practice.moduleId = val; render(false); }
    else if (id === 'p-file') { state.practice.file = val; render(false); }
    else if (id === 'p-count') { state.practice.count = Number(val); render(false); }
    else if (id === 'p-time') { state.practice.seconds = Number(val); render(false); }
    else if (e.target.dataset.rubric && state.practice.active) {
      state.practice.active.rubric[e.target.dataset.rubric] = e.target.checked;
      e.target.closest('.rubric-item')?.classList.toggle('checked', e.target.checked);
    } else if (id === 'import-json' && e.target.files?.[0]) {
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const d = JSON.parse(String(reader.result));
          store.ratings = d.ratings || {};
          store.important = Array.isArray(d.important) ? d.important : [];
          store.notes = d.notes || {};
          store.weekDone = d.weekDone || {};
          store.theoryStatus = d.theoryStatus || {};
          store.oralSessions = Array.isArray(d.oralSessions) ? d.oralSessions : [];
          store.quizHistory = Array.isArray(d.quizHistory) ? d.quizHistory : [];
          store.quizStats = d.quizStats || {};
          saveStore(); render(false);
          toast('Đã khôi phục toàn bộ tiến độ thành công!');
        } catch (err) { toast('File JSON không hợp lệ.'); }
      };
      reader.readAsText(e.target.files[0]);
    }
  });

  window.addEventListener('load', () => {
    if ((state.view === 'backend' && state.backendTab === 'modules') || state.view === 'theory') renderMermaid();
  });

  render(false);
})();

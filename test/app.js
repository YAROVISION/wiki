/**
 * NADS LEARN - Civil Service Test Training App
 * Implements Exchanger Coffee Design System (DESIGN.md)
 */

(function () {
  'use strict';

  // --- Constants & Config ---
  const EXAM_QUESTION_COUNT = 40;
  const EXAM_TIME_SECONDS = 40 * 60; // 40 minutes
  const PASS_THRESHOLD = 30; // 30 out of 40 to pass NADS exam

  const SECTIONS = [
    "I. Питання на перевірку знання Конституції України",
    "II. Питання на перевірку знання Закону України «Про державну службу»",
    "III. Питання на перевірку знання Закону України «Про запобігання корупції»",
    "IV. Питання на перевірку знання спеціального законодавства"
  ];

  const OPTION_LETTERS = ['А', 'Б', 'В', 'Г'];

  // --- State ---
  let allQuestions = [];
  let currentQuestions = [];
  let currentIndex = 0;
  let currentMode = 'practice'; // 'practice' | 'exam' | 'mistakes' | 'stats'
  let selectedSectionFilter = 'ALL';
  
  // User answers mapping: questionId -> selectedOptionIndex (0-3)
  let answers = {};
  
  // Exam timer
  let timerInterval = null;
  let remainingSeconds = EXAM_TIME_SECONDS;

  // Mistakes set stored in LocalStorage
  let mistakes = new Set();
  
  // Stats
  let stats = {
    testsCompleted: 0,
    totalScore: 0,
    totalPossible: 0
  };

  // --- DOM Elements ---
  const tabPractice = document.getElementById('tab-practice');
  const tabExam = document.getElementById('tab-exam');
  const tabMistakes = document.getElementById('tab-mistakes');
  const tabStats = document.getElementById('tab-stats');

  const filterContainer = document.getElementById('filter-container');
  const sectionSelect = document.getElementById('section-select');

  const quizCard = document.getElementById('quiz-card');
  const statsView = document.getElementById('stats-view');

  const badgeMode = document.getElementById('badge-mode');
  const badgeCounter = document.getElementById('badge-counter');
  const examTimer = document.getElementById('exam-timer');
  const progressBarFill = document.getElementById('progress-bar-fill');
  const questionSectionTitle = document.getElementById('question-section-title');
  const questionText = document.getElementById('question-text');
  const optionsContainer = document.getElementById('options-container');
  const feedbackBanner = document.getElementById('feedback-banner');

  const btnPrev = document.getElementById('btn-prev');
  const btnNext = document.getElementById('btn-next');
  const btnFinishExam = document.getElementById('btn-finish-exam');
  const examMapContainer = document.getElementById('exam-map-container');
  const examMap = document.getElementById('exam-map');

  const mistakesCountBadge = document.getElementById('mistakes-count-badge');
  const statTestsCompleted = document.getElementById('stat-tests-completed');
  const statAvgScore = document.getElementById('stat-avg-score');
  const statMistakesCount = document.getElementById('stat-mistakes-count');
  const btnStartExamFromStats = document.getElementById('btn-start-exam-from-stats');
  const btnResetStats = document.getElementById('btn-reset-stats');

  const resultsModal = document.getElementById('results-modal');
  const modalStatusBadge = document.getElementById('modal-status-badge');
  const modalScoreTitle = document.getElementById('modal-score-title');
  const modalScoreSubtitle = document.getElementById('modal-score-subtitle');
  const modalSectionBreakdown = document.getElementById('modal-section-breakdown');
  const modalBtnReview = document.getElementById('modal-btn-review');
  const modalBtnRetry = document.getElementById('modal-btn-retry');

  // --- Initialization ---
  function init() {
    loadStorage();

    // Check if questions are preloaded via window.QUESTIONS_DATA or fetch
    if (window.QUESTIONS_DATA && Array.isArray(window.QUESTIONS_DATA)) {
      allQuestions = window.QUESTIONS_DATA;
      setupApp();
    } else {
      fetch('data/questions.json')
        .then(res => res.json())
        .then(data => {
          allQuestions = data;
          setupApp();
        })
        .catch(err => {
          questionText.textContent = "Помилка завантаження бази питань: " + err;
        });
    }
  }

  function setupApp() {
    setupEventListeners();
    updateMistakesBadge();
    setMode('practice');
  }

  // --- LocalStorage ---
  function loadStorage() {
    try {
      const savedMistakes = localStorage.getItem('nads_mistakes');
      if (savedMistakes) {
        mistakes = new Set(JSON.parse(savedMistakes));
      }
      const savedStats = localStorage.getItem('nads_stats');
      if (savedStats) {
        stats = JSON.parse(savedStats);
      }
    } catch (e) {
      console.warn("Could not load from localStorage", e);
    }
  }

  function saveStorage() {
    try {
      localStorage.setItem('nads_mistakes', JSON.stringify(Array.from(mistakes)));
      localStorage.setItem('nads_stats', JSON.stringify(stats));
    } catch (e) {
      console.warn("Could not save to localStorage", e);
    }
  }

  function updateMistakesBadge() {
    if (mistakesCountBadge) {
      mistakesCountBadge.textContent = `(${mistakes.size})`;
    }
  }

  // --- Mode Switching ---
  function setMode(mode) {
    currentMode = mode;
    currentIndex = 0;
    answers = {};
    stopTimer();

    // Update active tab styles
    [tabPractice, tabExam, tabMistakes, tabStats].forEach(tab => tab.classList.remove('active'));
    if (mode === 'practice') tabPractice.classList.add('active');
    if (mode === 'exam') tabExam.classList.add('active');
    if (mode === 'mistakes') tabMistakes.classList.add('active');
    if (mode === 'stats') tabStats.classList.add('active');

    if (mode === 'stats') {
      quizCard.style.display = 'none';
      filterContainer.style.display = 'none';
      statsView.style.display = 'flex';
      renderStats();
      return;
    }

    quizCard.style.display = 'flex';
    statsView.style.display = 'none';

    if (mode === 'practice') {
      filterContainer.style.display = 'flex';
      badgeMode.textContent = 'РЕЖИМ: ПРАКТИКА';
      examTimer.style.display = 'none';
      btnFinishExam.style.display = 'none';
      examMapContainer.style.display = 'none';
      applyPracticeFilter();
    } else if (mode === 'exam') {
      filterContainer.style.display = 'none';
      badgeMode.textContent = 'РЕЖИМ: ОФІЦІЙНИЙ ІСПИТ';
      examTimer.style.display = 'block';
      btnFinishExam.style.display = 'inline-flex';
      examMapContainer.style.display = 'block';
      generateExamQuestions();
      startTimer();
    } else if (mode === 'mistakes') {
      filterContainer.style.display = 'none';
      badgeMode.textContent = 'РЕЖИМ: РОБОТА НАД ПОМИЛКАМИ';
      examTimer.style.display = 'none';
      btnFinishExam.style.display = 'none';
      examMapContainer.style.display = 'none';
      generateMistakesQuestions();
    }

    renderCurrentQuestion();
  }

  function applyPracticeFilter() {
    if (selectedSectionFilter === 'ALL') {
      currentQuestions = [...allQuestions];
    } else {
      currentQuestions = allQuestions.filter(q => q.section === selectedSectionFilter);
    }
  }

  function generateExamQuestions() {
    // Exact NADS exam format: 10 random questions from each of the 4 sections
    const examSet = [];
    SECTIONS.forEach(sec => {
      const secPool = allQuestions.filter(q => q.section.includes(sec.split(' ')[1]));
      const shuffled = [...secPool].sort(() => 0.5 - Math.random());
      examSet.push(...shuffled.slice(0, 10));
    });

    // If for some reason less than 40, fill randomly
    if (examSet.length < EXAM_QUESTION_COUNT) {
      const remaining = allQuestions.filter(q => !examSet.includes(q));
      const shuffledRem = [...remaining].sort(() => 0.5 - Math.random());
      examSet.push(...shuffledRem.slice(0, EXAM_QUESTION_COUNT - examSet.length));
    }

    currentQuestions = examSet;
    renderExamMap();
  }

  function generateMistakesQuestions() {
    const list = allQuestions.filter(q => mistakes.has(q.id));
    if (list.length === 0) {
      currentQuestions = [];
    } else {
      currentQuestions = list;
    }
  }

  // --- Rendering Question ---
  function renderCurrentQuestion() {
    feedbackBanner.className = 'feedback-box body-md';
    feedbackBanner.style.display = 'none';

    if (!currentQuestions || currentQuestions.length === 0) {
      questionText.textContent = currentMode === 'mistakes' 
        ? "У вас немає збережених помилок! Ви чудово впоралися." 
        : "Питання для вибраного фільтра відсутні.";
      questionSectionTitle.textContent = "";
      optionsContainer.innerHTML = "";
      badgeCounter.textContent = "0 / 0";
      progressBarFill.style.width = "0%";
      btnPrev.disabled = true;
      btnNext.disabled = true;
      return;
    }

    const q = currentQuestions[currentIndex];
    badgeCounter.textContent = `ПИТАННЯ ${currentIndex + 1} / ${currentQuestions.length}`;
    const progressPct = ((currentIndex + 1) / currentQuestions.length) * 100;
    progressBarFill.style.width = `${progressPct}%`;

    questionSectionTitle.textContent = q.section;
    questionText.textContent = `${q.number_in_section || q.id}. ${q.question}`;

    optionsContainer.innerHTML = "";
    const isAnswered = answers.hasOwnProperty(q.id);
    const selectedIdx = answers[q.id];

    q.options.forEach((optText, idx) => {
      const btn = document.createElement('button');
      btn.className = 'option-btn';
      btn.dataset.index = idx;

      const letterLabel = document.createElement('span');
      letterLabel.className = 'option-label label-caps';
      letterLabel.textContent = OPTION_LETTERS[idx] || (idx + 1);

      const textSpan = document.createElement('span');
      textSpan.className = 'option-text body-md';
      textSpan.textContent = optText;

      btn.appendChild(letterLabel);
      btn.appendChild(textSpan);

      // In Practice / Mistakes mode: show instant feedback once answered
      if (isAnswered) {
        btn.classList.add('disabled');
        if (currentMode === 'practice' || currentMode === 'mistakes') {
          if (idx === q.correct_index) {
            btn.classList.add('correct');
          } else if (idx === selectedIdx) {
            btn.classList.add('incorrect');
          }
        } else if (currentMode === 'exam') {
          // In exam mode, just show which option is currently selected
          if (idx === selectedIdx) {
            btn.classList.add('selected');
          }
        }
      }

      btn.addEventListener('click', () => handleOptionClick(idx));
      optionsContainer.appendChild(btn);
    });

    // Update feedback banner in practice/mistakes
    if (isAnswered && (currentMode === 'practice' || currentMode === 'mistakes')) {
      if (selectedIdx === q.correct_index) {
        feedbackBanner.className = 'feedback-box correct body-md';
        feedbackBanner.textContent = '✓ ПРАВИЛЬНО! Відповідь вірна.';
      } else {
        const correctLetter = OPTION_LETTERS[q.correct_index] || (q.correct_index + 1);
        feedbackBanner.className = 'feedback-box incorrect body-md';
        feedbackBanner.textContent = `✗ ПОМИЛКА. Правильний варіант: [ ${correctLetter} ] ${q.options[q.correct_index]}`;
      }
    }

    // Navigation buttons state
    btnPrev.disabled = currentIndex === 0;
    btnNext.disabled = currentIndex === currentQuestions.length - 1;

    // Update exam map
    if (currentMode === 'exam') {
      updateExamMap();
    }
  }

  // --- Option Selection Logic ---
  function handleOptionClick(optionIdx) {
    if (!currentQuestions || currentQuestions.length === 0) return;
    const q = currentQuestions[currentIndex];

    // If already answered in practice mode, ignore clicks
    if (answers.hasOwnProperty(q.id) && currentMode !== 'exam') {
      return;
    }

    answers[q.id] = optionIdx;

    const isCorrect = (optionIdx === q.correct_index);

    // Track mistakes
    if (!isCorrect) {
      mistakes.add(q.id);
    } else {
      if (currentMode === 'mistakes') {
        // If answered correctly in mistakes mode, remove it!
        mistakes.delete(q.id);
      }
    }
    saveStorage();
    updateMistakesBadge();

    renderCurrentQuestion();
  }

  // --- Exam Map ---
  function renderExamMap() {
    examMap.innerHTML = "";
    currentQuestions.forEach((q, idx) => {
      const item = document.createElement('div');
      item.className = 'map-item label-caps';
      item.textContent = idx + 1;
      item.addEventListener('click', () => {
        currentIndex = idx;
        renderCurrentQuestion();
      });
      examMap.appendChild(item);
    });
    updateExamMap();
  }

  function updateExamMap() {
    const items = examMap.children;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const q = currentQuestions[i];
      item.className = 'map-item label-caps';
      if (i === currentIndex) item.classList.add('current');
      if (answers.hasOwnProperty(q.id)) item.classList.add('answered');
    }
  }

  // --- Timer ---
  function startTimer() {
    remainingSeconds = EXAM_TIME_SECONDS;
    updateTimerDisplay();
    clearInterval(timerInterval);
    timerInterval = setInterval(() => {
      remainingSeconds--;
      updateTimerDisplay();
      if (remainingSeconds <= 0) {
        clearInterval(timerInterval);
        finishExam();
      }
    }, 1000);
  }

  function stopTimer() {
    if (timerInterval) clearInterval(timerInterval);
    examTimer.classList.remove('warning');
  }

  function updateTimerDisplay() {
    const mins = Math.floor(remainingSeconds / 60);
    const secs = remainingSeconds % 60;
    examTimer.textContent = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    if (remainingSeconds < 300) {
      examTimer.classList.add('warning');
    } else {
      examTimer.classList.remove('warning');
    }
  }

  // --- Exam Finishing & Scoring ---
  function finishExam() {
    stopTimer();

    let correctCount = 0;
    const breakdown = {};

    currentQuestions.forEach(q => {
      const sec = q.section;
      if (!breakdown[sec]) breakdown[sec] = { total: 0, correct: 0 };
      breakdown[sec].total++;

      const userAns = answers[q.id];
      if (userAns === q.correct_index) {
        correctCount++;
        breakdown[sec].correct++;
      } else {
        mistakes.add(q.id);
      }
    });

    saveStorage();
    updateMistakesBadge();

    // Update global statistics
    stats.testsCompleted++;
    stats.totalScore += correctCount;
    stats.totalPossible += currentQuestions.length;
    saveStorage();

    // Show Results Modal
    const passed = correctCount >= PASS_THRESHOLD;
    modalStatusBadge.textContent = passed ? 'ТЕСТ СКЛАДЕНО' : 'НЕ СКЛАДЕНО';
    modalStatusBadge.style.backgroundColor = passed ? 'var(--color-success)' : 'var(--color-error)';
    modalStatusBadge.style.color = '#1C100A';

    modalScoreTitle.textContent = `${correctCount} / ${currentQuestions.length}`;
    modalScoreSubtitle.textContent = passed
      ? `Вітаємо! Ви успішно набрали ${correctCount} балів (прохідний бал — ${PASS_THRESHOLD}).`
      : `На жаль, набрано лише ${correctCount} балів із 40. Для складання іспиту потрібно щонайменше ${PASS_THRESHOLD} правильних відповідей.`;

    let breakdownHtml = `<div style="font-weight: 700; margin-bottom: 8px;" class="label-caps">РОЗБИВКА ЗА РОЗДІЛАМИ:</div>`;
    Object.keys(breakdown).forEach(sec => {
      const b = breakdown[sec];
      const pct = Math.round((b.correct / b.total) * 100);
      breakdownHtml += `
        <div style="display: flex; justify-content: space-between; margin-bottom: 4px;">
          <span>${sec}</span>
          <span style="font-weight: 700;">${b.correct}/${b.total} (${pct}%)</span>
        </div>
      `;
    });
    modalSectionBreakdown.innerHTML = breakdownHtml;

    resultsModal.classList.add('active');
  }

  // --- Stats View ---
  function renderStats() {
    statTestsCompleted.textContent = stats.testsCompleted;
    if (stats.totalPossible > 0) {
      const avg = Math.round((stats.totalScore / stats.totalPossible) * 100);
      statAvgScore.textContent = `${avg}%`;
    } else {
      statAvgScore.textContent = '0%';
    }
    statMistakesCount.textContent = mistakes.size;
  }

  // --- Event Listeners ---
  function setupEventListeners() {
    tabPractice.addEventListener('click', () => setMode('practice'));
    tabExam.addEventListener('click', () => setMode('exam'));
    tabMistakes.addEventListener('click', () => setMode('mistakes'));
    tabStats.addEventListener('click', () => setMode('stats'));

    sectionSelect.addEventListener('change', (e) => {
      selectedSectionFilter = e.target.value;
      currentIndex = 0;
      applyPracticeFilter();
      renderCurrentQuestion();
    });

    btnPrev.addEventListener('click', () => {
      if (currentIndex > 0) {
        currentIndex--;
        renderCurrentQuestion();
      }
    });

    btnNext.addEventListener('click', () => {
      if (currentIndex < currentQuestions.length - 1) {
        currentIndex++;
        renderCurrentQuestion();
      }
    });

    btnFinishExam.addEventListener('click', () => {
      const answeredCount = Object.keys(answers).length;
      if (answeredCount < currentQuestions.length) {
        if (!confirm(`Ви відповіли на ${answeredCount} із ${currentQuestions.length} питань. Завершити іспит зараз?`)) {
          return;
        }
      }
      finishExam();
    });

    modalBtnReview.addEventListener('click', () => {
      resultsModal.classList.remove('active');
      setMode('mistakes');
    });

    modalBtnRetry.addEventListener('click', () => {
      resultsModal.classList.remove('active');
      setMode('exam');
    });

    btnStartExamFromStats.addEventListener('click', () => setMode('exam'));

    btnResetStats.addEventListener('click', () => {
      if (confirm("Скинути статистику та список збережених помилок?")) {
        stats = { testsCompleted: 0, totalScore: 0, totalPossible: 0 };
        mistakes.clear();
        saveStorage();
        updateMistakesBadge();
        renderStats();
      }
    });

    // Keyboard Shortcuts
    document.addEventListener('keydown', (e) => {
      // Don't intercept when focusing inputs or modals if any
      if (e.target.tagName === 'SELECT' || e.target.tagName === 'INPUT') return;

      if (resultsModal.classList.contains('active')) {
        if (e.key === 'Escape') resultsModal.classList.remove('active');
        return;
      }

      // Keys 1, 2, 3, 4
      if (['1', '2', '3', '4'].includes(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        handleOptionClick(idx);
      }
      // Letters A, B, C, D (or Ukrainian equivalents: А, Б, В, Г)
      const keyUpper = e.key.toUpperCase();
      if (keyUpper === 'A' || keyUpper === 'А') handleOptionClick(0);
      if (keyUpper === 'B' || keyUpper === 'Б') handleOptionClick(1);
      if (keyUpper === 'C' || keyUpper === 'V' || keyUpper === 'В') handleOptionClick(2);
      if (keyUpper === 'D' || keyUpper === 'G' || keyUpper === 'Г') handleOptionClick(3);

      // Navigation
      if (e.key === 'ArrowRight' || e.key === ' ') {
        e.preventDefault();
        if (currentIndex < currentQuestions.length - 1) {
          currentIndex++;
          renderCurrentQuestion();
        }
      }
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        if (currentIndex > 0) {
          currentIndex--;
          renderCurrentQuestion();
        }
      }
    });
  }

  // Run on DOM ready
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

// CSV Parsing Utility (handles quotes, double-quotes, commas, newlines)
function parseCSV(text) {
    const lines = [];
    let row = [""];
    let inQuotes = false;

    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        const next = text[i + 1];

        if (c === '"') {
            if (inQuotes && next === '"') {
                row[row.length - 1] += '"';
                i++; // Skip the next quote
            } else {
                inQuotes = !inQuotes;
            }
        } else if (c === ',' && !inQuotes) {
            row.push("");
        } else if ((c === '\r' || c === '\n') && !inQuotes) {
            if (c === '\r' && next === '\n') i++;
            lines.push(row);
            row = [""];
        } else {
            row[row.length - 1] += c;
        }
    }
    if (row.length > 1 || row[0] !== "") {
        lines.push(row);
    }
    return lines;
}

// Convert state array back to CSV string
function stateToCSV(lecturesList, subject = currentSubject) {
    if (subject === 'daily') {
        const headers = [
            "Date", "Month", "Day", "Phase", "Time", "Subject", "Task", "Completed", "Notes", "Weak Topic"
        ];
        const rows = lecturesList.map(l => {
            const escape = (val) => {
                if (val === null || val === undefined) return '';
                let str = String(val);
                if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
                    return `"${str.replace(/"/g, '""')}"`;
                }
                return str;
            };
            return [
                escape(l.date),
                escape(l.month),
                l.day,
                escape(l.phase),
                escape(l.time),
                escape(l.subject),
                escape(l.task),
                l.completed ? "True" : "False",
                escape(l.notes),
                l.weakTopic ? "True" : "False"
            ].join(',');
        });
        return [headers.join(','), ...rows].join('\n');
    }

    const headers = [
        "Lecture", "Phase", "Topic", "Class No", "Completed",
        "Notes making", "Revision 1", "Revision 2", "Questions Solved", "Weak Topic",
        "Date Completed", "Notes"
    ];

    const rows = lecturesList.map(l => {
        const escape = (val) => {
            if (val === null || val === undefined) return '';
            let str = String(val);
            if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
                return `"${str.replace(/"/g, '""')}"`;
            }
            return str;
        };

        return [
            escape(l.lecture),
            escape(l.phase),
            escape(l.topic),
            l.classNo,
            l.completed ? "True" : "False",
            l.notesMaking ? "True" : "False",
            l.revision1 ? "True" : "False",
            l.revision2 ? "True" : "False",
            l.questionsSolved !== null ? l.questionsSolved : '',
            l.weakTopic ? "True" : "False",
            escape(l.dateCompleted),
            escape(l.notes)
        ].join(',');
    });

    return [headers.join(','), ...rows].join('\n');
}

// Application State
let lectures = [];
let currentSubject = "maths"; // "maths", "gk", "reasoning", "english"
let currentFilterPhase = "All"; // Dynamic categories depending on active subject
let currentFilterStatus = "All"; // "All", "Completed", "Pending", "Rev1", "Rev2", "Weak"
let currentFilterTopic = "All";
let searchQuery = "";
let currentEditingIndex = null; // For the notes drawer

// Daily Routine State
let currentDailyDay = 2; // Default to Day 2 (matches 2026-09-02)
let currentDailyDate = "2026-09-02";
let currentDailyViewMode = "day"; // "day" (13 slots) or "all" (120 days)
let dailyEventsBound = false;

// Cloud Sync State
let githubToken = localStorage.getItem('ssc_maths_github_token') || '';
let gistId = localStorage.getItem('ssc_maths_gist_id') || '';
let syncStatus = 'local'; // 'local', 'syncing', 'synced', 'error'
let syncTimeout = null;

// Initialize App
window.addEventListener('DOMContentLoaded', () => {
    // Theme setup
    const savedTheme = localStorage.getItem('ssc_maths_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    const themeIcon = document.getElementById('theme-icon');
    if (themeIcon) {
        updateThemeIcon(savedTheme);
    }

    // Set initial subject color theme on html tag
    document.documentElement.setAttribute('data-subject', currentSubject);

    // Load Data
    loadState();

    // Initialize Cloud Sync Settings and Badge
    loadCloudSettingsState();

    // Populate dynamic filter tabs based on active subject
    populatePhaseTabs();

    // Populate Dynamic Filters
    populateTopicFilter();

    // Bind Event Listeners
    setupEventListeners();

    // Initial Render
    updateDashboard();
    renderLectures();

    // Auto-pull from cloud on start if configured
    if (githubToken && gistId) {
        pullFromCloud();
    }
});

// Load progress state from localStorage or default CSV
function loadState() {
    const key = `ssc_${currentSubject}_progress`;
    const saved = localStorage.getItem(key);
    if (saved) {
        try {
            lectures = JSON.parse(saved);
        } catch (e) {
            console.error(`Error parsing saved progress state for ${currentSubject}. Reloading defaults.`, e);
            loadDefaults();
        }
    } else {
        loadDefaults();
    }
}

// Load default data from raw CSV variables
function loadDefaults() {
    let rawData;
    if (currentSubject === 'maths') {
        rawData = typeof defaultCsvData !== 'undefined' ? defaultCsvData : '';
    } else if (currentSubject === 'gk') {
        rawData = typeof defaultGkCsv !== 'undefined' ? defaultGkCsv : '';
    } else if (currentSubject === 'reasoning') {
        rawData = typeof defaultReasoningCsv !== 'undefined' ? defaultReasoningCsv : '';
    } else if (currentSubject === 'english') {
        rawData = typeof defaultEnglishCsv !== 'undefined' ? defaultEnglishCsv : '';
    } else if (currentSubject === 'daily') {
        rawData = typeof defaultDailyCsv !== 'undefined' ? defaultDailyCsv : '';
    }

    if (!rawData) {
        console.error(`Default data not found for subject: ${currentSubject}`);
        return;
    }

    const parsed = parseCSV(rawData);
    if (parsed.length <= 1) {
        console.error("Parsed CSV is empty or invalid.");
        return;
    }

    // Daily Routine parser
    if (currentSubject === 'daily') {
        lectures = parsed.slice(1)
            .filter(row => row.length >= 7 && row[0].trim() !== "")
            .map((row, idx) => ({
                id: idx,
                date: row[0].trim(),
                month: row[1].trim(),
                day: parseInt(row[2]) || 1,
                phase: row[3].trim(),
                time: row[4].trim(),
                subject: row[5].trim(),
                task: row[6].trim(),
                completed: row[7] === 'True' || row[7] === 'true' || row[7] === '1',
                notes: row[8] || "",
                weakTopic: row[9] === 'True' || row[9] === 'true' || row[9] === '1'
            }));
        saveState();
        return;
    }

    // Skip header row
    lectures = parsed.slice(1)
        .filter(row => row.length >= 4 && row[0].trim() !== "")
        .map((row, idx) => {
            return {
                id: idx,
                lecture: row[0],
                phase: row[1],
                topic: row[2],
                classNo: parseInt(row[3]) || 0,
                completed: row[4] === 'True',
                notesMaking: row[5] === 'True',
                revision1: row[6] === 'True',
                revision2: row[7] === 'True',
                questionsSolved: row[8] ? parseInt(row[8]) || 0 : 0,
                weakTopic: row[9] === 'True',
                dateCompleted: row[10] || "",
                notes: row[11] || ""
            };
        });

    saveState();
}

function saveState() {
    const key = `ssc_${currentSubject}_progress`;
    localStorage.setItem(key, JSON.stringify(lectures));
    triggerAutoSync();
}

// Switch between subjects
function switchSubject(subject) {
    currentSubject = subject;

    // Update HTML attribute for dynamic color styling overrides
    document.documentElement.setAttribute('data-subject', subject);

    // Update headers and search bar labels
    const titleEl = document.getElementById('subject-title');
    const descEl = document.getElementById('subject-desc');
    const nextLabel = document.querySelector('#next-up-container').parentElement.querySelector('.stat-label');

    if (titleEl) titleEl.textContent = "Study Tracker";
    document.title = "Study Tracker";

    if (subject === 'maths') {
        if (descEl) descEl.textContent = "Mathematics progress, revision, and syllabus mastery";
        if (nextLabel) nextLabel.textContent = "Next Lecture";
    } else if (subject === 'gk') {
        if (descEl) descEl.textContent = "History, Geography, Polity, Science & General Awareness";
        if (nextLabel) nextLabel.textContent = "Next Topic";
    } else if (subject === 'reasoning') {
        if (descEl) descEl.textContent = "Time practice, visual, logical, and analytical topics";
        if (nextLabel) nextLabel.textContent = "Next Topic";
    } else if (subject === 'english') {
        if (descEl) descEl.textContent = "Grammar rules, vocabulary lists, and comprehensions";
        if (nextLabel) nextLabel.textContent = "Next Topic";
    } else if (subject === 'daily') {
        if (titleEl) titleEl.textContent = "Daily Routine & Habit Tracker";
        if (descEl) descEl.textContent = "4-Month Master Study Schedule (120 Days) • Timed Slots • Focus & Discipline";
        if (nextLabel) nextLabel.textContent = "Active / Next Slot";
        document.title = "Daily Study Tracker";
    }

    // Daily Nav Panel toggle
    const dailyNav = document.getElementById('daily-nav-panel');
    if (dailyNav) {
        dailyNav.style.display = (subject === 'daily') ? 'flex' : 'none';
    }

    // Reset filters
    currentFilterPhase = "All";
    currentFilterStatus = "All";
    currentFilterTopic = "All";
    searchQuery = "";

    // Clear inputs in DOM
    document.getElementById('search-input').value = '';
    document.querySelectorAll('.pill-btn').forEach(b => {
        if (b.getAttribute('data-status') === 'All') b.classList.add('active');
        else b.classList.remove('active');
    });

    // Re-initialize dynamic layout components
    loadState();
    if (subject === 'daily') {
        initDailyControls();
    }
    populatePhaseTabs();
    populateTopicFilter();
    updateDashboard();
    renderLectures();
}

// Populate search filter phase tabs dynamically based on category groupings of the active subject
function populatePhaseTabs() {
    const tabContainer = document.querySelector('.filter-tabs');
    if (!tabContainer) return;

    if (currentSubject === 'daily') {
        const phases = ["Foundation", "Syllabus Completion", "PYQs + Completion", "Revision + Mock Tests"];
        let html = `<button class="tab-btn active" data-phase="All">All Phases</button>`;
        phases.forEach((phase, idx) => {
            html += `<button class="tab-btn" data-phase="${phase}">M${idx + 1}: ${phase}</button>`;
        });
        tabContainer.innerHTML = html;

        document.querySelectorAll('.tab-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
                e.currentTarget.classList.add('active');
                currentFilterPhase = e.currentTarget.getAttribute('data-phase');
                renderLectures();
            });
        });
        return;
    }

    const phases = [...new Set(lectures.map(l => l.phase))].filter(Boolean);

    let html = `<button class="tab-btn active" data-phase="All">All Parts</button>`;
    phases.forEach(phase => {
        html += `<button class="tab-btn" data-phase="${phase}">${phase}</button>`;
    });

    tabContainer.innerHTML = html;

    // Re-bind listeners to newly created tabs
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            currentFilterPhase = e.currentTarget.getAttribute('data-phase');
            renderLectures();
        });
    });
}

// Extract unique topics or subjects to fill select filter dropdown
function populateTopicFilter() {
    const topicSelect = document.getElementById('topic-filter');
    if (!topicSelect) return;

    if (currentSubject === 'daily') {
        topicSelect.innerHTML = `
            <option value="All">All Subjects</option>
            <option value="Maths">📐 Maths</option>
            <option value="English">🔤 English</option>
            <option value="Reasoning">🧠 Reasoning</option>
            <option value="GK/GS">🌎 GK/GS</option>
            <option value="PYQ">🎯 PYQ / Mock Tests</option>
            <option value="Revision">🔄 Revision</option>
            <option value="Break">☕ Breaks</option>
        `;
        return;
    }

    // Get unique topics sorted alphabetically
    const topics = [...new Set(lectures.map(l => l.topic))].filter(Boolean).sort();

    // Clear and add "All Topics"
    topicSelect.innerHTML = '<option value="All">All Topics</option>';

    topics.forEach(topic => {
        const option = document.createElement('option');
        option.value = topic;
        option.textContent = topic;
        topicSelect.appendChild(option);
    });
}

// Compute Statistics & Update Widgets
function updateDashboard() {
    if (currentSubject === 'daily') {
        updateDailyDashboard();
        return;
    }

    // Restore standard headers/labels if previously on daily
    const totalLabel = document.querySelector('#total-stats-value')?.parentElement?.querySelector('.stat-label');
    if (totalLabel) totalLabel.textContent = "Total Completion";

    const qLabel = document.getElementById('questions-stats-value')?.parentElement?.querySelector('.stat-label');
    if (qLabel) qLabel.textContent = "Questions Solved";

    const wLabel = document.getElementById('weak-stats-value')?.parentElement?.querySelector('.stat-label');
    if (wLabel) wLabel.textContent = "Weak Topics";

    const revHeaders = document.querySelectorAll('.revision-progress-header');
    if (revHeaders.length >= 3) {
        revHeaders[0].querySelector('span').textContent = "Notes Made";
        revHeaders[1].querySelector('span').textContent = "Revision 1";
        revHeaders[2].querySelector('span').textContent = "Revision 2";
    }

    const total = lectures.length;
    const completed = lectures.filter(l => l.completed).length;
    const progressPercent = total > 0 ? Math.round((completed / total) * 100) : 0;

    // Notes and Revisions
    const notesMade = lectures.filter(l => l.notesMaking).length;
    const rev1 = lectures.filter(l => l.revision1).length;
    const rev2 = lectures.filter(l => l.revision2).length;
    const notesPercent = completed > 0 ? Math.round((notesMade / completed) * 100) : 0;
    const rev1Percent = completed > 0 ? Math.round((rev1 / completed) * 100) : 0;
    const rev2Percent = completed > 0 ? Math.round((rev2 / completed) * 100) : 0;

    // Questions and Weak Areas
    const totalQuestions = lectures.reduce((sum, l) => sum + (l.questionsSolved || 0), 0);
    const weakTopics = lectures.filter(l => l.weakTopic).length;

    // Streak calculation
    const streak = calculateStreak();

    // Next Suggestion
    const nextLecture = lectures.find(l => !l.completed);

    // Update DOM Stats
    document.getElementById('total-stats-value').textContent = `${completed}/${total}`;
    document.getElementById('progress-percent-text').textContent = `${progressPercent}%`;

    // Circular Progress stroke transition
    const circle = document.getElementById('progress-ring-circle');
    if (circle) {
        const radius = circle.r.baseVal.value;
        const circumference = 2 * Math.PI * radius;
        circle.style.strokeDasharray = `${circumference} ${circumference}`;
        const offset = circumference - (progressPercent / 100) * circumference;
        circle.style.strokeDashoffset = offset;
    }

    // Update Revisions/Notes Progress
    document.getElementById('notes-stats-label').textContent = `${notesMade}/${completed}`;
    document.getElementById('notes-progress-fill').style.width = `${notesPercent}%`;
    document.getElementById('rev1-stats-label').textContent = `${rev1}/${completed}`;
    document.getElementById('rev1-progress-fill').style.width = `${rev1Percent}%`;
    document.getElementById('rev2-stats-label').textContent = `${rev2}/${completed}`;
    document.getElementById('rev2-progress-fill').style.width = `${rev2Percent}%`;

    // Update Questions & Weak
    document.getElementById('questions-stats-value').textContent = totalQuestions;
    document.getElementById('weak-stats-value').textContent = weakTopics;

    // Update Streak
    document.getElementById('streak-value').textContent = streak;

    // Update Next Up Widget
    const nextContainer = document.getElementById('next-up-container');
    if (nextLecture) {
        nextContainer.innerHTML = `
            <div class="next-up-action">
                <div class="stat-content">
                    <span class="next-title">${nextLecture.lecture}</span>
                    <span class="next-topic">${nextLecture.phase} • ${nextLecture.topic}</span>
                </div>
                <button class="btn btn-primary btn-icon" id="quick-complete-next" data-id="${nextLecture.id}" title="Mark Complete">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                </button>
            </div>
        `;
        document.getElementById('quick-complete-next').addEventListener('click', (e) => {
            const id = parseInt(e.currentTarget.getAttribute('data-id'));
            toggleComplete(id, true);
        });
    } else {
        nextContainer.innerHTML = `
            <div class="next-up-action">
                <div class="stat-content">
                    <span class="next-title" style="color: var(--success)">🎉 Syllabus Complete!</span>
                    <span class="next-topic">All modules completed</span>
                </div>
            </div>
        `;
    }

    // Update Phase Breakdown Grid
    updatePhaseStats();
}

// Dedicated Dashboard stats for Daily Routine mode
function updateDailyDashboard() {
    const todaySlots = lectures.filter(l => l.date === currentDailyDate);
    const todayTotal = todaySlots.length || 13;
    const todayDone = todaySlots.filter(l => l.completed).length;
    const todayPercent = Math.round((todayDone / todayTotal) * 100);

    const studySlots = todaySlots.filter(l => l.subject !== 'Break');
    const studyDone = studySlots.filter(l => l.completed).length;
    const studyPercent = studySlots.length > 0 ? Math.round((studyDone / studySlots.length) * 100) : 0;

    const breakSlots = todaySlots.filter(l => l.subject === 'Break');
    const breakDone = breakSlots.filter(l => l.completed).length;
    const breakPercent = breakSlots.length > 0 ? Math.round((breakDone / breakSlots.length) * 100) : 0;

    // 120-Day overall completion
    const allCompleted = lectures.filter(l => l.completed).length;
    const allTotal = lectures.length || 1560;
    const overallPercent = Math.round((allCompleted / allTotal) * 100);

    // Card 1: Today's progress ring
    const totalLabel = document.querySelector('#total-stats-value')?.parentElement?.querySelector('.stat-label');
    if (totalLabel) totalLabel.textContent = currentDailyViewMode === 'day' ? "Today's Target" : "120-Day Plan";

    const displayDone = currentDailyViewMode === 'day' ? todayDone : allCompleted;
    const displayTotal = currentDailyViewMode === 'day' ? todayTotal : allTotal;
    const displayPercent = currentDailyViewMode === 'day' ? todayPercent : overallPercent;

    document.getElementById('total-stats-value').textContent = `${displayDone}/${displayTotal}`;
    document.getElementById('progress-percent-text').textContent = `${displayPercent}%`;

    const circle = document.getElementById('progress-ring-circle');
    if (circle) {
        const radius = circle.r.baseVal.value;
        const circumference = 2 * Math.PI * radius;
        circle.style.strokeDasharray = `${circumference} ${circumference}`;
        const offset = circumference - (displayPercent / 100) * circumference;
        circle.style.strokeDashoffset = offset;
    }

    // Card 2: Study Tasks / Breaks / Overall
    const revHeaders = document.querySelectorAll('.revision-progress-header');
    if (revHeaders.length >= 3) {
        revHeaders[0].querySelector('span').textContent = "Study Slots";
        revHeaders[1].querySelector('span').textContent = "Breaks Taken";
        revHeaders[2].querySelector('span').textContent = "120-Day Plan";
    }

    document.getElementById('notes-stats-label').textContent = `${studyDone}/${studySlots.length}`;
    document.getElementById('notes-progress-fill').style.width = `${studyPercent}%`;

    document.getElementById('rev1-stats-label').textContent = `${breakDone}/${breakSlots.length}`;
    document.getElementById('rev1-progress-fill').style.width = `${breakPercent}%`;

    document.getElementById('rev2-stats-label').textContent = `${allCompleted}/${allTotal}`;
    document.getElementById('rev2-progress-fill').style.width = `${overallPercent}%`;

    // Card 3: Study Focus Time & Weak / Priority Slots
    const qLabel = document.getElementById('questions-stats-value')?.parentElement?.querySelector('.stat-label');
    if (qLabel) qLabel.textContent = "Study Time Today";
    document.getElementById('questions-stats-value').textContent = "8.5h";

    const wLabel = document.getElementById('weak-stats-value')?.parentElement?.querySelector('.stat-label');
    if (wLabel) wLabel.textContent = "Priority Slots";
    const weakCount = todaySlots.filter(l => l.weakTopic).length;
    document.getElementById('weak-stats-value').textContent = weakCount;

    // Streak calculation
    const streak = calculateStreak();
    document.getElementById('streak-value').textContent = streak;

    // Card 4: Next Slot for current day
    const nextSlot = todaySlots.find(l => !l.completed);
    const nextContainer = document.getElementById('next-up-container');
    if (nextSlot) {
        nextContainer.innerHTML = `
            <div class="next-up-action">
                <div class="stat-content">
                    <span class="next-title">${nextSlot.time} • ${nextSlot.subject}</span>
                    <span class="next-topic">${nextSlot.task} (Day ${nextSlot.day})</span>
                </div>
                <button class="btn btn-primary btn-icon" id="quick-complete-next" data-id="${nextSlot.id}" title="Mark Slot Done">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                        <polyline points="20 6 9 17 4 12"></polyline>
                    </svg>
                </button>
            </div>
        `;
        document.getElementById('quick-complete-next').addEventListener('click', (e) => {
            const id = parseInt(e.currentTarget.getAttribute('data-id'));
            toggleDailyComplete(id, true);
        });
    } else {
        nextContainer.innerHTML = `
            <div class="next-up-action">
                <div class="stat-content">
                    <span class="next-title" style="color: var(--success)">🎉 Day ${currentDailyDay} Done!</span>
                    <span class="next-topic">All ${todayTotal} slots completed today</span>
                </div>
            </div>
        `;
    }

    // Update Phase Breakdown Grid
    updatePhaseStats();
}

// Generate phase progress bars dynamically based on active subject phase groupings
function updatePhaseStats() {
    const container = document.getElementById('phase-cards-container');
    if (!container) return;

    container.innerHTML = '';

    const phases = [];
    lectures.forEach(l => {
        if (!phases.includes(l.phase)) {
            phases.push(l.phase);
        }
    });

    phases.forEach((phase, idx) => {
        const phaseLectures = lectures.filter(l => l.phase === phase);
        const total = phaseLectures.length;
        const completed = phaseLectures.filter(l => l.completed).length;
        const percent = total > 0 ? Math.round((completed / total) * 100) : 0;

        let gradient = 'linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%)';
        if (currentSubject === 'gk') {
            gradient = 'linear-gradient(135deg, #0ea5e9 0%, #2563eb 100%)';
        } else if (currentSubject === 'reasoning') {
            gradient = 'linear-gradient(135deg, #a855f7 0%, #7c3aed 100%)';
        } else if (currentSubject === 'english') {
            gradient = 'linear-gradient(135deg, #ec4899 0%, #db2777 100%)';
        }

        const card = document.createElement('div');
        card.className = 'phase-card';
        card.innerHTML = `
            <div class="phase-card-header">
                <span class="phase-name">${phase}</span>
                <span class="phase-badge foundation" style="background: rgba(99, 102, 241, 0.1); color: var(--primary); font-size:0.65rem;">Part ${idx + 1}</span>
            </div>
            <div class="progress-bar-bg">
                <div class="progress-bar-fill" style="width: ${percent}%; background: ${gradient}"></div>
            </div>
            <div class="phase-stats">
                <span>Topics Completed:</span>
                <span style="font-weight:700;">${completed}/${total} (${percent}%)</span>
            </div>
        `;
        container.appendChild(card);
    });
}

// Calculate study streak based on completion dates
function calculateStreak() {
    let dates = [];
    if (currentSubject === 'daily') {
        dates = lectures
            .filter(l => l.completed && l.date)
            .map(l => l.date)
            .sort();
    } else {
        dates = lectures
            .map(l => l.dateCompleted)
            .filter(d => d && /^\d{4}-\d{2}-\d{2}$/.test(d))
            .sort();
    }

    if (dates.length === 0) return 0;

    const uniqueDates = [...new Set(dates)];

    const dateObjs = uniqueDates.map(d => {
        const [year, month, day] = d.split('-').map(Number);
        return new Date(year, month - 1, day);
    });

    dateObjs.sort((a, b) => b - a);

    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);

    let latestCompletion = dateObjs[0];

    if (latestCompletion < yesterday) {
        return 0;
    }

    let streak = 1;
    let currentCheck = latestCompletion;

    for (let i = 1; i < dateObjs.length; i++) {
        const prevDay = new Date(currentCheck);
        prevDay.setDate(prevDay.getDate() - 1);

        if (dateObjs[i].getTime() === prevDay.getTime()) {
            streak++;
            currentCheck = dateObjs[i];
        } else {
            break;
        }
    }

    return streak;
}

// Render table headers dynamically based on current subject
function renderTableHeaders() {
    const row = document.getElementById('table-head-row');
    if (!row) return;

    if (currentSubject === 'daily') {
        row.innerHTML = `
            <th style="width: 100px;">Date & Day</th>
            <th style="width: 135px;">Time Slot</th>
            <th style="width: 125px;">Subject</th>
            <th>Planned Activity / Task</th>
            <th style="width: 160px;">Phase</th>
            <th style="width: 80px;">Done</th>
            <th style="width: 80px;">Priority</th>
            <th style="width: 100px;">Notes</th>
        `;
    } else {
        row.innerHTML = `
            <th style="width: 80px;">Class</th>
            <th>Lecture Details</th>
            <th style="width: 180px;">Topic</th>
            <th style="width: 80px;">Complete</th>
            <th style="width: 100px;">Notes Made</th>
            <th style="width: 100px;">Revisions</th>
            <th style="width: 130px;">Qns Solved</th>
            <th style="width: 70px;">Weak</th>
            <th style="width: 140px;">Completion & Notes</th>
        `;
    }
}

// Render filtered lectures table
function renderLectures() {
    renderTableHeaders();

    if (currentSubject === 'daily') {
        renderDailyScheduleTable();
        return;
    }

    const tbody = document.getElementById('lectures-list');
    if (!tbody) return;

    tbody.innerHTML = '';

    // Apply filters
    const filtered = lectures.filter(l => {
        // Search Filter
        const query = searchQuery.toLowerCase().trim();
        const matchesSearch = query === "" ||
            l.lecture.toLowerCase().includes(query) ||
            l.topic.toLowerCase().includes(query);

        // Phase Filter
        const matchesPhase = currentFilterPhase === "All" || l.phase === currentFilterPhase;

        // Topic Filter
        const matchesTopic = currentFilterTopic === "All" || l.topic === currentFilterTopic;

        // Status Filter
        let matchesStatus = true;
        if (currentFilterStatus === "Completed") {
            matchesStatus = l.completed;
        } else if (currentFilterStatus === "Pending") {
            matchesStatus = !l.completed;
        } else if (currentFilterStatus === "NotesPending") {
            matchesStatus = l.completed && !l.notesMaking;
        } else if (currentFilterStatus === "Rev1") {
            matchesStatus = l.completed && !l.revision1;
        } else if (currentFilterStatus === "Rev2") {
            matchesStatus = l.completed && l.revision1 && !l.revision2;
        } else if (currentFilterStatus === "Weak") {
            matchesStatus = l.weakTopic;
        }

        return matchesSearch && matchesPhase && matchesTopic && matchesStatus;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9">
                    <div class="empty-state">
                        No items match the active filters or search criteria.
                    </div>
                </td>
            </tr>
        `;
        document.getElementById('showing-count').textContent = `Showing 0 items`;
        return;
    }

    const itemLabel = currentSubject === "maths" ? "lectures" : "topics";
    document.getElementById('showing-count').textContent = `Showing ${filtered.length} of ${lectures.length} ${itemLabel}`;

    // Render Rows (dynamically generated for optimal speed)
    const fragment = document.createDocumentFragment();

    filtered.forEach(l => {
        const tr = document.createElement('tr');
        tr.id = `row-${l.id}`;
        if (l.completed) tr.classList.add('completed-row');

        // Class No & Phase Badge
        const classNoCell = document.createElement('td');
        const countIndexPrefix = currentSubject === "maths" ? "Class" : "Item";
        classNoCell.innerHTML = `
            <div style="font-weight: 700;">#${l.classNo}</div>
            <span class="phase-badge ${l.phase.toLowerCase().replace(/[^a-z]/g, '')}" style="font-size: 0.65rem; padding: 2px 5px;">${l.phase}</span>
        `;
        tr.appendChild(classNoCell);

        // Title
        const titleCell = document.createElement('td');
        titleCell.style.fontWeight = '500';
        titleCell.textContent = l.lecture;
        tr.appendChild(titleCell);

        // Topic Pill
        const topicCell = document.createElement('td');
        topicCell.innerHTML = `<span class="topic-pill">${l.topic}</span>`;
        tr.appendChild(topicCell);

        // Completed toggle
        const statusCell = document.createElement('td');
        statusCell.innerHTML = `
            <label class="toggle-switch">
                <input type="checkbox" ${l.completed ? 'checked' : ''} onchange="toggleComplete(${l.id}, this.checked)">
                <span class="toggle-slider"></span>
            </label>
        `;
        tr.appendChild(statusCell);

        // Notes making toggle
        const notesMakingCell = document.createElement('td');
        const notesMakingDisabled = !l.completed ? 'disabled style="opacity: 0.4; pointer-events: none;"' : '';
        notesMakingCell.innerHTML = `
            <button class="notes-making-btn ${l.notesMaking ? 'active' : ''}" ${notesMakingDisabled} onclick="toggleNotesMaking(${l.id}, !${l.notesMaking})" title="Notes Made">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path>
                    <polyline points="14 2 14 8 20 8"></polyline>
                    <line x1="16" y1="13" x2="8" y2="13"></line>
                    <line x1="16" y1="17" x2="8" y2="17"></line>
                    <polyline points="10 9 9 9 8 9"></polyline>
                </svg>
            </button>
        `;
        tr.appendChild(notesMakingCell);

        // Revisions Checkboxes
        const revCell = document.createElement('td');
        const disabledAttr = !l.completed ? 'style="opacity: 0.4; pointer-events: none;"' : '';
        revCell.innerHTML = `
            <div class="revision-checkboxes" ${disabledAttr}>
                <div class="rev-checkbox ${l.revision1 ? 'active' : ''}" onclick="toggleRevision(${l.id}, 1)" title="Revision 1">R1</div>
                <div class="rev-checkbox ${l.revision2 ? 'active rev2' : ''}" onclick="toggleRevision(${l.id}, 2)" title="Revision 2">R2</div>
            </div>
        `;
        tr.appendChild(revCell);

        // Questions Count input
        const qCell = document.createElement('td');
        qCell.innerHTML = `
            <div class="question-counter">
                <button type="button" onclick="adjustQuestions(${l.id}, -5)">-</button>
                <input type="number" id="questions-${l.id}" value="${l.questionsSolved || 0}" min="0" onchange="setQuestions(${l.id}, this.value)">
                <button type="button" onclick="adjustQuestions(${l.id}, 5)">+</button>
            </div>
        `;
        tr.appendChild(qCell);

        // Weak Topic star
        const weakCell = document.createElement('td');
        weakCell.innerHTML = `
            <button class="weak-toggle ${l.weakTopic ? 'active' : ''}" onclick="toggleWeak(${l.id})" title="Toggle Weak Topic">
                ${l.weakTopic ? '★' : '☆'}
            </button>
        `;
        tr.appendChild(weakCell);

        // Date & Notes drawer button
        const actionCell = document.createElement('td');
        const notesClass = l.notes ? 'has-notes' : '';
        const notesTitle = l.notes ? 'Edit Notes (Has content)' : 'Add Notes';

        actionCell.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <span class="date-badge">${l.dateCompleted ? formatDate(l.dateCompleted) : '--'}</span>
                <button class="notes-btn ${notesClass}" onclick="openNotesDrawer(${l.id})" title="${notesTitle}">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M12 20h9"></path>
                        <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                    </svg>
                </button>
            </div>
        `;
        tr.appendChild(actionCell);

        fragment.appendChild(tr);
    });

    tbody.appendChild(fragment);
}

// Helpers
function formatDate(dateStr) {
    if (!dateStr) return '';
    const [year, month, day] = dateStr.split('-');
    return `${day}/${month}`;
}

// Toggle Complete Checkbox
function toggleComplete(id, completed) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;

    lecture.completed = completed;
    if (completed) {
        if (!lecture.dateCompleted) {
            const today = new Date();
            const year = today.getFullYear();
            const month = String(today.getMonth() + 1).padStart(2, '0');
            const day = String(today.getDate()).padStart(2, '0');
            lecture.dateCompleted = `${year}-${month}-${day}`;
        }
    } else {
        lecture.notesMaking = false;
        lecture.revision1 = false;
        lecture.revision2 = false;
        lecture.dateCompleted = "";
    }

    saveState();
    updateDashboard();

    const tr = document.getElementById(`row-${id}`);
    if (tr) {
        if (completed) {
            tr.classList.add('completed-row');
        } else {
            tr.classList.remove('completed-row');
        }
        renderLectures();
    }
}

// Toggle Notes Making Checkbox
function toggleNotesMaking(id, notesMaking) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture || !lecture.completed) return;

    lecture.notesMaking = notesMaking;
    saveState();
    updateDashboard();
    renderLectures();
}

// Toggle Revision R1 or R2
function toggleRevision(id, revNumber) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture || !lecture.completed) return;

    if (revNumber === 1) {
        lecture.revision1 = !lecture.revision1;
        if (!lecture.revision1) lecture.revision2 = false;
    } else if (revNumber === 2) {
        if (!lecture.revision1) {
            showToast("Complete Revision 1 first!", "warning");
            return;
        }
        lecture.revision2 = !lecture.revision2;
    }

    saveState();
    updateDashboard();
    renderLectures();
}

// Adjust Questions Solved Count
function adjustQuestions(id, delta) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;

    let val = (lecture.questionsSolved || 0) + delta;
    if (val < 0) val = 0;

    lecture.questionsSolved = val;

    const input = document.getElementById(`questions-${id}`);
    if (input) input.value = val;

    saveState();
    updateDashboard();
}

// Directly Set Questions Solved
function setQuestions(id, value) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;

    let val = parseInt(value);
    if (isNaN(val) || val < 0) val = 0;

    lecture.questionsSolved = val;

    saveState();
    updateDashboard();
}

// Toggle Weak Topic Star
function toggleWeak(id) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;

    lecture.weakTopic = !lecture.weakTopic;

    saveState();
    updateDashboard();
    renderLectures();
}

// Open Notes Side Drawer
window.openNotesDrawer = function (id) {
    const lecture = lectures.find(l => l.id === id);
    if (!lecture) return;

    currentEditingIndex = id;

    if (currentSubject === 'daily') {
        document.getElementById('drawer-lecture-title').textContent = `${lecture.time} • ${lecture.subject}`;
        document.getElementById('drawer-phase-topic').textContent = `${lecture.task} (Day ${lecture.day} • ${lecture.phase})`;
        document.getElementById('drawer-date').value = lecture.date || '';
        document.getElementById('drawer-notes').value = lecture.notes || '';
    } else {
        document.getElementById('drawer-lecture-title').textContent = lecture.lecture;
        document.getElementById('drawer-phase-topic').textContent = `${lecture.phase} • ${lecture.topic}`;
        document.getElementById('drawer-date').value = lecture.dateCompleted || '';
        document.getElementById('drawer-notes').value = lecture.notes || '';
    }

    document.getElementById('drawer-backdrop').classList.add('active');
    document.getElementById('drawer').classList.add('active');
};

// Close Notes Side Drawer
function closeNotesDrawer() {
    document.getElementById('drawer-backdrop').classList.remove('active');
    document.getElementById('drawer').classList.remove('active');
    currentEditingIndex = null;
}

// Save Notes Drawer changes
function saveNotes() {
    if (currentEditingIndex === null) return;

    const lecture = lectures.find(l => l.id === currentEditingIndex);
    if (!lecture) return;

    const dateVal = document.getElementById('drawer-date').value;
    const notesVal = document.getElementById('drawer-notes').value;

    if (currentSubject === 'daily') {
        if (dateVal) lecture.date = dateVal;
        lecture.notes = notesVal;
    } else {
        lecture.dateCompleted = dateVal;
        lecture.notes = notesVal;
        if (dateVal && !lecture.completed) {
            lecture.completed = true;
        }
    }

    saveState();
    updateDashboard();
    renderLectures();
    closeNotesDrawer();
    showToast("Notes saved successfully!");
}

// Show toast notifications
function showToast(message, type = "success") {
    const toast = document.getElementById('toast');
    if (!toast) return;

    toast.textContent = message;

    if (type === "success") {
        toast.style.background = "var(--success-gradient)";
        toast.style.boxShadow = "0 10px 25px rgba(16, 185, 129, 0.3)";
    } else if (type === "warning") {
        toast.style.background = "var(--warning-gradient)";
        toast.style.boxShadow = "0 10px 25px rgba(245, 158, 11, 0.3)";
    }

    toast.classList.add('active');

    setTimeout(() => {
        toast.classList.remove('active');
    }, 3000);
}

// Update icon on Theme Toggle
function updateThemeIcon(theme) {
    const icon = document.getElementById('theme-icon');
    if (theme === 'dark') {
        icon.innerHTML = `
            <path d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364-6.364l-.707.707M6.343 17.657l-.707.707m0-12.728l.707.707m11.314 11.314l.707.707M12 7a5 5 0 1 0 0 10 5 5 0 0 0 0-10z"></path>
        `;
    } else {
        icon.innerHTML = `
            <path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path>
        `;
    }
}

// Bind all events

// Helper to get Subject Tag HTML
function getSubjectTag(subj) {
    if (subj === 'Maths') return '<span class="subj-tag subj-tag-maths">📐 Maths</span>';
    if (subj === 'English') return '<span class="subj-tag subj-tag-english">🔤 English</span>';
    if (subj === 'Reasoning') return '<span class="subj-tag subj-tag-reasoning">🧠 Reasoning</span>';
    if (subj === 'GK/GS') return '<span class="subj-tag subj-tag-gk">🌎 GK/GS</span>';
    if (subj === 'PYQ') return '<span class="subj-tag subj-tag-pyq">🎯 PYQ Practice</span>';
    if (subj === 'Revision') return '<span class="subj-tag subj-tag-revision">🔄 Revision</span>';
    if (subj === 'Break') return '<span class="subj-tag subj-tag-break">☕ Break</span>';
    return `<span class="subj-tag">${subj}</span>`;
}

// Helper to get Phase Class
function getPhaseBadgeClass(phase) {
    if (phase.includes('Foundation')) return 'foundation';
    if (phase.includes('Syllabus')) return 'arithmetic';
    if (phase.includes('PYQ')) return 'advanced';
    return 'foundation';
}

// Render Daily Schedule Table
function renderDailyScheduleTable() {
    const tbody = document.getElementById('lectures-list');
    if (!tbody) return;
    tbody.innerHTML = '';

    const query = searchQuery.toLowerCase().trim();

    const filtered = lectures.filter(l => {
        // Day view vs All view
        if (currentDailyViewMode === 'day' && l.day !== currentDailyDay) {
            return false;
        }

        // Search query
        if (query !== "") {
            const matches = (l.task && l.task.toLowerCase().includes(query)) ||
                (l.subject && l.subject.toLowerCase().includes(query)) ||
                (l.time && l.time.toLowerCase().includes(query)) ||
                (l.phase && l.phase.toLowerCase().includes(query)) ||
                (l.notes && l.notes.toLowerCase().includes(query));
            if (!matches) return false;
        }

        // Phase Filter
        if (currentFilterPhase !== "All" && l.phase !== currentFilterPhase) {
            return false;
        }

        // Subject / Topic Filter
        if (currentFilterTopic !== "All" && l.subject !== currentFilterTopic) {
            return false;
        }

        // Status Filter
        if (currentFilterStatus === "Completed" && !l.completed) return false;
        if (currentFilterStatus === "Pending" && l.completed) return false;
        if (currentFilterStatus === "NotesPending" && l.subject === "Break") return false; // Study only
        if (currentFilterStatus === "Rev1" && l.subject !== "Break") return false; // Breaks only
        if (currentFilterStatus === "Weak" && !l.weakTopic) return false;

        return true;
    });

    if (filtered.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="8">
                    <div class="empty-state">
                        No routine slots match the active filters or search criteria.
                    </div>
                </td>
            </tr>
        `;
        document.getElementById('showing-count').textContent = 'Showing 0 slots';
        return;
    }

    if (currentDailyViewMode === 'day') {
        document.getElementById('showing-count').textContent = `Showing ${filtered.length} slots for Day ${currentDailyDay} (${currentDailyDate})`;
    } else {
        document.getElementById('showing-count').textContent = `Showing ${filtered.length} of ${lectures.length} total schedule slots`;
    }

    const fragment = document.createDocumentFragment();

    filtered.forEach(l => {
        const tr = document.createElement('tr');
        tr.id = `row-${l.id}`;
        if (l.completed) tr.classList.add('completed-row');
        if (l.subject === 'Break') tr.classList.add('daily-break-row');

        // 1. Day & Date
        const dayCell = document.createElement('td');
        dayCell.innerHTML = `
            <div style="font-weight: 700; color: var(--text-primary);">Day ${l.day}</div>
            <span class="date-badge">${formatDate(l.date)}</span>
        `;
        tr.appendChild(dayCell);

        // 2. Time Slot
        const timeCell = document.createElement('td');
        timeCell.innerHTML = `<span class="time-chip">⏱️ ${l.time}</span>`;
        tr.appendChild(timeCell);

        // 3. Subject Tag
        const subjCell = document.createElement('td');
        subjCell.innerHTML = getSubjectTag(l.subject);
        tr.appendChild(subjCell);

        // 4. Planned Task
        const taskCell = document.createElement('td');
        taskCell.innerHTML = `
            <div class="daily-task-cell">
                <span class="daily-task-title">${l.task}</span>
            </div>
        `;
        tr.appendChild(taskCell);

        // 5. Phase
        const phaseCell = document.createElement('td');
        phaseCell.innerHTML = `<span class="phase-badge ${getPhaseBadgeClass(l.phase)}" style="font-size: 0.68rem; padding: 2px 7px;">${l.phase}</span>`;
        tr.appendChild(phaseCell);

        // 6. Complete Checkbox
        const doneCell = document.createElement('td');
        doneCell.innerHTML = `
            <label class="toggle-switch">
                <input type="checkbox" ${l.completed ? 'checked' : ''} onchange="toggleDailyComplete(${l.id}, this.checked)">
                <span class="toggle-slider"></span>
            </label>
        `;
        tr.appendChild(doneCell);

        // 7. Weak / Priority Star
        const weakCell = document.createElement('td');
        weakCell.innerHTML = `
            <button class="weak-toggle ${l.weakTopic ? 'active' : ''}" onclick="toggleDailyWeak(${l.id})" title="Toggle Priority / Tough Slot">
                ${l.weakTopic ? '★' : '☆'}
            </button>
        `;
        tr.appendChild(weakCell);

        // 8. Notes
        const notesCell = document.createElement('td');
        const notesClass = l.notes ? 'has-notes' : '';
        const notesTitle = l.notes ? 'Edit Slot Notes (Has content)' : 'Add Slot Notes';
        notesCell.innerHTML = `
            <button class="notes-btn ${notesClass}" onclick="openNotesDrawer(${l.id})" title="${notesTitle}">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M12 20h9"></path>
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"></path>
                </svg>
            </button>
        `;
        tr.appendChild(notesCell);

        fragment.appendChild(tr);
    });

    tbody.appendChild(fragment);
}

// Toggle Complete for Daily Routine
function toggleDailyComplete(id, completed) {
    const item = lectures.find(l => l.id === id);
    if (!item) return;
    item.completed = completed;
    saveState();
    updateDashboard();
    renderLectures();
}

// Toggle Weak / Priority for Daily Routine
function toggleDailyWeak(id) {
    const item = lectures.find(l => l.id === id);
    if (!item) return;
    item.weakTopic = !item.weakTopic;
    saveState();
    updateDashboard();
    renderLectures();
}

// Initialize Daily Controls (Dropdown & Date picker)
function initDailyControls() {
    const select = document.getElementById('daily-day-select');
    const dateInput = document.getElementById('daily-date-picker');
    const dayBadge = document.getElementById('daily-day-badge');
    const phaseBadge = document.getElementById('daily-phase-badge');

    // Auto-detect matching today's date if within 2026-09-01 to 2026-12-29
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    const todayStr = `${y}-${m}-${d}`;

    const matchToday = lectures.find(l => l.date === todayStr);
    if (matchToday) {
        currentDailyDay = matchToday.day;
        currentDailyDate = matchToday.date;
    }

    if (select) {
        select.innerHTML = '';
        // 120 unique days
        for (let dayNum = 1; dayNum <= 120; dayNum++) {
            const firstSlot = lectures.find(l => l.day === dayNum);
            if (firstSlot) {
                const opt = document.createElement('option');
                opt.value = dayNum;
                opt.textContent = `Day ${dayNum} • ${formatDate(firstSlot.date)} (${firstSlot.phase})`;
                if (dayNum === currentDailyDay) opt.selected = true;
                select.appendChild(opt);
            }
        }
    }

    updateDailyNavDisplay();

    if (!dailyEventsBound) {
        setupDailyEventListeners();
        dailyEventsBound = true;
    }
}

// Update Daily Nav Display
function updateDailyNavDisplay() {
    const dayBadge = document.getElementById('daily-day-badge');
    const dateInput = document.getElementById('daily-date-picker');
    const phaseBadge = document.getElementById('daily-phase-badge');
    const select = document.getElementById('daily-day-select');

    const firstSlot = lectures.find(l => l.day === currentDailyDay);
    if (firstSlot) {
        currentDailyDate = firstSlot.date;
        if (dayBadge) dayBadge.textContent = `Day ${currentDailyDay}`;
        if (dateInput) dateInput.value = currentDailyDate;
        if (phaseBadge) {
            phaseBadge.textContent = firstSlot.phase;
            phaseBadge.className = `phase-badge ${getPhaseBadgeClass(firstSlot.phase)}`;
        }
        if (select) select.value = currentDailyDay;
    }
}

// Set Active Day in Daily Routine
function setDailyDay(dayNum) {
    if (dayNum < 1) dayNum = 1;
    if (dayNum > 120) dayNum = 120;
    currentDailyDay = dayNum;

    updateDailyNavDisplay();
    updateDashboard();
    renderLectures();
}

// Setup Daily Navigator Event Listeners
function setupDailyEventListeners() {
    const prevBtn = document.getElementById('btn-prev-day');
    if (prevBtn) {
        prevBtn.addEventListener('click', () => setDailyDay(currentDailyDay - 1));
    }

    const nextBtn = document.getElementById('btn-next-day');
    if (nextBtn) {
        nextBtn.addEventListener('click', () => setDailyDay(currentDailyDay + 1));
    }

    const todayBtn = document.getElementById('btn-today');
    if (todayBtn) {
        todayBtn.addEventListener('click', () => {
            const now = new Date();
            const y = now.getFullYear();
            const m = String(now.getMonth() + 1).padStart(2, '0');
            const d = String(now.getDate()).padStart(2, '0');
            const todayStr = `${y}-${m}-${d}`;

            const match = lectures.find(l => l.date === todayStr);
            if (match) {
                setDailyDay(match.day);
                showToast(`Jumped to Today (Day ${match.day})!`);
            } else {
                setDailyDay(2); // Default to Day 2
                showToast("Jumped to Day 2 (02 Sep 2026)");
            }
        });
    }

    const select = document.getElementById('daily-day-select');
    if (select) {
        select.addEventListener('change', (e) => {
            setDailyDay(parseInt(e.target.value) || 1);
        });
    }

    const datePicker = document.getElementById('daily-date-picker');
    if (datePicker) {
        datePicker.addEventListener('change', (e) => {
            const val = e.target.value;
            const match = lectures.find(l => l.date === val);
            if (match) {
                setDailyDay(match.day);
            }
        });
    }

    const viewDayBtn = document.getElementById('btn-view-day');
    const viewAllBtn = document.getElementById('btn-view-all');
    if (viewDayBtn && viewAllBtn) {
        viewDayBtn.addEventListener('click', () => {
            currentDailyViewMode = 'day';
            viewDayBtn.classList.add('active');
            viewAllBtn.classList.remove('active');
            updateDashboard();
            renderLectures();
        });

        viewAllBtn.addEventListener('click', () => {
            currentDailyViewMode = 'all';
            viewAllBtn.classList.add('active');
            viewDayBtn.classList.remove('active');
            updateDashboard();
            renderLectures();
        });
    }

    const markDayDoneBtn = document.getElementById('btn-mark-day-done');
    if (markDayDoneBtn) {
        markDayDoneBtn.addEventListener('click', () => {
            const daySlots = lectures.filter(l => l.day === currentDailyDay);
            const allDone = daySlots.every(l => l.completed);
            const newStatus = !allDone;
            daySlots.forEach(l => l.completed = newStatus);
            saveState();
            updateDashboard();
            renderLectures();
            showToast(newStatus ? `Day ${currentDailyDay} marked fully complete! 🎉` : `Day ${currentDailyDay} slots reset to pending.`);
        });
    }
}

function setupEventListeners() {
    // Subject Tabs Navigation
    document.querySelectorAll('.subj-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.subj-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            const subject = e.currentTarget.getAttribute('data-subject');
            switchSubject(subject);
        });
    });

    // Theme Toggle
    document.getElementById('theme-toggle').addEventListener('click', () => {
        const currentTheme = document.documentElement.getAttribute('data-theme');
        const nextTheme = currentTheme === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', nextTheme);
        localStorage.setItem('ssc_maths_theme', nextTheme);
        updateThemeIcon(nextTheme);
    });

    // Search
    document.getElementById('search-input').addEventListener('input', (e) => {
        searchQuery = e.target.value;
        renderLectures();
    });

    // Status filter pills (Completed, Pending, R1 Pending, R2 Pending, Weak)
    document.querySelectorAll('.pill-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            document.querySelectorAll('.pill-btn').forEach(b => b.classList.remove('active'));
            e.currentTarget.classList.add('active');
            currentFilterStatus = e.currentTarget.getAttribute('data-status');
            renderLectures();
        });
    });

    // Topic Selector
    document.getElementById('topic-filter').addEventListener('change', (e) => {
        currentFilterTopic = e.target.value;
        renderLectures();
    });

    // Drawer handlers
    document.getElementById('drawer-backdrop').addEventListener('click', closeNotesDrawer);
    document.getElementById('drawer-close').addEventListener('click', closeNotesDrawer);
    document.getElementById('drawer-cancel').addEventListener('click', closeNotesDrawer);
    document.getElementById('drawer-save').addEventListener('click', saveNotes);

    // Export CSV (Subject-specific download naming)
    document.getElementById('btn-export').addEventListener('click', () => {
        try {
            const csvContent = stateToCSV(lectures);
            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const link = document.createElement("a");
            link.setAttribute("href", url);
            link.setAttribute("download", `SSC_${currentSubject.toUpperCase()}_Notion_Import.csv`);
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            showToast(`${currentSubject.toUpperCase()} CSV Exported!`);
        } catch (e) {
            console.error(e);
            showToast("Export failed!", "warning");
        }
    });

    // Import CSV File Selector (Imports into active subject)
    document.getElementById('csv-file-picker').addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const reader = new FileReader();
        reader.onload = function (evt) {
            try {
                const text = evt.target.result;
                const parsed = parseCSV(text);

                if (parsed.length <= 1) {
                    showToast("Uploaded CSV is empty!", "warning");
                    return;
                }

                const headers = parsed[0].map(h => h.trim().toLowerCase());

                if (currentSubject === 'daily') {
                    if (!headers.includes("date") || !headers.includes("task") || !headers.includes("time")) {
                        showToast("Invalid Daily CSV structure! Required columns: Date, Time, Subject, Task...", "warning");
                        return;
                    }

                    const dateIdx = headers.indexOf("date");
                    const monthIdx = headers.indexOf("month");
                    const dayIdx = headers.indexOf("day");
                    const phaseIdx = headers.indexOf("phase");
                    const timeIdx = headers.indexOf("time");
                    const subjectIdx = headers.indexOf("subject");
                    const taskIdx = headers.indexOf("task");
                    const completedIdx = headers.indexOf("completed");
                    const notesIdx = headers.indexOf("notes");
                    const weakIdx = headers.indexOf("weak topic");

                    lectures = parsed.slice(1)
                        .filter(row => row.length >= 7 && row[dateIdx] && row[dateIdx].trim() !== "")
                        .map((row, idx) => ({
                            id: idx,
                            date: row[dateIdx].trim(),
                            month: monthIdx !== -1 ? row[monthIdx].trim() : "Month 1",
                            day: dayIdx !== -1 ? parseInt(row[dayIdx]) || 1 : 1,
                            phase: phaseIdx !== -1 ? row[phaseIdx].trim() : "Foundation",
                            time: timeIdx !== -1 ? row[timeIdx].trim() : "",
                            subject: subjectIdx !== -1 ? row[subjectIdx].trim() : "General",
                            task: taskIdx !== -1 ? row[taskIdx].trim() : "",
                            completed: completedIdx !== -1 ? (row[completedIdx] === 'True' || row[completedIdx] === 'true' || row[completedIdx] === '1') : false,
                            notes: notesIdx !== -1 ? row[notesIdx] : "",
                            weakTopic: weakIdx !== -1 ? (row[weakIdx] === 'True' || row[weakIdx] === 'true' || row[weakIdx] === '1') : false
                        }));

                    saveState();
                    populatePhaseTabs();
                    populateTopicFilter();
                    updateDashboard();
                    renderLectures();
                    showToast("Daily Routine CSV imported successfully!");
                    return;
                }

                if (!headers.includes("lecture") || !headers.includes("phase") || !headers.includes("topic")) {
                    showToast("Invalid CSV structure. Missing columns!", "warning");
                    return;
                }

                const lectureIdx = headers.indexOf("lecture");
                const phaseIdx = headers.indexOf("phase");
                const topicIdx = headers.indexOf("topic");
                const classNoIdx = headers.indexOf("class no");
                const completedIdx = headers.indexOf("completed");
                const notesMakingIdx = headers.indexOf("notes making");
                const rev1Idx = headers.indexOf("revision 1");
                const rev2Idx = headers.indexOf("revision 2");
                const questionsIdx = headers.indexOf("questions solved");
                const weakIdx = headers.indexOf("weak topic");
                const dateIdx = headers.indexOf("date completed");
                const notesIdx = headers.indexOf("notes");

                lectures = parsed.slice(1)
                    .filter(row => row.length >= 4 && row[lectureIdx].trim() !== "")
                    .map((row, idx) => {
                        return {
                            id: idx,
                            lecture: row[lectureIdx],
                            phase: row[phaseIdx],
                            topic: row[topicIdx],
                            classNo: classNoIdx !== -1 ? parseInt(row[classNoIdx]) || 0 : 0,
                            completed: completedIdx !== -1 ? (row[completedIdx] === 'True' || row[completedIdx] === 'true' || row[completedIdx] === '1') : false,
                            notesMaking: notesMakingIdx !== -1 ? (row[notesMakingIdx] === 'True' || row[notesMakingIdx] === 'true' || row[notesMakingIdx] === '1') : false,
                            revision1: rev1Idx !== -1 ? (row[rev1Idx] === 'True' || row[rev1Idx] === 'true' || row[rev1Idx] === '1') : false,
                            revision2: rev2Idx !== -1 ? (row[rev2Idx] === 'True' || row[rev2Idx] === 'true' || row[rev2Idx] === '1') : false,
                            questionsSolved: (questionsIdx !== -1 && row[questionsIdx]) ? parseInt(row[questionsIdx]) || 0 : 0,
                            weakTopic: weakIdx !== -1 ? (row[weakIdx] === 'True' || row[weakIdx] === 'true' || row[weakIdx] === '1') : false,
                            dateCompleted: dateIdx !== -1 ? row[dateIdx] : "",
                            notes: notesIdx !== -1 ? row[notesIdx] : ""
                        };
                    });

                saveState();
                populatePhaseTabs();
                populateTopicFilter();
                updateDashboard();
                renderLectures();
                showToast(`CSV imported into ${currentSubject.toUpperCase()} successfully!`);
            } catch (err) {
                console.error(err);
                showToast("Failed to parse CSV!", "warning");
            }
        };
        reader.readAsText(file);
    });

    // Reset defaults button (Resets active subject)
    document.getElementById('btn-reset').addEventListener('click', () => {
        const confirmStr = prompt(`WARNING: This will reset all progress for ${currentSubject.toUpperCase()} to default!\nTo confirm, please type "yesiwanttoresetthis":`);
        if (confirmStr === "yesiwanttoresetthis") {
            const key = `ssc_${currentSubject}_progress`;
            localStorage.removeItem(key);
            loadState();
            populatePhaseTabs();
            populateTopicFilter();
            updateDashboard();
            renderLectures();
            showToast(`${currentSubject.toUpperCase()} reset successfully!`);
        } else if (confirmStr !== null) {
            showToast("Reset cancelled: confirmation did not match.", "warning");
        }
    });

    // Cloud Sync event listeners
    document.getElementById('btn-cloud-settings').addEventListener('click', openCloudDrawer);
    document.getElementById('cloud-drawer-close').addEventListener('click', closeCloudDrawer);
    document.getElementById('cloud-drawer-cancel').addEventListener('click', closeCloudDrawer);
    document.getElementById('cloud-backdrop').addEventListener('click', closeCloudDrawer);
    document.getElementById('btn-create-gist').addEventListener('click', createCloudGist);
    document.getElementById('btn-link-gist').addEventListener('click', linkCloudGist);
    document.getElementById('btn-cloud-pull').addEventListener('click', pullFromCloud);
    document.getElementById('btn-cloud-push').addEventListener('click', () => pushToCloud(false));
    document.getElementById('cloud-drawer-disconnect').addEventListener('click', disconnectCloud);
    document.getElementById('cloud-drawer-save').addEventListener('click', saveCloudSettings);
}

// Load cloud settings from LocalStorage and update UI status
function loadCloudSettingsState() {
    githubToken = localStorage.getItem('ssc_maths_github_token') || '';
    gistId = localStorage.getItem('ssc_maths_gist_id') || '';

    document.getElementById('cloud-token').value = githubToken;
    document.getElementById('cloud-gist-id').value = gistId;

    if (githubToken && gistId) {
        updateSyncStatus('synced');
    } else {
        updateSyncStatus('local');
    }
}

// Open settings drawer
function openCloudDrawer() {
    document.getElementById('cloud-token').value = githubToken;
    document.getElementById('cloud-gist-id').value = gistId;
    updateSyncControls();

    document.getElementById('cloud-backdrop').classList.add('active');
    document.getElementById('cloud-drawer').classList.add('active');
}

// Close settings drawer
function closeCloudDrawer() {
    document.getElementById('cloud-backdrop').classList.remove('active');
    document.getElementById('cloud-drawer').classList.remove('active');
}

// GitHub API Fetch wrapper
async function githubRequest(method, path, body = null) {
    if (!githubToken) throw new Error("No token provided");
    const headers = {
        "Accept": "application/vnd.github+json",
        "Authorization": `Bearer ${githubToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "Content-Type": "application/json"
    };
    const config = { method, headers };
    if (body) {
        config.body = JSON.stringify(body);
    }
    const response = await fetch(`https://api.github.com${path}`, config);
    if (!response.ok) {
        const errData = await response.json().catch(() => ({}));
        throw new Error(errData.message || `GitHub request failed with code ${response.status}`);
    }
    return response.json();
}

// Update UI depending on Sync Status
function updateSyncStatus(status) {
    syncStatus = status;
    const btn = document.getElementById('btn-cloud-settings');
    const icon = document.getElementById('cloud-status-icon');
    const text = document.getElementById('cloud-status-text');

    if (!btn || !icon || !text) return;

    btn.classList.remove('btn-cloud-synced', 'btn-cloud-syncing', 'btn-cloud-error');
    icon.classList.remove('syncing-spin');

    if (status === 'synced') {
        btn.classList.add('btn-cloud-synced');
        text.textContent = "Synced";
        icon.textContent = "☁️";
    } else if (status === 'syncing') {
        btn.classList.add('btn-cloud-syncing');
        text.textContent = "Syncing...";
        icon.textContent = "🔄";
        icon.classList.add('syncing-spin');
    } else if (status === 'error') {
        btn.classList.add('btn-cloud-error');
        text.textContent = "Sync Error";
        icon.textContent = "⚠️";
    } else {
        text.textContent = "Cloud Sync";
        icon.textContent = "☁️";
    }
}

// Enable/Disable drawer buttons based on auth status
function updateSyncControls() {
    const hasConfig = githubToken && gistId;
    document.getElementById('btn-cloud-pull').disabled = !hasConfig;
    document.getElementById('btn-cloud-push').disabled = !hasConfig;

    const disconnectBtn = document.getElementById('cloud-drawer-disconnect');
    if (disconnectBtn) {
        disconnectBtn.style.display = hasConfig ? 'inline-flex' : 'none';
    }
}

// Create new secret Gist containing files for all four subjects
async function createCloudGist() {
    const inputToken = document.getElementById('cloud-token').value.trim();
    if (!inputToken) {
        showToast("GitHub Personal Access Token is required to create a Gist!", "warning");
        return;
    }

    githubToken = inputToken;
    updateSyncStatus('syncing');

    try {
        const getSubjectCSV = (subject) => {
            if (subject === currentSubject) {
                return stateToCSV(lectures);
            }
            const saved = localStorage.getItem(`ssc_${subject}_progress`);
            if (saved) {
                try {
                    return stateToCSV(JSON.parse(saved));
                } catch (e) { }
            }

            let rawData = '';
            if (subject === 'maths') rawData = typeof defaultCsvData !== 'undefined' ? defaultCsvData : '';
            else if (subject === 'gk') rawData = typeof defaultGkCsv !== 'undefined' ? defaultGkCsv : '';
            else if (subject === 'reasoning') rawData = typeof defaultReasoningCsv !== 'undefined' ? defaultReasoningCsv : '';
            else if (subject === 'english') rawData = typeof defaultEnglishCsv !== 'undefined' ? defaultEnglishCsv : '';
            else if (subject === 'daily') rawData = typeof defaultDailyCsv !== 'undefined' ? defaultDailyCsv : '';

            const parsed = parseCSV(rawData);
            const dummy = parsed.slice(1).map((row, idx) => ({
                lecture: row[0], phase: row[1], topic: row[2], classNo: parseInt(row[3]) || 0,
                completed: false, notesMaking: false, revision1: false, revision2: false, questionsSolved: 0,
                weakTopic: false, dateCompleted: "", notes: ""
            }));
            return stateToCSV(dummy);
        };

        const body = {
            description: "Study Tracker Progress Multi-Subject Backup",
            public: false,
            files: {
                "SSC_Maths_Notion_Import.csv": { "content": getSubjectCSV('maths') },
                "SSC_GK_Notion_Import.csv": { "content": getSubjectCSV('gk') },
                "SSC_Reasoning_Notion_Import.csv": { "content": getSubjectCSV('reasoning') },
                "SSC_English_Notion_Import.csv": { "content": getSubjectCSV('english') },
                "SSC_Daily_Schedule_Notion_Import.csv": { "content": getSubjectCSV('daily') }
            }
        };

        const result = await githubRequest('POST', '/gists', body);
        gistId = result.id;

        localStorage.setItem('ssc_maths_github_token', githubToken);
        localStorage.setItem('ssc_maths_gist_id', gistId);
        document.getElementById('cloud-gist-id').value = gistId;

        updateSyncStatus('synced');
        updateSyncControls();
        showToast("Cloud Gist initialized with all subjects!");
    } catch (err) {
        console.error(err);
        githubToken = localStorage.getItem('ssc_maths_github_token') || '';
        updateSyncStatus('error');
        showToast("Gist creation failed: " + err.message, "warning");
    }
}

// Link an existing Gist ID
async function linkCloudGist() {
    const inputToken = document.getElementById('cloud-token').value.trim();
    const inputGistId = document.getElementById('cloud-gist-id').value.trim();

    if (!inputToken || !inputGistId) {
        showToast("Token and Gist ID are both required!", "warning");
        return;
    }

    githubToken = inputToken;
    gistId = inputGistId;
    updateSyncStatus('syncing');

    try {
        const result = await githubRequest('GET', `/gists/${gistId}`);
        const hasAnyFile = result.files["SSC_Maths_Notion_Import.csv"] ||
            result.files["SSC_GK_Notion_Import.csv"] ||
            result.files["SSC_Reasoning_Notion_Import.csv"] ||
            result.files["SSC_English_Notion_Import.csv"];

        if (!hasAnyFile) {
            if (confirm("Linked Gist found, but it doesn't contain tracker files. Initialize and upload current local progress?")) {
                localStorage.setItem('ssc_maths_github_token', githubToken);
                localStorage.setItem('ssc_maths_gist_id', gistId);
                updateSyncControls();
                await pushToCloud(false);
            } else {
                githubToken = localStorage.getItem('ssc_maths_github_token') || '';
                gistId = localStorage.getItem('ssc_maths_gist_id') || '';
                updateSyncStatus('local');
            }
            return;
        }

        localStorage.setItem('ssc_maths_github_token', githubToken);
        localStorage.setItem('ssc_maths_gist_id', gistId);
        updateSyncStatus('synced');
        updateSyncControls();
        showToast("Cloud Gist linked successfully!");
    } catch (err) {
        console.error(err);
        githubToken = localStorage.getItem('ssc_maths_github_token') || '';
        gistId = localStorage.getItem('ssc_maths_gist_id') || '';
        updateSyncStatus('error');
        showToast("Linking failed: " + err.message, "warning");
    }
}

// Pull latest data from Cloud (Gist -> local) for all subjects
async function pullFromCloud() {
    if (!gistId || !githubToken) return;
    updateSyncStatus('syncing');
    try {
        const result = await githubRequest('GET', `/gists/${gistId}`);

        const pullSubject = (subject, filename) => {
            const file = result.files[filename];
            if (!file) return;

            const csvContent = file.content;
            const parsed = parseCSV(csvContent);
            if (parsed.length <= 1) return;

            const headers = parsed[0].map(h => h.trim().toLowerCase());

            if (subject === 'daily') {
                const dateIdx = headers.indexOf("date");
                const monthIdx = headers.indexOf("month");
                const dayIdx = headers.indexOf("day");
                const phaseIdx = headers.indexOf("phase");
                const timeIdx = headers.indexOf("time");
                const subjectIdx = headers.indexOf("subject");
                const taskIdx = headers.indexOf("task");
                const completedIdx = headers.indexOf("completed");
                const notesIdx = headers.indexOf("notes");
                const weakIdx = headers.indexOf("weak topic");

                const parsedDaily = parsed.slice(1)
                    .filter(row => row.length >= 7 && row[dateIdx] && row[dateIdx].trim() !== "")
                    .map((row, idx) => ({
                        id: idx,
                        date: row[dateIdx].trim(),
                        month: monthIdx !== -1 ? row[monthIdx].trim() : "Month 1",
                        day: dayIdx !== -1 ? parseInt(row[dayIdx]) || 1 : 1,
                        phase: phaseIdx !== -1 ? row[phaseIdx].trim() : "Foundation",
                        time: timeIdx !== -1 ? row[timeIdx].trim() : "",
                        subject: subjectIdx !== -1 ? row[subjectIdx].trim() : "General",
                        task: taskIdx !== -1 ? row[taskIdx].trim() : "",
                        completed: completedIdx !== -1 ? (row[completedIdx] === 'True' || row[completedIdx] === 'true' || row[completedIdx] === '1') : false,
                        notes: notesIdx !== -1 ? row[notesIdx] : "",
                        weakTopic: weakIdx !== -1 ? (row[weakIdx] === 'True' || row[weakIdx] === 'true' || row[weakIdx] === '1') : false
                    }));

                localStorage.setItem(`ssc_daily_progress`, JSON.stringify(parsedDaily));
                if (currentSubject === 'daily') {
                    lectures = parsedDaily;
                }
                return;
            }

            const lectureIdx = headers.indexOf("lecture");
            const phaseIdx = headers.indexOf("phase");
            const topicIdx = headers.indexOf("topic");
            const classNoIdx = headers.indexOf("class no");
            const completedIdx = headers.indexOf("completed");
            const notesMakingIdx = headers.indexOf("notes making");
            const rev1Idx = headers.indexOf("revision 1");
            const rev2Idx = headers.indexOf("revision 2");
            const questionsIdx = headers.indexOf("questions solved");
            const weakIdx = headers.indexOf("weak topic");
            const dateIdx = headers.indexOf("date completed");
            const notesIdx = headers.indexOf("notes");

            const parsedLectures = parsed.slice(1)
                .filter(row => row.length >= 4 && row[lectureIdx].trim() !== "")
                .map((row, idx) => {
                    return {
                        id: idx,
                        lecture: row[lectureIdx],
                        phase: row[phaseIdx],
                        topic: row[topicIdx],
                        classNo: classNoIdx !== -1 ? parseInt(row[classNoIdx]) || 0 : 0,
                        completed: completedIdx !== -1 ? (row[completedIdx] === 'True' || row[completedIdx] === 'true' || row[completedIdx] === '1') : false,
                        notesMaking: notesMakingIdx !== -1 ? (row[notesMakingIdx] === 'True' || row[notesMakingIdx] === 'true' || row[notesMakingIdx] === '1') : false,
                        revision1: rev1Idx !== -1 ? (row[rev1Idx] === 'True' || row[rev1Idx] === 'true' || row[rev1Idx] === '1') : false,
                        revision2: rev2Idx !== -1 ? (row[rev2Idx] === 'True' || row[rev2Idx] === 'true' || row[rev2Idx] === '1') : false,
                        questionsSolved: (questionsIdx !== -1 && row[questionsIdx]) ? parseInt(row[questionsIdx]) || 0 : 0,
                        weakTopic: weakIdx !== -1 ? (row[weakIdx] === 'True' || row[weakIdx] === 'true' || row[weakIdx] === '1') : false,
                        dateCompleted: dateIdx !== -1 ? row[dateIdx] : "",
                        notes: notesIdx !== -1 ? row[notesIdx] : ""
                    };
                });

            localStorage.setItem(`ssc_${subject}_progress`, JSON.stringify(parsedLectures));
            if (subject === currentSubject) {
                lectures = parsedLectures;
            }
        };

        pullSubject('maths', 'SSC_Maths_Notion_Import.csv');
        pullSubject('gk', 'SSC_GK_Notion_Import.csv');
        pullSubject('reasoning', 'SSC_Reasoning_Notion_Import.csv');
        pullSubject('english', 'SSC_English_Notion_Import.csv');
        pullSubject('daily', 'SSC_Daily_Schedule_Notion_Import.csv');

        populatePhaseTabs();
        populateTopicFilter();
        updateDashboard();
        renderLectures();
        updateSyncStatus('synced');
        showToast("All subjects pulled from Cloud!");
    } catch (err) {
        console.error(err);
        updateSyncStatus('error');
        showToast("Pull failed: " + err.message, "warning");
    }
}

// Push local data to Cloud (local -> Gist) for all subjects
async function pushToCloud(isAuto = false) {
    if (!gistId || !githubToken) return;
    updateSyncStatus('syncing');
    try {
        const getSubjectCSV = (subject) => {
            if (subject === currentSubject) {
                return stateToCSV(lectures);
            }
            const saved = localStorage.getItem(`ssc_${subject}_progress`);
            if (saved) {
                try {
                    return stateToCSV(JSON.parse(saved));
                } catch (e) { }
            }

            let rawData = '';
            if (subject === 'maths') rawData = typeof defaultCsvData !== 'undefined' ? defaultCsvData : '';
            else if (subject === 'gk') rawData = typeof defaultGkCsv !== 'undefined' ? defaultGkCsv : '';
            else if (subject === 'reasoning') rawData = typeof defaultReasoningCsv !== 'undefined' ? defaultReasoningCsv : '';
            else if (subject === 'english') rawData = typeof defaultEnglishCsv !== 'undefined' ? defaultEnglishCsv : '';

            const parsed = parseCSV(rawData);
            const dummy = parsed.slice(1).map((row, idx) => ({
                lecture: row[0], phase: row[1], topic: row[2], classNo: parseInt(row[3]) || 0,
                completed: false, notesMaking: false, revision1: false, revision2: false, questionsSolved: 0,
                weakTopic: false, dateCompleted: "", notes: ""
            }));
            return stateToCSV(dummy);
        };

        const body = {
            files: {
                "SSC_Maths_Notion_Import.csv": { "content": getSubjectCSV('maths') },
                "SSC_GK_Notion_Import.csv": { "content": getSubjectCSV('gk') },
                "SSC_Reasoning_Notion_Import.csv": { "content": getSubjectCSV('reasoning') },
                "SSC_English_Notion_Import.csv": { "content": getSubjectCSV('english') },
                "SSC_Daily_Schedule_Notion_Import.csv": { "content": getSubjectCSV('daily') }
            }
        };

        await githubRequest('PATCH', `/gists/${gistId}`, body);
        updateSyncStatus('synced');
        if (!isAuto) showToast("All progress synced to Cloud Gist!");
    } catch (err) {
        console.error(err);
        updateSyncStatus('error');
        if (!isAuto) showToast("Auto-sync failed: " + err.message, "warning");
    }
}

// Debounced background upload trigger
function triggerAutoSync() {
    if (!gistId || !githubToken) return;
    updateSyncStatus('syncing');
    if (syncTimeout) clearTimeout(syncTimeout);
    syncTimeout = setTimeout(() => {
        pushToCloud(true);
    }, 2000);
}

// Save Settings form changes
function saveCloudSettings() {
    const inputToken = document.getElementById('cloud-token').value.trim();
    const inputGistId = document.getElementById('cloud-gist-id').value.trim();

    if (inputToken !== githubToken || inputGistId !== gistId) {
        githubToken = inputToken;
        gistId = inputGistId;

        if (githubToken) {
            localStorage.setItem('ssc_maths_github_token', githubToken);
        } else {
            localStorage.removeItem('ssc_maths_github_token');
        }

        if (gistId) {
            localStorage.setItem('ssc_maths_gist_id', gistId);
        } else {
            localStorage.removeItem('ssc_maths_gist_id');
        }

        loadCloudSettingsState();
        showToast("Cloud configuration saved!");
    }
    closeCloudDrawer();
}

// Disconnect Gist Cloud link entirely
function disconnectCloud() {
    if (confirm("Disconnect Cloud Sync? Your progress will remain saved locally on this browser but will not sync to GitHub.")) {
        localStorage.removeItem('ssc_maths_github_token');
        localStorage.removeItem('ssc_maths_gist_id');
        githubToken = '';
        gistId = '';

        document.getElementById('cloud-token').value = '';
        document.getElementById('cloud-gist-id').value = '';

        updateSyncStatus('local');
        updateSyncControls();
        closeCloudDrawer();
        showToast("Cloud sync disconnected.");
    }
}

'use strict';

/* =========================================================
   多分宝 · 学情分析面板
   前端只负责展示，所有上游请求由本地 server.js 代理。
   ========================================================= */

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

const state = {
    children: [],
    currentChild: null,
    exams: [],
    currentExamId: null,
    overview: null,
    model: null,
    comparison: null,
    comparisonLoading: false,
    comparisonError: null,
    tab: 'overview',
    epoch: 0,
    network: null,

    analysis: null,
    analysisLoading: false,
    analysisError: null,

    subjectDetailCache: {},

    trendSubject: '0',
    distSubject: null,

    exportData: null,
    exportLoading: false,
    exportError: null,

    modalJson: null,
};

let modalReturnFocus = null;
let modalLocked = false;

const DISCLAIMER_KEY = 'duo-web:disclaimer:v1';
const DISCLAIMER_VERSION = '2026-12-31-v1';
const DISCLAIMER_ITEMS = [
    '本项目（多分宝破解 / duo-web）是个人学习与技术研究用途的第三方非官方工具，与爱多分、多分宝及其关联方无任何关系，也未获其授权或认可。',
    '本项目全程由 AI 生成（模型：DeepSeek V4.1 Flash），可能存在缺陷或与平台实际情况不一致之处，请自行评估并承担使用风险。',
    '数据来自爱多分家长端报告接口，仅供查看本人或已获授权孩子的成绩，请勿传播他人成绩、用于商业用途或任何违法用途；数据及相关权利归原平台所有。',
    '账号和密码仅保存在本机内存会话中，用于向爱多分发起登录，不写入磁盘或日志；请勿在公共设备或公共 Wi-Fi 下使用。',
    '因使用或无法使用本工具产生的任何直接或间接损失，作者不承担责任；如相关方认为本项目侵权，请联系处理，将及时调整或下架。',
];

const API_LABELS = {
    subjects: '科目列表',
    report: '成绩单',
    report41: '成绩单扩展',
    reportInfo: '考试提示',
    resultStudent: '班级/年级对比',
    proSubject: '学科掌握度',
    roomReduce: '班级分差',
    schoolReduce: '年级分差',
    roomRankTotal: '班级总分排名',
    schoolRankTotal: '年级总分排名',
    roomTrendTotal: '班级排名趋势',
    schoolTrendTotal: '年级排名趋势',
    history: '历史考试',
    recent: '最新考试',
    studentPay: '付费状态',
    paidReportOrder: '付费订单',
    studentPayCount: '付费次数',
};

/* ---------------- 工具 ---------------- */

function num(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? n : null;
}

function fmt(value, digits = 1) {
    const n = num(value);
    if (n === null) return '—';
    let text = n.toFixed(digits);
    if (text.includes('.')) text = text.replace(/0+$/, '').replace(/\.$/, '');
    return text;
}

function fmtSigned(value, digits = 1) {
    const n = num(value);
    if (n === null) return '—';
    if (Math.abs(n) < 0.05) return '0';
    return `${n > 0 ? '+' : ''}${fmt(n, digits)}`;
}

function pct(value, digits = 1) {
    const n = num(value);
    if (n === null) return '—';
    return `${fmt(n, digits)}%`;
}

function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
}

function esc(value) {
    return String(value === null || value === undefined ? '' : value).replace(/[&<>"']/g, ch => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[ch]));
}

function safeMessage(value) {
    const text = String(value || '')
        .replace(/<font\b[^>]*>/gi, '\u0001')
        .replace(/<\/font\s*>/gi, '\u0002')
        .replace(/<br\s*\/?>/gi, '\u0003');
    return esc(text)
        .replace(/\u0001/g, '<em>')
        .replace(/\u0002/g, '</em>')
        .replace(/\u0003/g, '<br>');
}

function shortText(value, length = 10) {
    const text = String(value || '');
    return text.length > length ? `${text.slice(0, length)}…` : text;
}

function shortExamLabel(name) {
    let text = String(name || '').replace(/\s+/g, '');
    let prefix = '';
    const head = text.match(/^(20\d{2})[-–](20\d{2})(?:[-–]([12]))?/);
    if (head) {
        prefix = `${head[1].slice(2)}-${head[2].slice(2)}`;
        if (head[3]) prefix += head[3] === '1' ? '上' : '下';
        text = text.slice(head[0].length);
    }
    text = text.replace(/学年度|学年/g, '');
    text = text.replace(/第?([一二三])学期/g, (_, value) => (value === '一' ? '上' : value === '二' ? '下' : ''));
    text = text.replace(/上学期/g, '上').replace(/下学期/g, '下').replace(/学期/g, '');
    text = text.replace(/初[一二三]?年级|初\d+级|(?:20\d{2})级|七?年级|八?年级|九?年级/g, '');
    text = text.replace(/月月考/g, '月考');
    text = text.replace(/考试$/g, '').replace(/^[-—–·\s]+|[-—–·\s]+$/g, '');
    if (!text) text = String(name || '');
    return shortText(`${prefix}${text}`, 10);
}

function fmtBytes(bytes) {
    const n = num(bytes) || 0;
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function rateColor(rate) {
    if (rate === null) return '#4f5bd5';
    if (rate >= 90) return '#16a36a';
    if (rate >= 80) return '#2f6fed';
    if (rate >= 70) return '#d98a0b';
    return '#e04a5f';
}

function diffClass(value) {
    const n = num(value);
    if (n === null) return 'flat';
    if (n > 0.05) return 'up';
    if (n < -0.05) return 'down';
    return 'flat';
}

function diffText(value) {
    const n = num(value);
    if (n === null) return '—';
    if (Math.abs(n) < 0.05) return '持平';
    return `${n > 0 ? '高' : '低'} ${fmt(Math.abs(n))}`;
}

function maxGapText(diff) {
    if (diff === null) return '';
    if (Math.abs(diff) < 0.05) return '与最高持平';
    return diff > 0 ? `高出最高 ${fmtSigned(diff)}` : `距最高 ${fmtSigned(diff)}`;
}

function rankText(rank, total) {
    if (rank === null) return '—';
    return total ? `第 ${fmt(rank, 0)} / ${fmt(total, 0)}` : `第 ${fmt(rank, 0)}`;
}

function payload(response) {
    return response && typeof response === 'object' && response.data !== undefined ? response.data : response;
}

function loadingBlock(text = '正在读取数据…') {
    return `<div class="loading-block"><i class="spinner"></i><span>${esc(text)}</span></div>`;
}

function errorBlock(message, action = '', actionText = '重试') {
    return `<div class="alert">${esc(message)}${action ? `<button class="mini-btn" type="button" data-action="${esc(action)}">${esc(actionText)}</button>` : ''}</div>`;
}

/* ---------------- API ---------------- */

async function api(path, options = {}) {
    const opts = { credentials: 'same-origin', ...options };
    if (opts.body && typeof opts.body !== 'string') {
        opts.headers = { ...(opts.headers || {}), 'Content-Type': 'application/json' };
        opts.body = JSON.stringify(opts.body);
    }
    let response;
    try {
        response = await fetch(path, opts);
    } catch {
        throw new Error('无法连接本地服务，请确认 server.js 正在运行');
    }
    if (response.status === 401) {
        showLogin('登录已过期，请重新登录');
        throw new Error('登录已过期');
    }
    let data;
    try {
        data = await response.json();
    } catch {
        throw new Error('服务器返回格式异常');
    }
    if (!response.ok || !data || data.ok === false) {
        throw new Error((data && data.error) || '请求失败');
    }
    return data;
}

/* ---------------- 启动与登录 ---------------- */

function bindGlobalEvents() {
    $('#loginForm').addEventListener('submit', handleLogin);
    $('#logoutBtn').addEventListener('click', handleLogout);
    $('#refreshBtn').addEventListener('click', () => {
        resetLazyData();
        loadOverview(true);
    });
    $('#examSelect').addEventListener('change', event => {
        const examId = event.target.value;
        if (examId && examId !== state.currentExamId) {
            state.currentExamId = examId;
            resetLazyData();
            persistSelection();
            loadOverview(true);
        }
    });
    $('#childPicker').addEventListener('click', event => {
        const button = event.target.closest('[data-child]');
        if (button) switchChild(button.dataset.child);
    });
    $('#tabs').addEventListener('click', event => {
        const button = event.target.closest('[data-tab]');
        if (!button) return;
        state.tab = button.dataset.tab;
        updateTabs();
        renderTabContent();
        persistSelection();
    });
    $('#tabs').addEventListener('keydown', event => {
        const keys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
        if (!keys.includes(event.key)) return;
        const tabs = $$('#tabs .tab');
        if (!tabs.length) return;
        const focused = document.activeElement && document.activeElement.closest('.tab');
        const current = Math.max(0, tabs.indexOf(focused));
        let next = current;
        if (event.key === 'ArrowLeft') next = (current - 1 + tabs.length) % tabs.length;
        else if (event.key === 'ArrowRight') next = (current + 1) % tabs.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = tabs.length - 1;
        event.preventDefault();
        tabs[next].focus();
        tabs[next].click();
    });
    $('#loadError').addEventListener('click', event => {
        if (event.target.closest('[data-action="retry-overview"]')) loadOverview(true);
    });
    $('#tabContent').addEventListener('click', handleContentClick);
    $('#tabContent').addEventListener('change', handleContentChange);
    $('#tabContent').addEventListener('input', handleContentChange);
    $('#tabContent').addEventListener('keydown', event => {
        if (event.key !== 'Enter' && event.key !== ' ') return;
        const point = event.target.closest('[data-chart-tip]');
        if (point) {
            event.preventDefault();
            showChartTip(point);
            return;
        }
        if (event.target.matches('[data-action="subject-detail"]')) {
            event.preventDefault();
            openSubjectDetail(event.target.dataset.subject);
        }
    });
    $('#modalClose').addEventListener('click', closeModal);
    $('#modal').addEventListener('click', event => {
        if (event.target.dataset.close === '1' || event.target.id === 'modalClose') closeModal();
    });
    $('#modalBody').addEventListener('click', handleModalClick);
    $('#phoneUrlSelect').addEventListener('change', event => updatePhoneUrl(event.target.value));
    $('#phoneCopy').addEventListener('click', copyPhoneUrl);
    document.addEventListener('click', event => {
        const trigger = event.target.closest('[data-open-disclaimer]');
        if (trigger) {
            event.preventDefault();
            showDisclaimer(false);
        }
    });
    document.addEventListener('keydown', event => {
        if (event.key === 'Escape') {
            closeModal();
            return;
        }
        if (event.key !== 'Tab') return;
        const modal = $('#modal');
        if (modal.classList.contains('hidden')) return;
        const focusables = [...modal.querySelectorAll('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')]
            .filter(element => !element.disabled && element.offsetParent !== null);
        if (!focusables.length) {
            event.preventDefault();
            return;
        }
        const first = focusables[0];
        const last = focusables[focusables.length - 1];
        const active = document.activeElement;
        if (!modal.contains(active)) {
            event.preventDefault();
            first.focus();
        } else if (event.shiftKey && active === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && active === last) {
            event.preventDefault();
            first.focus();
        }
    });
}

const LOCAL_BROWSER_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

function isLocalBrowser() {
    return LOCAL_BROWSER_HOSTS.has(location.hostname);
}

async function loadNetworkInfo() {
    try {
        state.network = await api('/api/network');
        renderNetworkInfo();
    } catch {
        // 局域网信息只是辅助，失败不影响登录
    }
}

function renderNetworkInfo() {
    const info = state.network;
    if (!info) return;
    const panel = $('#phoneAccess');
    const scope = $('#loginScope');
    const nativeApp = Boolean(info.app) || typeof window.DuoAndroid !== 'undefined';
    if (nativeApp) {
        scope.textContent = '应用内置服务 · 数据仅在手机本地处理';
        panel.classList.add('hidden');
        return;
    }
    const lanPage = !isLocalBrowser();
    if (info.enabled) {
        scope.textContent = lanPage
            ? '局域网访问 · 数据仅在本地服务中处理'
            : '局域网已开放 · 手机与电脑需在同一 Wi-Fi';
    } else {
        scope.textContent = '仅本机访问 · 手机访问请用 start-phone.bat 启动';
    }
    const urls = Array.isArray(info.urls) ? info.urls : [];
    if (!info.enabled || lanPage || !urls.length) {
        panel.classList.add('hidden');
        return;
    }
    panel.classList.remove('hidden');
    const select = $('#phoneUrlSelect');
    select.innerHTML = urls.map(item => `<option value="${esc(item.url)}">${esc(item.url)}${item.name ? ` · ${esc(item.name)}` : ''}</option>`).join('');
    select.classList.toggle('hidden', urls.length < 2);
    select.value = urls[0].url;
    updatePhoneUrl(urls[0].url);
}

function updatePhoneUrl(url) {
    const value = String(url || '');
    if (!value) return;
    $('#phoneUrl').textContent = value;
    const box = $('#phoneQr');
    if (typeof qrcode !== 'function') {
        box.textContent = '';
        return;
    }
    try {
        const qr = qrcode(0, 'M');
        qr.addData(value);
        qr.make();
        box.innerHTML = qr.createSvgTag({ cellSize: 4, margin: 8, scalable: true, alt: '手机访问二维码' });
    } catch {
        box.textContent = '';
    }
}

async function copyPhoneUrl() {
    const text = $('#phoneUrl').textContent || '';
    if (!text) return;
    try {
        await navigator.clipboard.writeText(text);
        showToast('手机访问地址已复制');
        return;
    } catch {
        // 非安全上下文（如局域网 HTTP）没有 clipboard API，走兼容方案
    }
    const input = document.createElement('textarea');
    input.value = text;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    document.body.appendChild(input);
    input.select();
    try {
        document.execCommand('copy');
        showToast('手机访问地址已复制');
    } catch {
        showToast('复制失败，请手动选择地址', 'error');
    } finally {
        input.remove();
    }
}

const STATE_KEY = 'duo-web:selection:v1';
const TAB_IDS = new Set(['overview', 'subjects', 'trend', 'distribution', 'raw']);

function normalizeTab(value) {
    return TAB_IDS.has(String(value || '')) ? String(value) : 'overview';
}

function savedSelection() {
    try {
        const data = JSON.parse(localStorage.getItem(STATE_KEY) || '{}');
        return data && typeof data === 'object' ? data : {};
    } catch {
        return {};
    }
}

function preferredSelection() {
    const params = new URLSearchParams(location.search);
    const saved = savedSelection();
    const childId = String(params.get('child') || params.get('childId') || saved.childId || '');
    const examId = String(params.get('exam') || params.get('examId') || saved.examId || '');
    return {
        childId: /^\d{4,20}$/.test(childId) ? childId : '',
        examId: /^\d{4,12}$/.test(examId) ? examId : '',
        tab: normalizeTab(params.get('tab') || saved.tab),
    };
}

function persistSelection() {
    const data = {
        childId: state.currentChild ? String(state.currentChild.studentId) : '',
        examId: state.currentExamId ? String(state.currentExamId) : '',
        tab: normalizeTab(state.tab),
    };
    try {
        localStorage.setItem(STATE_KEY, JSON.stringify(data));
    } catch {
        // 隐私模式下 localStorage 可能不可用，URL 仍然保留状态
    }
    const params = new URLSearchParams(location.search);
    const urlKeys = { childId: 'child', examId: 'exam', tab: 'tab' };
    for (const [key, value] of Object.entries(data)) {
        if (value) params.set(urlKeys[key], value);
        else params.delete(urlKeys[key]);
    }
    params.delete('childId');
    params.delete('examId');
    const query = params.toString();
    const next = `${location.pathname}${query ? `?${query}` : ''}${location.hash}`;
    if (next !== `${location.pathname}${location.search}${location.hash}`) {
        history.replaceState(null, '', next);
    }
}

async function restoreWorkspace() {
    const preferred = preferredSelection();
    state.tab = preferred.tab;
    const target = preferred.childId
        ? state.children.find(child => String(child.studentId) === preferred.childId)
        : null;
    if (target && (!state.currentChild || String(state.currentChild.studentId) !== String(target.studentId))) {
        try {
            const data = await api('/api/child', { method: 'POST', body: { studentId: target.studentId } });
            state.currentChild = data.currentChild;
        } catch {
            // 目标孩子不可用时继续使用当前孩子
        }
    }
    enterApp();
    await loadExams();
    if (preferred.examId && state.exams.some(exam => String(exam.examId) === preferred.examId)) {
        state.currentExamId = preferred.examId;
        renderExamSelect();
    }
    persistSelection();
    await loadOverview();
}

async function boot() {
    bindGlobalEvents();
    maybeShowDisclaimer();
    await loadNetworkInfo();
    state.tab = preferredSelection().tab;
    try {
        const data = await api('/api/children');
        state.children = data.children || [];
        state.currentChild = data.currentChild;
        await restoreWorkspace();
    } catch {
        // 首次打开尚未登录时不提示“登录已过期”，直接展示登录卡片
        showLogin();
    }
}

function showLogin(message = '') {
    state.children = [];
    state.currentChild = null;
    state.exams = [];
    state.currentExamId = null;
    state.overview = null;
    state.model = null;
    state.comparison = null;
    state.comparisonLoading = false;
    state.comparisonError = null;
    resetLazyData();
    closeModal();
    $('#mainView').classList.add('hidden');
    $('#loginView').classList.remove('hidden');
    $('#loginBadge').classList.remove('hidden');
    $('#logoutBtn').classList.add('hidden');
    renderStudentChip();
    const error = $('#loginError');
    if (message) {
        error.textContent = message;
        error.classList.remove('hidden');
    } else {
        error.textContent = '';
        error.classList.add('hidden');
    }
    window.scrollTo(0, 0);
    setTimeout(() => {
        if (!$('#modal').classList.contains('hidden')) return;
        const input = $('#loginName');
        if (input && !input.value) input.focus();
    }, 60);
}

function enterApp() {
    $('#loginView').classList.add('hidden');
    $('#mainView').classList.remove('hidden');
    $('#loginBadge').classList.add('hidden');
    $('#logoutBtn').classList.remove('hidden');
    renderChildPicker();
    renderStudentChip();
    renderExamSelect();
    window.scrollTo(0, 0);
}

async function handleLogin(event) {
    event.preventDefault();
    const loginName = $('#loginName').value.trim();
    const password = $('#password').value;
    const error = $('#loginError');
    error.classList.add('hidden');

    if (!/^\d{6,20}$/.test(loginName)) {
        error.textContent = '请输入正确的手机号';
        error.classList.remove('hidden');
        return;
    }
    if (!password) {
        error.textContent = '请输入密码';
        error.classList.remove('hidden');
        return;
    }

    setLoginLoading(true);
    try {
        const data = await api('/api/login', { method: 'POST', body: { loginName, password } });
        state.children = data.children || [];
        state.currentChild = data.currentChild;
        $('#password').value = '';
        await restoreWorkspace();
    } catch (err) {
        error.textContent = err.message || '登录失败';
        error.classList.remove('hidden');
    } finally {
        setLoginLoading(false);
    }
}

function setLoginLoading(loading) {
    const button = $('#loginBtn');
    button.disabled = loading;
    $('.spinner', button).classList.toggle('hidden', !loading);
    $('span', button).textContent = loading ? '正在登录…' : '登录并读取数据';
}

async function handleLogout() {
    try {
        await api('/api/logout', { method: 'POST' });
    } catch {
        // 忽略退出接口错误
    }
    showLogin();
}

/* ---------------- 孩子与考试 ---------------- */

function renderChildPicker() {
    const box = $('#childPicker');
    box.innerHTML = state.children.map(child => {
        const active = state.currentChild && String(child.studentId) === String(state.currentChild.studentId);
        const name = child.studentName || '孩子';
        return `
            <button class="child-chip ${active ? 'active' : ''}" type="button" data-child="${esc(child.studentId)}">
                <span class="avatar">${esc(name.slice(0, 1))}</span>
                <span class="child-meta">
                    <b>${esc(name)} ${child.graduate ? '<span class="graduate-tag">已毕业</span>' : ''}</b>
                    <small>${esc(child.roomName || '')} · ${esc(child.schoolName || '')}</small>
                </span>
            </button>
        `;
    }).join('');
}

function renderStudentChip() {
    const child = state.currentChild;
    const chip = $('#studentChip');
    if (!child) {
        chip.innerHTML = '';
        chip.classList.add('hidden');
        return;
    }
    chip.classList.remove('hidden');
    const name = child.studentName || '孩子';
    chip.innerHTML = `
        <span class="avatar">${esc(name.slice(0, 1))}</span>
        <span>${esc(name)} · ${esc(child.roomName || '')}</span>
    `;
}

async function switchChild(studentId) {
    if (!studentId || (state.currentChild && String(state.currentChild.studentId) === String(studentId))) return;
    setGlobalLoading(true, '正在切换孩子…');
    try {
        const data = await api('/api/child', { method: 'POST', body: { studentId } });
        state.currentChild = data.currentChild;
        renderChildPicker();
        renderStudentChip();
        resetLazyData();
        state.currentExamId = null;
        await loadExams();
        persistSelection();
        await loadOverview(true);
    } catch (err) {
        showToast(err.message || '切换孩子失败', 'error');
        setGlobalLoading(false);
    }
}

async function loadExams() {
    try {
        const data = await api('/api/exams');
        state.exams = data.exams || [];
        if (!state.currentExamId || !state.exams.some(item => String(item.examId) === String(state.currentExamId))) {
            state.currentExamId = data.latestExamId || (state.exams[0] && state.exams[0].examId) || null;
        }
        renderExamSelect();
    } catch (err) {
        showToast(err.message || '读取考试列表失败', 'error');
    }
}

function renderExamSelect() {
    const select = $('#examSelect');
    select.innerHTML = state.exams.map(exam => {
        const score = num(exam.value);
        const full = num(exam.subjectScore);
        const scoreText = score !== null && full !== null ? ` · ${fmt(score, 0)}/${fmt(full, 0)}` : '';
        const date = exam.examTimeStr ? ` · ${exam.examTimeStr}` : '';
        return `<option value="${esc(exam.examId)}">${esc(exam.name || '未命名考试')}${esc(date)}${esc(scoreText)}</option>`;
    }).join('');
    if (state.currentExamId) select.value = String(state.currentExamId);
}

function resetLazyData() {
    state.epoch += 1;
    state.comparison = null;
    state.comparisonLoading = false;
    state.comparisonError = null;
    state.analysis = null;
    state.analysisLoading = false;
    state.analysisError = null;
    state.subjectDetailCache = {};
    state.trendSubject = '0';
    state.distSubject = null;
    state.exportData = null;
    state.exportLoading = false;
    state.exportError = null;
}

/* ---------------- 总览数据 ---------------- */

let overviewSeq = 0;

async function loadOverview(showSkeleton = false) {
    if (!state.currentExamId) return;
    const seq = ++overviewSeq;
    const epoch = state.epoch;
    const examId = String(state.currentExamId);
    setGlobalLoading(true, '正在读取考试数据…');
    $('#loadError').classList.add('hidden');
    if (showSkeleton) {
        $('#heroSection').innerHTML = '';
        $('#tabContent').innerHTML = loadingBlock('正在刷新考试数据…');
    }
    try {
        const data = await api(`/api/overview?examId=${encodeURIComponent(examId)}${showSkeleton ? '&refresh=1' : ''}`);
        if (seq !== overviewSeq || epoch !== state.epoch || String(state.currentExamId) !== examId) return;
        state.overview = data;
        state.model = buildModel(data);
        renderHero();
        updateTabs();
        renderTabContent();
        loadComparison();
    } catch (err) {
        if (seq !== overviewSeq) return;
        const box = $('#loadError');
        box.innerHTML = `${esc(err.message || '读取考试数据失败')} <button class="mini-btn" type="button" data-action="retry-overview">重试</button>`;
        box.classList.remove('hidden');
        $('#heroSection').innerHTML = '';
        $('#tabContent').innerHTML = errorBlock(err.message || '读取考试数据失败', 'retry-overview');
    } finally {
        if (seq === overviewSeq) setGlobalLoading(false);
    }
}

function setGlobalLoading(loading, text = '正在读取数据…') {
    const box = $('#globalLoading');
    box.classList.toggle('hidden', !loading);
    if (loading) {
        $('span', box).textContent = text;
    }
}

let comparisonSeq = 0;

function loadComparison() {
    if (!state.currentExamId) return;
    const examId = String(state.currentExamId);
    const epoch = state.epoch;
    const seq = ++comparisonSeq;
    state.comparisonLoading = true;
    state.comparisonError = null;
    state.comparison = null;
    api(`/api/compare?examId=${encodeURIComponent(examId)}`)
        .then(data => {
            if (seq !== comparisonSeq || epoch !== state.epoch || String(state.currentExamId) !== examId) return;
            state.comparison = data;
        })
        .catch(err => {
            if (seq !== comparisonSeq || epoch !== state.epoch) return;
            state.comparisonError = err.message || '读取上次考试对比失败';
        })
        .finally(() => {
            if (seq !== comparisonSeq || epoch !== state.epoch) return;
            state.comparisonLoading = false;
            if (state.tab === 'overview' || state.tab === 'subjects') renderTabContent();
        });
}

function subjectById(subjectId) {
    const id = String(subjectId);
    if (!state.model) return null;
    if (id === '0') return state.model.total;
    return state.model.subjects.find(item => String(item.id) === id) || null;
}

function comparisonDelta(subjectId) {
    if (!state.comparison || !state.comparison.subjects) return null;
    const previous = state.comparison.subjects[String(subjectId)];
    const current = subjectById(subjectId);
    if (!previous || !current || current.score === null || !current.full) return null;
    if (!Number.isFinite(previous.score) || !previous.full) return null;
    return (current.score / current.full - previous.score / previous.full) * 100;
}

function deltaBadge(subjectId, label = '得分率较上次') {
    const delta = comparisonDelta(subjectId);
    if (delta === null) return '';
    const cls = delta > 0 ? 'up' : (delta < 0 ? 'down' : 'flat');
    const value = `${fmtSigned(delta)}%`;
    const text = label ? `${label} ${value}` : value;
    return `<span class="delta-badge ${cls}" title="${esc(label || '得分率较上次')}">${esc(text)}</span>`;
}

function comparisonNote() {
    if (state.comparisonLoading) return '正在读取上一次考试的同科得分率…';
    if (state.comparisonError) return `上次考试对比失败：${esc(state.comparisonError)}`;
    if (!state.comparison) return '';
    if (!state.comparison.previous) return '没有更早的考试可用于对比。';
    const prev = state.comparison.previous;
    const name = esc(prev.name || prev.examId);
    const time = prev.examTimeStr ? ` · ${esc(prev.examTimeStr)}` : '';
    return `得分率较上次 = 本次得分率 − 上一次同科得分率，单位为百分点（对比考试：${name}${time}）；上次没有该科成绩时不显示。`;
}

function buildModel(overview) {
    const d = overview.data || {};
    const result = (d.resultStudent && Array.isArray(d.resultStudent.data)) ? d.resultStudent.data : [];
    const totalRaw = result.find(item => Number(item.subjectId) === 0) || {};
    const rows = result.filter(item => Number(item.subjectId) !== 0);
    const report = (d.report && d.report.data) || {};
    const reportRows = Array.isArray(report.result) ? report.result : [];
    const reportMap = new Map(reportRows.map(item => [String(item.subjectId), item]));
    const report41Rows = (d.report41 && d.report41.data && Array.isArray(d.report41.data.result)) ? d.report41.data.result : [];
    const report41Map = new Map(report41Rows.map(item => [String(item.subjectId), item]));
    const proRows = (d.proSubject && Array.isArray(d.proSubject.data)) ? d.proSubject.data : [];
    const proMap = new Map(proRows.map(item => [String(item.subjectId), item]));
    const subjectsRaw = (d.subjects && Array.isArray(d.subjects.subjects)) ? d.subjects.subjects : [];
    const subjectNameMap = new Map(subjectsRaw.map(item => [String(item.id), item.name]));
    const advantage = (d.proSubject && Array.isArray(d.proSubject.advantage)) ? d.proSubject.advantage : [];
    const inferiority = (d.proSubject && Array.isArray(d.proSubject.inferiority)) ? d.proSubject.inferiority : [];
    const info = (d.reportInfo && Array.isArray(d.reportInfo.data)) ? d.reportInfo.data : [];

    const history = ((d.history && Array.isArray(d.history.data)) ? d.history.data.slice() : [])
        .sort((a, b) => Number(b.examTime || 0) - Number(a.examTime || 0));

    const selectedHistory = history.find(item => String(item.examId) === String(overview.examId));
    const exam = {
        ...(selectedHistory || {}),
        name: report.name || (selectedHistory && selectedHistory.name) || '',
        examTimeStr: report.examTimeStr || (selectedHistory && selectedHistory.examTimeStr) || '',
        examTime: report.examTime || (selectedHistory && selectedHistory.examTime) || 0,
    };

    function makeRow(raw, isTotal = false) {
        const id = String(raw.subjectId);
        const rep = reportMap.get(id) || {};
        const p41 = report41Map.get(id) || {};
        const pro = proMap.get(id) || {};
        const name = raw.subjectName || subjectNameMap.get(id) || (isTotal ? '总分' : '科目');
        const score = num(raw.value) !== null ? num(raw.value) : num(rep.score);
        const full = num(raw.subjectScore) !== null ? num(raw.subjectScore) : num(rep.subjectScore);
        const rate = (score !== null && full) ? Math.round((score / full) * 1000) / 10 : null;
        const classAvg = num(raw.roomAvgScore);
        const gradeAvg = num(raw.schoolAvgScore);
        const gradeLetter = String(p41.value || '').split('|')[2] || '';
        return {
            id,
            name,
            score,
            full,
            rate,
            classAvg,
            classMax: num(raw.roomMaxScore),
            classRank: num(raw.roomNumber),
            classLead: num(raw.roomLingxian),
            classCnt: num(raw.roomCnt),
            gradeAvg,
            gradeMax: num(raw.schoolMaxScore),
            gradeRank: num(raw.schoolNumber),
            gradeLead: num(raw.schoolLingxian),
            gradeCnt: num(raw.schoolCnt),
            classDiff: (score !== null && classAvg !== null) ? score - classAvg : null,
            gradeDiff: (score !== null && gradeAvg !== null) ? score - gradeAvg : null,
            gradeLetter,
            degree: num(pro.degree),
            proRate: num(pro.rate),
            advantage: advantage.includes(name),
            inferiority: inferiority.includes(name),
            raw,
        };
    }

    const total = makeRow(totalRaw, true);
    const subjects = rows.map(raw => makeRow(raw));

    return {
        examId: String(overview.examId || ''),
        exam,
        total,
        subjects,
        history,
        info,
        advantage,
        inferiority,
        data: d,
        meta: overview.meta || [],
    };
}

function renderHero() {
    const m = state.model;
    const box = $('#heroSection');
    if (!m || m.total.score === null) {
        box.innerHTML = '<div class="empty-state">没有读到本次考试的总分数据。</div>';
        return;
    }
    const t = m.total;
    const rate = t.rate;
    const classAvgPct = t.full ? clamp((t.classAvg / t.full) * 100, 0, 100) : 0;
    const gradeAvgPct = t.full ? clamp((t.gradeAvg / t.full) * 100, 0, 100) : 0;
    const scorePct = clamp(rate || 0, 0, 100);
    const classMaxDiff = (t.classMax !== null && t.score !== null) ? t.score - t.classMax : null;
    const gradeMaxDiff = (t.gradeMax !== null && t.score !== null) ? t.score - t.gradeMax : null;

    box.innerHTML = `
        <section class="hero">
            <div class="hero-main">
                <div class="hero-eyebrow">
                    <span>${esc(m.exam.name || '考试报告')}</span>
                    <span class="dot"></span>
                    <span>${esc(m.exam.examTimeStr || '')}</span>
                </div>
                <h1>${esc(state.currentChild ? state.currentChild.studentName : '')}的本次考试表现</h1>
                <div class="hero-scoreline">
                    <span class="hero-score">${fmt(t.score, 1)}</span>
                    <span class="hero-denom">/ ${fmt(t.full, 0)}</span>
                    <span class="hero-rate">得分率 ${pct(rate)}</span>
                </div>
                <div class="hero-rankline">
                    <span class="hero-rank">班级 <em>第 ${fmt(t.classRank, 0)} 名</em>${t.classCnt ? ` / ${fmt(t.classCnt, 0)} 人` : ''}</span>
                    <span class="hero-rank">年级 <em>第 ${fmt(t.gradeRank, 0)} 名</em>${t.gradeCnt ? ` / ${fmt(t.gradeCnt, 0)} 人` : ''}</span>
                    <span class="hero-lead">班级超过 ${pct(t.classLead)} 的同学 · 年级超过 ${pct(t.gradeLead)} 的同学</span>
                </div>
                <div class="hero-track">
                    <i style="width:${scorePct}%"></i>
                    <em class="tick-class" style="left:${classAvgPct}%" title="班均 ${fmt(t.classAvg)}"></em>
                    <em class="tick-grade" style="left:${gradeAvgPct}%" title="年均 ${fmt(t.gradeAvg)}"></em>
                </div>
                <div class="hero-track-labels">
                    <span>0</span>
                    <span class="hero-track-legend">
                        <span><i class="dot-class"></i>班均 ${fmt(t.classAvg)}</span>
                        <span><i class="dot-grade"></i>年均 ${fmt(t.gradeAvg)}</span>
                    </span>
                    <span>${fmt(t.full, 0)}</span>
                </div>
            </div>
            <div class="hero-stats">
                <div class="hero-stat">
                    <span>班级最高分</span>
                    <b>${fmt(t.classMax)}</b>
                    <small class="${classMaxDiff !== null && classMaxDiff < 0 ? 'neg' : 'pos'}">${maxGapText(classMaxDiff)}</small>
                </div>
                <div class="hero-stat">
                    <span>年级最高分</span>
                    <b>${fmt(t.gradeMax)}</b>
                    <small class="${gradeMaxDiff !== null && gradeMaxDiff < 0 ? 'neg' : 'pos'}">${maxGapText(gradeMaxDiff)}</small>
                </div>
                <div class="hero-stat">
                    <span>班级人数</span>
                    <b>${fmt(t.classCnt, 0)}</b>
                    <small>本次有成绩人数</small>
                </div>
                <div class="hero-stat">
                    <span>年级人数</span>
                    <b>${fmt(t.gradeCnt, 0)}</b>
                    <small>本次有成绩人数</small>
                </div>
            </div>
        </section>
        <div class="kpi-row">
            <div class="kpi"><span>班级排名</span><b>${fmt(t.classRank, 0)}</b><small>共 ${fmt(t.classCnt, 0)} 人 · 超过 ${pct(t.classLead)} 同学</small></div>
            <div class="kpi"><span>年级排名</span><b>${fmt(t.gradeRank, 0)}</b><small>共 ${fmt(t.gradeCnt, 0)} 人 · 超过 ${pct(t.gradeLead)} 同学</small></div>
            <div class="kpi"><span>班级均分</span><b>${fmt(t.classAvg)}</b><small class="${diffClass(t.classDiff)}">我${diffText(t.classDiff)}</small></div>
            <div class="kpi"><span>年级均分</span><b>${fmt(t.gradeAvg)}</b><small class="${diffClass(t.gradeDiff)}">我${diffText(t.gradeDiff)}</small></div>
        </div>
    `;
}

/* ---------------- 标签页 ---------------- */

function updateTabs() {
    const tabs = $$('#tabs .tab');
    tabs.forEach(tab => {
        const active = tab.dataset.tab === state.tab;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', active ? 'true' : 'false');
        tab.tabIndex = active ? 0 : -1;
    });
    const current = tabs.find(tab => tab.dataset.tab === state.tab);
    const scroller = $('#tabs');
    if (current && scroller && scroller.scrollWidth > scroller.clientWidth + 4) {
        current.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' });
    }
    $('#tabContent').setAttribute('aria-labelledby', `tab-${state.tab}`);
}

function renderTabContent() {
    const box = $('#tabContent');
    if (!state.model) {
        box.innerHTML = loadingBlock();
        return;
    }
    switch (state.tab) {
        case 'overview':
            box.innerHTML = renderOverviewTab();
            break;
        case 'subjects':
            box.innerHTML = renderSubjectsTab();
            break;
        case 'trend':
            box.innerHTML = renderTrendTab();
            break;
        case 'distribution':
            box.innerHTML = renderDistributionTab();
            break;
        case 'raw':
            box.innerHTML = renderRawTab();
            break;
        default:
            box.innerHTML = renderOverviewTab();
    }
}

function renderOverviewTab() {
    const m = state.model;
    const cards = m.subjects.map(subject => {
        const rate = subject.rate;
        const classRankGood = subject.classRank !== null && subject.classRank <= 3;
        const gradeRankGood = subject.gradeRank !== null && subject.gradeRank <= 3;
        return `
            <article class="subject-card" role="button" tabindex="0" data-action="subject-detail" data-subject="${esc(subject.id)}">
                <div class="sc-head">
                    <div class="sc-name">${esc(subject.name)}${subject.gradeLetter ? `<span class="grade-letter">${esc(subject.gradeLetter)}</span>` : ''}</div>
                    <div class="rank-stack">
                        <span class="rank-chip ${classRankGood ? 'good' : ''}">班 ${subject.classRank !== null ? fmt(subject.classRank, 0) : '—'}</span>
                        <span class="rank-chip ${gradeRankGood ? 'good' : ''}">年 ${subject.gradeRank !== null ? fmt(subject.gradeRank, 0) : '—'}</span>
                    </div>
                </div>
                <div class="sc-score-row">
                    <div class="sc-score">
                        <b>${fmt(subject.score)}</b>
                        <small>/ ${fmt(subject.full, 0)}</small>
                    </div>
                    <div class="sc-rate">
                        <b>${pct(rate)}</b>
                        <span>得分率</span>
                    </div>
                </div>
                <div class="sc-stats">
                    <span>班均 <b>${fmt(subject.classAvg)}</b></span>
                    <span>班最高 <b>${fmt(subject.classMax)}</b></span>
                    <span>年均 <b>${fmt(subject.gradeAvg)}</b></span>
                    <span>年最高 <b>${fmt(subject.gradeMax)}</b></span>
                </div>
                <div class="sc-foot">
                    <span class="diff ${diffClass(subject.classDiff)}">${diffText(subject.classDiff)}班均</span>
                    ${deltaBadge(subject.id)}
                    <span class="detail-link">查看详情 →</span>
                </div>
            </article>
        `;
    }).join('');

    const insight = m.info.length ? `
        <div class="insight">
            <div class="insight-icon">!</div>
            <div class="insight-body">
                <h3>本次考试提示</h3>
                ${m.info.map(item => `<p>${safeMessage(item)}</p>`).join('')}
            </div>
        </div>
    ` : '';

    const history = m.history.length ? `
        <section class="section">
            <div class="section-head">
                <div><h2>考试档案</h2><p class="sub">共 ${m.history.length} 次考试，点击切换查看</p></div>
            </div>
            <div class="exam-list">
                ${m.history.map(item => {
                    const score = num(item.value);
                    const full = num(item.subjectScore);
                    const rate = (score !== null && full) ? Math.round((score / full) * 1000) / 10 : null;
                    const active = String(item.examId) === String(state.currentExamId);
                    const scoreHtml = score !== null
                        ? `${fmt(score, 0)}${full ? ` <small>/ ${fmt(full, 0)}</small>` : ''}`
                        : '—';
                    return `
                        <button class="exam-row ${active ? 'me' : ''}" type="button" data-action="switch-exam" data-exam="${esc(item.examId)}">
                            <span class="name"><span>${esc(shortText(item.name || item.examId, 24))}</span><small>${esc(item.examTimeStr || '')}</small></span>
                            <span class="score"><b>${scoreHtml}</b>${rate !== null ? `<small>得分率 ${pct(rate)}</small>` : ''}</span>
                        </button>
                    `;
                }).join('')}
            </div>
        </section>
    ` : '';

    return `
        <section class="section">
            <div class="section-head">
                <div><h2>各科成绩</h2><p class="sub">点击卡片查看班级/年级排名与分数分布</p></div>
                <div class="head-actions"><span class="rank-chip">共 ${m.subjects.length} 科</span></div>
            </div>
            <div class="subject-grid">${cards || '<div class="empty-state">没有科目数据</div>'}</div>
            ${comparisonNote() ? `<p class="legend-note">${comparisonNote()}</p>` : ''}
        </section>
        ${insight ? `<section class="section">${insight}</section>` : ''}
        <section class="section">
            <div class="section-head">
                <div><h2>总分排名</h2><p class="sub">班级与年级前 7 名同屏对照（接口返回范围）</p></div>
            </div>
            <div class="rank-board">
                ${renderRankPanel('班级排名', m.data.roomRankTotal, m.total.classCnt, m.total.classRank, '班级')}
                ${renderRankPanel('年级排名', m.data.schoolRankTotal, m.total.gradeCnt, m.total.gradeRank, '年级')}
            </div>
        </section>
        ${history}
    `;
}

function renderRankPanel(title, response, totalFallback, rankFallback, scope) {
    const data = payload(response) || {};
    const rankList = Array.isArray(data.rank) ? data.rank.filter(item => Number(item.rank) > 0).sort((a, b) => Number(a.rank) - Number(b.rank)) : [];
    const myRank = num(data.myRank) !== null ? num(data.myRank) : rankFallback;
    const totalCnt = num(data.totalCnt) !== null ? num(data.totalCnt) : totalFallback;
    const lead = num(data.lingxian);
    if (!rankList.length) {
        return `<div class="rank-panel"><div class="rank-panel-head"><h3>${esc(title)}</h3><span>${scope}排名</span></div><div class="empty-state">暂无排名数据</div></div>`;
    }
    const top = rankList.slice(0, 7);
    const topScore = top.length ? num(top[0].totalScore) : null;
    const nextScore = top.length > 1 ? num(top[1].totalScore) : null;
    let hasTie = false;
    const items = top.map((item, index) => {
        const rank = num(item.rank);
        const score = num(item.totalScore);
        const tie = num(item.number);
        const tied = tie !== null && tie > 1;
        if (tied) hasTie = true;
        const me = myRank !== null && rank === myRank;
        let gap = '';
        if (index === 0) {
            if (score !== null && nextScore !== null && Math.abs(score - nextScore) >= 0.05) {
                gap = `${rank === 1 ? '领先下一名' : '较下一名'} ${fmtSigned(score - nextScore)} 分`;
            }
        } else if (score !== null && topScore !== null && Math.abs(score - topScore) >= 0.05) {
            gap = `距第 1 名 ${fmtSigned(score - topScore)} 分`;
        }
        return `
            <div class="rank-item ${me ? 'me' : ''}" title="${esc(tied ? `同分 ${tie} 人` : '')}">
                <span class="rk">#${fmt(rank, 0)}${tied ? `<small>同分 ${fmt(tie, 0)} 人</small>` : ''}</span>
                <span class="gap">${esc(gap)}</span>
                <span class="sc">${fmt(score)}</span>
            </div>
        `;
    }).join('');
    const outside = myRank !== null && !top.some(item => num(item.rank) === myRank);
    return `
        <div class="rank-panel">
            <div class="rank-panel-head">
                <h3>${esc(title)}</h3>
                <span>共 ${fmt(totalCnt, 0)} 人 · 超过 ${pct(lead)} 同学</span>
            </div>
            <div class="rank-list">${items}</div>
            <p class="rank-note">${outside ? `我的排名 #${fmt(myRank, 0)}，未进入前 7。` : `我的排名 #${fmt(myRank, 0)}。`}仅展示接口返回的前 7 名${hasTie ? '，同分人数已在对应名次标注' : ''}。</p>
        </div>
    `;
}

function renderSubjectsTab() {
    const m = state.model;
    const rows = [m.total, ...m.subjects];
    const body = rows.map((item, index) => {
        const isTotal = index === 0;
        return `
            <tr class="${isTotal ? 'total-row' : ''}">
                <td><div class="subj-cell"><span class="subj-dot" style="background:${rateColor(item.rate)}"></span>${esc(isTotal ? '总分' : item.name)}${item.gradeLetter ? `<span class="grade-letter">${esc(item.gradeLetter)}</span>` : ''}</div></td>
                <td><b>${fmt(item.score)}</b> <span style="color:var(--muted)">/ ${fmt(item.full, 0)}</span></td>
                <td>${pct(item.rate)}</td>
                <td>${deltaBadge(item.id, '') || '<span class="delta-empty">—</span>'}</td>
                <td>${fmt(item.classAvg)}</td>
                <td>${fmt(item.classMax)}</td>
                <td><b>${item.classRank !== null ? `#${fmt(item.classRank, 0)}` : '—'}</b></td>
                <td>${pct(item.classLead)}</td>
                <td>${fmt(item.gradeAvg)}</td>
                <td>${fmt(item.gradeMax)}</td>
                <td><b>${item.gradeRank !== null ? `#${fmt(item.gradeRank, 0)}` : '—'}</b></td>
                <td>${pct(item.gradeLead)}</td>
                <td class="${diffClass(item.classDiff)}">${fmtSigned(item.classDiff)}</td>
                <td class="${diffClass(item.gradeDiff)}">${fmtSigned(item.gradeDiff)}</td>
                <td><div class="table-actions"><button class="mini-btn" type="button" data-action="subject-detail" data-subject="${esc(item.id)}">详情</button></div></td>
            </tr>
        `;
    }).join('');

    return `
        <section class="section">
            <div class="section-head">
                <div><h2>学科成绩对比</h2><p class="sub">我的得分、班级/年级均分与最高分、排名、超过同学比例</p></div>
            </div>
            <div class="table-wrap">
                <table class="data-table">
                    <thead>
                        <tr>
                            <th>科目</th>
                            <th>得分 / 满分</th>
                            <th>得分率</th>
                            <th>得分率较上次</th>
                            <th>班均</th>
                            <th>班最高</th>
                            <th>班排名</th>
                            <th>超过班级</th>
                            <th>年均</th>
                            <th>年最高</th>
                            <th>年排名</th>
                            <th>超过年级</th>
                            <th>与班均</th>
                            <th>与年均</th>
                            <th>操作</th>
                        </tr>
                    </thead>
                    <tbody>${body}</tbody>
                </table>
            </div>
            <p class="legend-note">排名和“超过班级/年级”比例来自 resultStudent / getRoomRank / getSchoolRank；比例表示排名超过该范围内同学的比例。与班均、与年均为正表示高于平均分。${comparisonNote()}</p>
        </section>
    `;
}

/* ---------------- 排名趋势 ---------------- */

function ensureAnalysis() {
    if (state.analysis || state.analysisLoading) return;
    const epoch = state.epoch;
    const examId = String(state.currentExamId);
    state.analysisLoading = true;
    state.analysisError = null;
    renderTabContent();
    api(`/api/analysis?examId=${encodeURIComponent(examId)}`)
        .then(data => {
            if (epoch !== state.epoch) return;
            state.analysis = data;
        })
        .catch(err => {
            if (epoch !== state.epoch) return;
            state.analysisError = err.message || '读取趋势数据失败';
        })
        .finally(() => {
            if (epoch !== state.epoch) return;
            state.analysisLoading = false;
            renderTabContent();
        });
}

function renderTrendTab() {
    if (!state.analysis && !state.analysisLoading && !state.analysisError) {
        ensureAnalysis();
    }
    if (state.analysisLoading && !state.analysis) {
        return loadingBlock('正在读取 10 次考试排名趋势…');
    }
    if (state.analysisError && !state.analysis) {
        return errorBlock(state.analysisError, 'retry-analysis');
    }
    if (!state.analysis) return loadingBlock();

    const m = state.model;
    const subjects = [{ id: '0', name: '总分' }, ...m.subjects.map(item => ({ id: item.id, name: item.name }))];
    if (!subjects.some(item => item.id === String(state.trendSubject))) state.trendSubject = '0';
    const currentId = String(state.trendSubject);
    const roomResponse = state.analysis.roomTrend[currentId];
    const schoolResponse = state.analysis.schoolTrend[currentId];
    const room = payload(roomResponse);
    const school = payload(schoolResponse);
    const roomLabels = (room && Array.isArray(room.examNames)) ? room.examNames : [];
    const schoolLabels = (school && Array.isArray(school.examNames)) ? school.examNames : [];
    const labels = roomLabels.length >= schoolLabels.length ? roomLabels : schoolLabels;
    const roomMap = new Map(roomLabels.map((label, index) => [label, num(room.rank && room.rank[index])]));
    const schoolMap = new Map(schoolLabels.map((label, index) => [label, num(school.rank && school.rank[index])]));
    const roomRanks = labels.map(label => roomMap.get(label));
    const schoolRanks = labels.map(label => schoolMap.get(label));
    const roomTotal = num(room && room.totalCnt) || m.total.classCnt;
    const schoolTotal = num(school && school.totalCnt) || m.total.gradeCnt;

    const pills = subjects.map(item => `
        <button class="pill ${String(item.id) === currentId ? 'active' : ''}" type="button" data-action="select-trend" data-subject="${esc(item.id)}">${esc(item.name)}</button>
    `).join('');

    const chartRoom = renderRankChart('班级排名趋势', `共 ${fmt(roomTotal, 0)} 人`, labels, roomRanks, roomTotal, '#4f5bd5');
    const chartSchool = renderRankChart('年级排名趋势', `共 ${fmt(schoolTotal, 0)} 人`, labels, schoolRanks, schoolTotal, '#d98a0b');

    const scoreHistory = m.history.slice()
        .sort((a, b) => Number(a.examTime || 0) - Number(b.examTime || 0))
        .slice(-10);
    const scoreTrend = renderScoreTrendChart(scoreHistory);

    const tableRows = labels.map((label, index) => {
        const roomRank = roomRanks[index];
        const schoolRank = schoolRanks[index];
        return `
            <tr>
                <td>${esc(label)}</td>
                <td>${roomRank !== null ? `#${fmt(roomRank, 0)}` : '—'}</td>
                <td>${schoolRank !== null ? `#${fmt(schoolRank, 0)}` : '—'}</td>
                <td>${fmt(roomTotal, 0)} / ${fmt(schoolTotal, 0)}</td>
            </tr>
        `;
    }).join('');

    return `
        <section class="section">
            <div class="section-head">
                <div><h2>排名趋势</h2><p class="sub">来自 roomSubjectRanking / schoolSubjectRanking，最近 10 次考试</p></div>
            </div>
            <div class="pill-group" style="margin-bottom:14px">${pills}</div>
            <div class="chart-grid">${chartRoom}${chartSchool}</div>
            <p class="legend-note">纵轴为名次，越靠上名次越好；部分科目只有 1 次可对比考试。</p>
        </section>
        ${scoreTrend}
        <section class="section">
            <div class="section-head"><div><h2>趋势明细</h2><p class="sub">班级 / 年级排名对照</p></div></div>
            <div class="table-wrap">
                <table class="data-table" style="min-width:720px">
                    <thead><tr><th>考试</th><th>班级排名</th><th>年级排名</th><th>人数（班 / 年）</th></tr></thead>
                    <tbody>${tableRows || '<tr><td colspan="4">暂无数据</td></tr>'}</tbody>
                </table>
            </div>
        </section>
    `;
}

function niceAxisStep(range, targetTicks = 3) {
    const raw = Math.max(range, 0.0001) / Math.max(1, targetTicks);
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const norm = raw / mag;
    const step = norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
    return step * mag;
}

function scoreAxisBounds(percents) {
    const values = percents.filter(value => value !== null && Number.isFinite(value));
    if (!values.length) return { min: 0, max: 100, ticks: [0, 50, 100], focused: false };
    const lo = Math.min(...values);
    const hi = Math.max(...values);
    const span = hi - lo;
    if (span >= 24) return { min: 0, max: 100, ticks: [0, 50, 100], focused: false };
    const pad = Math.max(1, span * 0.35);
    let min = Math.max(0, Math.floor(lo - pad));
    let max = Math.min(100, Math.ceil(hi + pad));
    const minRange = 4;
    if (max - min < minRange) {
        const grow = Math.ceil((minRange - (max - min)) / 2);
        min = Math.max(0, min - grow);
        max = Math.min(100, max + grow);
        if (max - min < minRange) {
            if (max === 100) min = Math.max(0, 100 - minRange);
            else if (min === 0) max = Math.min(100, minRange);
        }
    }
    const step = niceAxisStep(max - min, 3);
    const ticks = [];
    for (let tick = Math.ceil(min / step - 1e-9) * step; tick <= max + 1e-9; tick += step) {
        ticks.push(Math.round(tick * 100) / 100);
    }
    if (!ticks.length) ticks.push(min, max);
    return { min, max, ticks, focused: true };
}

function scoreTrendXLabel(point, baseLabel, duplicate) {
    if (!duplicate) return baseLabel;
    const match = String(point.examTimeStr || '').match(/(\d{1,2})月(\d{1,2})日/);
    if (!match) return baseLabel;
    const date = `${match[1].padStart(2, '0')}-${match[2].padStart(2, '0')}`;
    const trimmed = baseLabel.replace(/^\d{2}-\d{2}[上下]?/, '').replace(/^[-–—\s]+/, '');
    return `${trimmed || baseLabel} ${date}`;
}

function renderScoreTrendChart(items) {
    const points = items.map(item => {
        const score = num(item.value);
        const full = num(item.subjectScore);
        const percent = (score !== null && full) ? clamp((score / full) * 100, 0, 100) : null;
        return {
            examId: String(item.examId || ''),
            name: item.name || item.examId || '考试',
            examTimeStr: item.examTimeStr || '',
            score,
            full,
            percent,
            active: String(item.examId) === String(state.currentExamId),
        };
    });
    if (!points.length) return '';
    const axis = scoreAxisBounds(points.map(point => point.percent));
    const baseLabels = points.map(point => shortExamLabel(point.name));
    const labelCounts = new Map();
    baseLabels.forEach(label => labelCounts.set(label, (labelCounts.get(label) || 0) + 1));
    const xLabels = points.map((point, index) => scoreTrendXLabel(point, baseLabels[index], labelCounts.get(baseLabels[index]) > 1));

    const svgFor = compact => {
        const W = compact ? 260 : 720;
        const H = compact ? 214 : 250;
        const padL = compact ? 48 : 62;
        const padR = compact ? 11 : 18;
        const padT = compact ? 22 : 26;
        const padB = compact ? 74 : 72;
        const plotW = W - padL - padR;
        const plotH = H - padT - padB;
        const baseY = padT + plotH;
        const x = index => points.length === 1 ? padL + plotW / 2 : padL + (index * plotW / (points.length - 1));
        const y = percent => padT + ((axis.max - clamp(percent, axis.min, axis.max)) / (axis.max - axis.min)) * plotH;
        const gradientId = compact ? 'scoreTrendFillCompact' : 'scoreTrendFillDesktop';
        let svg = `<defs><linearGradient id="${gradientId}" x1="0" y1="0" x2="0" y2="1">`
            + '<stop offset="0%" stop-color="#4f5bd5" stop-opacity="0.20"/>'
            + '<stop offset="100%" stop-color="#4f5bd5" stop-opacity="0.01"/>'
            + '</linearGradient></defs>';

        axis.ticks.forEach((tick, tickIndex) => {
            const ty = y(tick);
            svg += `<line x1="${padL}" y1="${ty.toFixed(1)}" x2="${W - padR}" y2="${ty.toFixed(1)}" stroke="#e7eaf3" stroke-width="1" stroke-dasharray="${tickIndex === 0 ? '0' : '4 5'}"/>`;
            svg += `<text x="${padL - 7}" y="${(ty + 3).toFixed(1)}" text-anchor="end" font-size="9.5" fill="#667085">${fmt(tick, 1)}%</text>`;
        });

        const valid = points.map((point, index) => ({ point, index })).filter(item => item.point.percent !== null);
        if (valid.length) {
            const coords = valid.map(({ point, index }) => `${x(index).toFixed(1)},${y(point.percent).toFixed(1)}`);
            const linePath = coords.map((coord, index) => `${index ? 'L' : 'M'}${coord}`).join(' ');
            if (valid.length > 1) {
                const areaPath = `M${coords[0]} ${coords.slice(1).map(coord => `L${coord}`).join(' ')} `
                    + `L${x(valid[valid.length - 1].index).toFixed(1)},${baseY.toFixed(1)} `
                    + `L${x(valid[0].index).toFixed(1)},${baseY.toFixed(1)} Z`;
                svg += `<path d="${areaPath}" fill="url(#${gradientId})"/>`;
            }
            svg += `<path class="score-trend-line" d="${linePath}" fill="none" stroke="#4f5bd5" stroke-width="${compact ? 2.2 : 2.4}" stroke-linecap="round" stroke-linejoin="round"/>`;
        }

        points.forEach((point, index) => {
            if (point.percent === null) return;
            const cx = x(index);
            const cy = y(point.percent);
            const tip = `${point.name}：${fmt(point.score, 1)}/${fmt(point.full, 0)}（得分率 ${pct(point.percent)}）`;
            const showLabel = points.length <= 6 || index === points.length - 1;
            const labelY = Math.max(compact ? 11 : 12, cy - (compact ? 13 : 14));
            svg += `<g class="chart-point ${point.active ? 'active' : ''}" data-chart-tip="${esc(tip)}" tabindex="0" role="button" aria-label="${esc(tip)}">`;
            svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${compact ? 11 : 13}" fill="transparent"/>`;
            svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${point.active ? 4.6 : 3.8}" fill="#fff" stroke="#4f5bd5" stroke-width="2.2"/>`;
            if (point.active) {
                svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${compact ? 8 : 9}" fill="none" stroke="#4f5bd5" stroke-opacity="0.25" stroke-width="4"/>`;
            }
            if (showLabel) {
                svg += `<text x="${cx.toFixed(1)}" y="${labelY.toFixed(1)}" text-anchor="middle" font-size="${compact ? 10.5 : 9.5}" font-weight="600" fill="#3c4660" stroke="#fcfcff" stroke-width="3" stroke-linejoin="round" paint-order="stroke" pointer-events="none">${fmt(point.score, 1)}</text>`;
            }
            svg += `<title>${esc(tip)}</title></g>`;
        });

        const rotate = compact ? -50 : -40;
        const labelTy = baseY + (compact ? 15 : 16);
        points.forEach((point, index) => {
            const tx = x(index);
            svg += `<text x="${tx.toFixed(1)}" y="${labelTy.toFixed(1)}" transform="rotate(${rotate} ${tx.toFixed(1)} ${labelTy.toFixed(1)})" text-anchor="end" font-size="9.5" fill="#667085"><title>${esc(point.name)}${point.examTimeStr ? `（${esc(point.examTimeStr)}）` : ''}</title>${esc(xLabels[index])}</text>`;
        });

        return `<svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="总分走势">${svg}</svg>`;
    };

    const axisText = axis.focused
        ? `纵轴聚焦 ${fmt(axis.min, 1)}%–${fmt(axis.max, 1)}%，不同考试满分可能不同`
        : '不同考试满分可能不同';
    const initialReadout = `纵轴为得分率 ${fmt(axis.min, 1)}%–${fmt(axis.max, 1)}% · 点击数据点查看考试总分`;
    return `
        <section class="section">
            <div class="section-head"><div><h2>总分走势</h2><p class="sub">最近 ${points.length} 次考试，按得分率绘制折线，点标签为总分</p></div></div>
            <div class="chart-card">
                <h3>总分与得分率<span>${esc(axisText)}</span></h3>
                <div class="chart-scroll chart-fit score-trend-desktop">${svgFor(false)}</div>
                <div class="chart-scroll chart-fit score-trend-compact">${svgFor(true)}</div>
                <div class="chart-readout" aria-live="polite">${esc(initialReadout)}</div>
            </div>
        </section>
    `;
}

function renderRankChart(title, subtitle, labels, ranks, totalCnt, color) {
    const valid = ranks.filter(value => num(value) !== null);
    if (!labels.length || !valid.length) {
        return `<div class="chart-card"><h3>${esc(title)}<span>${esc(subtitle)}</span></h3><div class="chart-empty">暂无排名趋势</div></div>`;
    }
    const W = 720;
    const H = 250;
    const padL = 68;
    const padR = 18;
    const padT = 22;
    const padB = 74;
    const plotW = W - padL - padR;
    const plotH = H - padT - padB;
    const maxRank = Math.max(...valid, 1);
    const yMax = Math.max(3, maxRank);
    const x = index => labels.length === 1 ? padL + plotW / 2 : padL + (index * plotW / (labels.length - 1));
    const y = rank => padT + ((Math.min(rank, yMax) - 1) / (yMax - 1)) * plotH;
    const ticks = [...new Set([1, Math.max(1, Math.round(yMax / 2)), yMax])];

    let svg = `<rect x="0" y="0" width="${W}" height="${H}" fill="none"/>`;
    for (const tick of ticks) {
        const ty = y(tick);
        svg += `<line x1="${padL}" y1="${ty}" x2="${W - padR}" y2="${ty}" stroke="#e7eaf3" stroke-width="1" stroke-dasharray="${tick === 1 ? '0' : '4 5'}"/>`;
        svg += `<text x="${padL - 9}" y="${ty + 3}" text-anchor="end" font-size="9.5" fill="#667085">#${tick}</text>`;
    }

    let path = '';
    let started = false;
    ranks.forEach((value, index) => {
        const rank = num(value);
        if (rank === null) {
            started = false;
            return;
        }
        path += `${started ? 'L' : 'M'}${x(index).toFixed(1)},${y(rank).toFixed(1)} `;
        started = true;
    });
    if (path) {
        svg += `<path d="${path}" fill="none" stroke="${color}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>`;
    }

    ranks.forEach((value, index) => {
        const rank = num(value);
        if (rank === null) return;
        const cx = x(index);
        const cy = y(rank);
        const tip = `${labels[index]}：第 ${fmt(rank, 0)} 名`;
        svg += `<g class="chart-point ${index === ranks.length - 1 ? 'active' : ''}" data-chart-tip="${esc(tip)}" tabindex="0" role="button" aria-label="${esc(tip)}">`;
        svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="13" fill="transparent"/>`;
        svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="4" fill="#fff" stroke="${color}" stroke-width="2"/>`;
        if (index === ranks.length - 1) {
            svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="8" fill="none" stroke="${color}" stroke-opacity="0.25" stroke-width="4"/>`;
        }
        svg += `<title>${esc(tip)}</title></g>`;
    });

    labels.forEach((label, index) => {
        const tx = x(index);
        const ty = H - padB + 16;
        svg += `<text x="${tx.toFixed(1)}" y="${ty}" transform="rotate(-40 ${tx.toFixed(1)} ${ty})" text-anchor="end" font-size="9.5" fill="#667085"><title>${esc(label)}</title>${esc(shortExamLabel(label))}</text>`;
    });

    if (labels.length === 1) {
        svg += `<text x="${padL + plotW / 2}" y="${padT + 14}" text-anchor="middle" font-size="9.5" fill="#667085">仅 1 次考试记录</text>`;
    }

    return `<div class="chart-card"><h3>${esc(title)}<span>${esc(subtitle)}</span></h3><div class="chart-scroll"><svg class="chart-svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(title)}">${svg}</svg></div><div class="chart-readout" aria-live="polite">点击数据点查看考试名次</div></div>`;
}

/* ---------------- 成绩分布 ---------------- */

function renderDistributionTab() {
    if (!state.analysis && !state.analysisLoading && !state.analysisError) {
        ensureAnalysis();
    }
    if (state.analysisLoading && !state.analysis) {
        return loadingBlock('正在读取班级与年级分数分布…');
    }
    if (state.analysisError && !state.analysis) {
        return errorBlock(state.analysisError, 'retry-analysis');
    }
    if (!state.analysis) return loadingBlock();

    const m = state.model;
    const subjects = m.subjects;
    if (!subjects.length) return '<div class="empty-state">没有科目数据</div>';
    if (!state.distSubject || !subjects.some(item => String(item.id) === String(state.distSubject))) {
        state.distSubject = String(subjects[0].id);
    }
    const id = String(state.distSubject);
    const subject = subjects.find(item => String(item.id) === id);
    const item = state.analysis.distribution[id] || {};
    const room = payload(item.room);
    const school = payload(item.school);

    const pills = subjects.map(subjectItem => `
        <button class="pill ${String(subjectItem.id) === id ? 'active' : ''}" type="button" data-action="select-dist" data-subject="${esc(subjectItem.id)}">${esc(subjectItem.name)}</button>
    `).join('');

    return `
        <section class="section">
            <div class="section-head">
                <div><h2>成绩分布</h2><p class="sub">本班与本年级各分数段人数，来自 resultDistribution</p></div>
            </div>
            <div class="pill-group" style="margin-bottom:14px">${pills}</div>
            <div class="dist-grid">
                ${renderDistPanel('班级分布', room, subject.score, subject.classCnt, '班')}
                ${renderDistPanel('年级分布', school, subject.score, subject.gradeCnt, '年')}
            </div>
            <p class="legend-note">分数段通常为左闭右开，最后一档包含上限；高亮行为我的得分所在分数段；0 人的连续分段合并为一行“无人”。</p>
        </section>
    `;
}

function parseBin(name) {
    const match = String(name || '').match(/^\s*([\d.]+)\s*[-~]\s*([\d.]+)\s*$/);
    if (!match) return null;
    return [Number(match[1]), Number(match[2])];
}

function binRangeLabel(names, start, end) {
    const first = parseBin(names[start]);
    const last = parseBin(names[end]);
    if (first && last) return `${fmt(first[0])}–${fmt(last[1])} 分`;
    return names.slice(start, end + 1).join('、');
}

function binIndexForScore(names, score) {
    const value = num(score);
    if (value === null) return -1;
    for (let index = 0; index < names.length; index += 1) {
        const bin = parseBin(names[index]);
        if (!bin) continue;
        const [low, high] = bin;
        const last = index === names.length - 1;
        if (value >= low && (last ? value <= high : value < high)) return index;
    }
    return -1;
}

function renderDistPanel(title, data, myScore, totalFallback, scope) {
    if (!data || !Array.isArray(data.countList) || !Array.isArray(data.nameList) || !data.countList.length) {
        return `<div class="dist-panel"><div class="dist-panel-head"><h3>${esc(title)}</h3><span>${scope}分数段</span></div><div class="empty-state">暂无分布数据</div></div>`;
    }
    const names = data.nameList;
    const counts = data.countList.map(value => num(value) || 0);
    const total = counts.reduce((sum, value) => sum + value, 0) || num(totalFallback) || 0;
    const max = Math.max(...counts, 1);
    const mine = binIndexForScore(names, myScore);
    const rows = [];
    const zeroRow = (start, end) => `<div class="dist-zero"><span>${esc(binRangeLabel(names, start, end))}</span><em>无人</em></div>`;
    let index = 0;
    while (index < counts.length) {
        const count = counts[index];
        if (count === 0 && index !== mine) {
            let end = index;
            while (end + 1 < counts.length && counts[end + 1] === 0 && end + 1 !== mine) end += 1;
            rows.push(zeroRow(index, end));
            index = end + 1;
            continue;
        }
        const percent = total ? (count / total) * 100 : 0;
        rows.push(`
            <div class="dist-row ${index === mine ? 'me' : ''}">
                <span class="dist-label">${esc(names[index])}${index === mine ? '<span class="dist-mine">我</span>' : ''}</span>
                <span class="dist-track"><i style="width:${clamp((count / max) * 100, 0, 100)}%"></i></span>
                <span class="dist-count">${count}</span>
                <span class="dist-pct">${pct(percent, 1)}</span>
            </div>
        `);
        index += 1;
    }
    return `
        <div class="dist-panel">
            <div class="dist-panel-head"><h3>${esc(title)}</h3><span>共 ${fmt(total, 0)} 人 · ${scope}分数段</span></div>
            <div class="dist-rows">${rows.join('')}</div>
        </div>
    `;
}

/* ---------------- 单科详情 ---------------- */

async function openSubjectDetail(subjectId) {
    const m = state.model;
    const subject = String(subjectId) === '0' ? m.total : m.subjects.find(item => String(item.id) === String(subjectId));
    if (!subject) return;
    const title = `${subject.name} · 单科详情`;
    openModal(title, loadingBlock('正在读取单科排名与分布…'));
    const cacheKey = `${state.currentExamId}:${subjectId}`;
    try {
        let data = state.subjectDetailCache[cacheKey];
        if (!data) {
            data = await api(`/api/subject?examId=${encodeURIComponent(state.currentExamId)}&subjectId=${encodeURIComponent(subjectId)}`);
            state.subjectDetailCache[cacheKey] = data;
        }
        const body = data.data || {};
        const room = payload(body.roomRank);
        const school = payload(body.schoolRank);
        const roomDist = payload(body.distributionRoom);
        const schoolDist = payload(body.distributionSchool);
        const html = `
            <div class="detail-summary">
                <span class="detail-chip">我的得分 <b>${fmt(subject.score)} / ${fmt(subject.full)}</b></span>
                <span class="detail-chip">班级排名 <b>${subject.classRank !== null ? `#${fmt(subject.classRank, 0)}` : '—'}</b></span>
                <span class="detail-chip">年级排名 <b>${subject.gradeRank !== null ? `#${fmt(subject.gradeRank, 0)}` : '—'}</b></span>
                <span class="detail-chip">班均 <b>${fmt(subject.classAvg)}</b></span>
                <span class="detail-chip">年均 <b>${fmt(subject.gradeAvg)}</b></span>
            </div>
            <div class="rank-board" style="margin-bottom:14px">
                ${renderRankPanel('班级排名', room, subject.classCnt, subject.classRank, '班级')}
                ${renderRankPanel('年级排名', school, subject.gradeCnt, subject.gradeRank, '年级')}
            </div>
            ${roomDist || schoolDist ? `
                <div class="dist-grid">
                    ${renderDistPanel('班级分布', roomDist, subject.score, subject.classCnt, '班')}
                    ${renderDistPanel('年级分布', schoolDist, subject.score, subject.gradeCnt, '年')}
                </div>
            ` : ''}
        `;
        openModal(title, html, { wide: true });
    } catch (err) {
        openModal(title, errorBlock(err.message || '读取单科详情失败'));
    }
}

/* ---------------- 接口数据 ---------------- */

function renderRawTab() {
    const meta = state.overview ? state.overview.meta : [];
    const cards = meta.map(item => `
        <div class="api-card">
            <span class="api-dot ${item.ok ? '' : 'fail'}"></span>
            <span class="api-name"><b>${esc(apiLabel(item.key))}</b><span>${esc(item.method)} ${esc(item.path)}</span></span>
            <span class="api-meta">${item.ok ? `${fmt(item.ms, 0)}ms · ${fmtBytes(item.bytes)}` : esc(item.error || '失败')}</span>
            <button class="mini-btn" type="button" data-action="view-raw" data-key="${esc(item.key)}">查看</button>
        </div>
    `).join('');

    let exportBox = '';
    if (state.exportLoading) {
        exportBox = `
            <div class="export-box">
                <div class="export-text"><b>正在抓取全部接口数据…</b><span>首次抓取约需 10–30 秒，请保持页面打开。</span></div>
                <div class="export-actions"><button class="solid-btn" type="button" disabled><i class="spinner"></i>抓取中…</button></div>
            </div>
        `;
    } else if (state.exportData) {
        const summary = state.exportData.summary || {};
        exportBox = `
            <div class="export-box">
                <div class="export-text"><b>完整数据已抓取</b><span>${fmt(summary.endpointCount, 0)} 个接口 · 约 ${fmtBytes(summary.bytes)} · ${esc(state.exportData.generatedAt || '')}</span></div>
                <div class="export-actions">
                    <button class="ghost-btn" type="button" data-action="view-export">查看汇总</button>
                    <button class="solid-btn" type="button" data-action="download-export">下载 JSON</button>
                </div>
            </div>
        `;
    } else {
        exportBox = `
            <div class="export-box">
                <div class="export-text"><b>需要全部原始数据？</b><span>抓取本页所有报告接口并打包为 JSON。</span></div>
                <div class="export-actions"><button class="solid-btn" type="button" data-action="export-all">抓取全部接口数据</button></div>
            </div>
        `;
    }

    return `
        <section class="section">
            <div class="section-head">
                <div><h2>接口数据</h2><p class="sub">本次页面实际调用的报告接口与原始返回，账号密码不会出现在导出文件中。</p></div>
            </div>
            <div class="api-grid">${cards || '<div class="empty-state">暂无接口记录</div>'}</div>
            ${state.exportError ? errorBlock(state.exportError, 'export-all', '重试抓取') : ''}
            ${exportBox}
            ${renderAllEndpoints()}
            <p class="legend-note">接口清单：getSubjects、getReportSubMI4、getReportSubMI41、getReportInfo、resultStudent、proSubject、roomReduce、schoolReduce、getRoomRank、getSchoolRank、roomSubjectRanking、schoolSubjectRanking、resultDistribution、getPrecedemmentReportStudent、getRecentReport、getStudentPay、getPaidReportOrder、getStudentPayCount。</p>
        </section>
    `;
}

function renderAllEndpoints() {
    if (!state.exportData || !state.exportData.endpoints) return '';
    const entries = Object.entries(state.exportData.endpoints);
    if (!entries.length) return '';
    const cards = entries.map(([key, item]) => {
        const request = item.request || {};
        const response = item.response;
        const ok = response !== undefined && response !== null;
        let bytes = 0;
        try {
            bytes = new TextEncoder().encode(JSON.stringify(response === undefined ? '' : response)).length;
        } catch {
            bytes = 0;
        }
        const label = apiLabel(key);
        const search = `${label} ${key} ${request.path || ''} ${request.method || ''}`.toLowerCase();
        return `
            <div class="api-card" data-api-card data-search="${esc(search)}">
                <span class="api-dot ${ok ? '' : 'fail'}"></span>
                <span class="api-name"><b>${esc(label)}</b><span>${esc(request.method || '')} ${esc(request.path || key)}</span></span>
                <span class="api-meta">${ok ? fmtBytes(bytes) : '无数据'}</span>
                <button class="mini-btn" type="button" data-action="view-raw" data-key="${esc(key)}">查看</button>
            </div>
        `;
    }).join('');
    return `
        <details class="api-all" open>
            <summary>全部 ${entries.length} 个接口 <span>按名称或路径筛选，查看原始 JSON</span></summary>
            <div class="api-filter-row">
                <input class="api-filter" type="search" placeholder="筛选接口名或路径，例如 getRoomRank" data-filter="api" autocomplete="off">
                <span class="api-filter-count"></span>
            </div>
            <div class="api-grid api-grid-all">${cards}</div>
            <p class="legend-note">此列表由「抓取全部接口数据」生成，包含单科排名、排名趋势、成绩分布、单科详情与付费查询等原始返回。</p>
        </details>
    `;
}

function subjectNameById(id) {
    if (!state.model || !Array.isArray(state.model.subjects)) return '';
    const subject = state.model.subjects.find(item => String(item.id) === String(id));
    return subject ? subject.name : '';
}

function subjectSuffix(id) {
    const name = subjectNameById(id);
    return name ? ` · ${name}` : ` ${id}`;
}

function apiLabel(key) {
    if (API_LABELS[key]) return API_LABELS[key];
    let match = String(key).match(/^roomRank_(\d+)$/);
    if (match) return Number(match[1]) === 0 ? '班级总分排名' : `班级单科排名${subjectSuffix(match[1])}`;
    match = String(key).match(/^schoolRank_(\d+)$/);
    if (match) return Number(match[1]) === 0 ? '年级总分排名' : `年级单科排名${subjectSuffix(match[1])}`;
    match = String(key).match(/^roomTrend_(\d+)$/);
    if (match) return Number(match[1]) === 0 ? '班级总分排名趋势' : `班级排名趋势${subjectSuffix(match[1])}`;
    match = String(key).match(/^schoolTrend_(\d+)$/);
    if (match) return Number(match[1]) === 0 ? '年级总分排名趋势' : `年级排名趋势${subjectSuffix(match[1])}`;
    match = String(key).match(/^distribution_(\d+)_(room|school)$/);
    if (match) return `${match[2] === 'room' ? '班级' : '年级'}分布${subjectSuffix(match[1])}`;
    return key;
}

function viewRaw(key) {
    let data = state.overview && state.overview.data ? state.overview.data[key] : null;
    if (data === undefined && state.exportData && state.exportData.endpoints && state.exportData.endpoints[key]) {
        data = state.exportData.endpoints[key].response;
    }
    if (data === undefined || data === null) {
        showToast('这份数据还没有加载', 'error');
        return;
    }
    openJsonModal(apiLabel(key), data);
}

async function runExport() {
    if (state.exportLoading) return;
    const epoch = state.epoch;
    const examId = String(state.currentExamId);
    state.exportLoading = true;
    state.exportError = null;
    renderTabContent();
    try {
        const data = await api(`/api/export?examId=${encodeURIComponent(examId)}`);
        if (epoch !== state.epoch) return;
        state.exportData = data;
        showToast('全部接口数据已抓取');
    } catch (err) {
        if (epoch !== state.epoch) return;
        state.exportError = err.message || '导出数据失败';
        showToast(state.exportError, 'error');
    } finally {
        if (epoch !== state.epoch) return;
        state.exportLoading = false;
        renderTabContent();
    }
}

function downloadExport() {
    if (!state.exportData) return;
    const name = state.exportData.examName || state.currentExamId || 'duo-report';
    const filename = `多分宝-${name}-${state.currentExamId}.json`.replace(/[\\/:*?"<>|]/g, '-');
    const text = JSON.stringify(state.exportData, null, 2);
    if (window.DuoAndroid && typeof window.DuoAndroid.saveJson === 'function') {
        window.DuoAndroid.saveJson(filename, text);
        return;
    }
    const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 3000);
}

/* ---------------- 模态框 ---------------- */

function openModal(title, html, options = {}) {
    modalReturnFocus = document.activeElement;
    modalLocked = Boolean(options.locked);
    $('#modalTitle').textContent = title;
    $('#modalBody').innerHTML = html;
    $('#modal').classList.remove('hidden');
    $('#modal').classList.toggle('locked', modalLocked);
    $('#modalClose').classList.toggle('hidden', modalLocked);
    document.body.style.overflow = 'hidden';
    if (options.wide) $('#modal .modal-card').style.width = 'min(1120px, 100%)';
    else if (options.compact) $('#modal .modal-card').style.width = 'min(620px, 100%)';
    else $('#modal .modal-card').style.width = '';
    setTimeout(() => {
        const target = modalLocked
            ? ($('#modalBody [data-autofocus]') || $('#modalBody button'))
            : $('#modalClose');
        if (target) target.focus();
    }, 0);
}

function closeModal(force = false) {
    const modal = $('#modal');
    if (modal.classList.contains('hidden')) return;
    if (modalLocked && !force) return;
    modal.classList.add('hidden');
    modal.classList.remove('locked');
    $('#modalClose').classList.remove('hidden');
    modalLocked = false;
    $('#modalBody').innerHTML = '';
    document.body.style.overflow = '';
    state.modalJson = null;
    if (modalReturnFocus && document.contains(modalReturnFocus)) {
        modalReturnFocus.focus();
    }
    modalReturnFocus = null;
}

function disclaimerAccepted() {
    try {
        return localStorage.getItem(DISCLAIMER_KEY) === DISCLAIMER_VERSION;
    } catch {
        return false;
    }
}

function renderDisclaimerHtml(requireConsent) {
    const items = DISCLAIMER_ITEMS.map(item => `<li>${item}</li>`).join('');
    const action = requireConsent
        ? `<p class="disclaimer-note">点击下方按钮即表示你已阅读、理解并同意以上内容。</p>
           <div class="disclaimer-actions"><button class="primary-btn disclaimer-agree" type="button" data-action="accept-disclaimer" data-autofocus>我已阅读并同意</button></div>`
        : `<div class="disclaimer-actions"><button class="mini-btn" type="button" data-action="close-disclaimer">关闭</button></div>`;
    return `<div class="disclaimer-body">
        <p class="disclaimer-lead">欢迎使用多分宝破解（duo-web），请先阅读以下内容：</p>
        <ul>${items}</ul>
        ${action}
    </div>`;
}

function showDisclaimer(requireConsent) {
    openModal('免责声明与使用须知', renderDisclaimerHtml(requireConsent), {
        locked: requireConsent,
        compact: true,
    });
}

function maybeShowDisclaimer() {
    if (!disclaimerAccepted()) showDisclaimer(true);
}

function acceptDisclaimer() {
    try {
        localStorage.setItem(DISCLAIMER_KEY, DISCLAIMER_VERSION);
    } catch {
        // 隐私模式下无法持久化时，本次会话仍然可以继续使用
    }
    closeModal(true);
    const input = $('#loginName');
    if (input && !input.value && !$('#loginView').classList.contains('hidden')) input.focus();
}

function openJsonModal(title, data) {
    state.modalJson = data;
    openModal(title, `
        <div class="modal-actions"><button class="mini-btn" type="button" data-action="copy-modal-json">复制 JSON</button></div>
        <pre class="json-view">${esc(JSON.stringify(data, null, 2))}</pre>
    `, { wide: true });
}

async function copyModalJson() {
    if (state.modalJson === null) return;
    try {
        await navigator.clipboard.writeText(JSON.stringify(state.modalJson, null, 2));
        showToast('已复制到剪贴板');
    } catch {
        showToast('复制失败，请手动选择文本', 'error');
    }
}

function handleModalClick(event) {
    const button = event.target.closest('[data-action]');
    if (!button) return;
    if (button.dataset.action === 'copy-modal-json') copyModalJson();
    else if (button.dataset.action === 'accept-disclaimer') acceptDisclaimer();
    else if (button.dataset.action === 'close-disclaimer') closeModal();
}

/* ---------------- 交互 ---------------- */

function showChartTip(point) {
    const card = point.closest('.chart-card');
    if (!card) return;
    const readout = card.querySelector('.chart-readout');
    if (!readout) return;
    readout.textContent = point.getAttribute('data-chart-tip') || '';
    readout.classList.add('active');
    const previous = card.querySelector('.chart-point.selected');
    if (previous && previous !== point) previous.classList.remove('selected');
    point.classList.add('selected');
}

function handleContentClick(event) {
    const point = event.target.closest('[data-chart-tip]');
    if (point) {
        showChartTip(point);
        return;
    }
    const actionElement = event.target.closest('[data-action]');
    if (!actionElement) return;
    const action = actionElement.dataset.action;
    if (action === 'subject-detail') {
        event.preventDefault();
        openSubjectDetail(actionElement.dataset.subject);
    } else if (action === 'switch-exam') {
        event.preventDefault();
        const examId = actionElement.dataset.exam;
        if (examId && examId !== state.currentExamId) {
            state.currentExamId = examId;
            resetLazyData();
            persistSelection();
            renderExamSelect();
            loadOverview(true);
        }
    } else if (action === 'select-trend') {
        state.trendSubject = actionElement.dataset.subject;
        renderTabContent();
    } else if (action === 'select-dist') {
        state.distSubject = actionElement.dataset.subject;
        renderTabContent();
    } else if (action === 'retry-analysis') {
        state.analysisError = null;
        state.analysis = null;
        ensureAnalysis();
    } else if (action === 'view-raw') {
        viewRaw(actionElement.dataset.key);
    } else if (action === 'export-all') {
        runExport();
    } else if (action === 'download-export') {
        downloadExport();
    } else if (action === 'view-export') {
        if (state.exportData) openJsonModal('完整接口数据汇总', state.exportData);
    } else if (action === 'retry-overview') {
        loadOverview(true);
    }
}

function handleContentChange(event) {
    const input = event.target.closest('[data-filter="api"]');
    if (!input) return;
    const query = input.value.trim().toLowerCase();
    const panel = input.closest('.api-all');
    if (!panel) return;
    const cards = $$('[data-api-card]', panel);
    let shown = 0;
    for (const card of cards) {
        const match = !query || String(card.dataset.search || '').includes(query);
        card.classList.toggle('hidden', !match);
        if (match) shown += 1;
    }
    const count = $('.api-filter-count', panel);
    if (count) count.textContent = query ? `匹配 ${shown} 个` : `共 ${cards.length} 个`;
}

/* ---------------- Toast ---------------- */

let toastTimer = null;

function showToast(message, type = '') {
    const toast = $('#toast');
    toast.textContent = message;
    toast.className = `toast ${type === 'error' ? 'error' : ''}`;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.className = 'toast hidden';
    }, 3200);
}

/* ---------------- Android 返回键 ---------------- */

window.__duoBack = function () {
    const modal = $('#modal');
    if (modal && !modal.classList.contains('hidden')) {
        if (!modalLocked) closeModal();
        return true;
    }
    return false;
};

/* ---------------- 启动 ---------------- */

document.addEventListener('DOMContentLoaded', boot);

'use strict';

/**
 * 爱多分 · 多分宝学情分析面板（本地版）
 *
 * 家长账号登录 → 选择孩子 → 选择考试 → 汇总报告接口数据。
 * 默认只绑定 127.0.0.1；设置 HOST=0.0.0.0 可供同一局域网内的手机访问。
 * 账号密码不落盘，会话只保存在内存中。
 *
 * 运行：node server.js
 * 手机访问：start-phone.bat（等价于 set HOST=0.0.0.0 && node server.js）
 */

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { exec } = require('child_process');

const HOST = process.env.HOST || '127.0.0.1';
const PORT = Number(process.env.PORT || 8790);
const NO_OPEN = process.env.NO_OPEN === '1';
const APP_MODE = process.env.DUO_APP === '1';
const LOOPBACK_HOSTS = new Set(['127.0.0.1', 'localhost', '::1']);

const UPSTREAM = 'https://www.eiduo.com/StudentReport4M';
const PUBLIC_DIR = path.join(__dirname, 'public');
const MAX_BODY = 64 * 1024;
const SESSION_TTL = 12 * 60 * 60 * 1000;
const CACHE_TTL = 3 * 60 * 1000;
const CONCURRENCY = 6;
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

const MIME = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.ico': 'image/x-icon',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
};

/* ---------------- 基础工具 ---------------- */

function send(res, status, body, headers) {
    res.writeHead(status, {
        'X-Content-Type-Options': 'nosniff',
        ...headers,
    });
    res.end(body);
}

function sendJson(res, status, data) {
    send(res, status, JSON.stringify(data), {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
    });
}

function readBody(req) {
    return new Promise((resolve, reject) => {
        let size = 0;
        const chunks = [];
        req.on('data', chunk => {
            size += chunk.length;
            if (size > MAX_BODY) {
                reject(new Error('请求内容过大'));
                req.destroy();
                return;
            }
            chunks.push(chunk);
        });
        req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        req.on('error', reject);
    });
}

async function readJson(req) {
    const text = await readBody(req);
    if (!text) return {};
    try {
        return JSON.parse(text);
    } catch {
        throw new Error('请求格式不正确');
    }
}

function isLoopbackHost(host) {
    return LOOPBACK_HOSTS.has(String(host || '').toLowerCase());
}

function lanAccessUrls(port) {
    if (isLoopbackHost(HOST)) return [];
    const items = [];
    if (HOST !== '0.0.0.0' && HOST !== '::') {
        if (/^\d{1,3}(?:\.\d{1,3}){3}$/.test(HOST)) {
            items.push({ name: 'HOST', address: HOST, url: `http://${HOST}:${port}` });
        }
        return items;
    }
    const seen = new Set();
    for (const [name, list] of Object.entries(os.networkInterfaces())) {
        for (const addr of list || []) {
            const family = addr.family === 'IPv4' || addr.family === 4;
            if (!family || addr.internal || addr.address.startsWith('169.254.') || seen.has(addr.address)) continue;
            seen.add(addr.address);
            items.push({ name, address: addr.address, url: `http://${addr.address}:${port}` });
        }
    }
    const virtual = /vEthernet|virtual|vmware|hyper-?v|docker|wsl|tailscale|zerotier|vpn|tap|tun|myapps/i;
    const preferred = /wi-?fi|wlan|无线|ethernet|以太网|en0|en\d/i;
    const weight = item => virtual.test(item.name) ? 2 : (preferred.test(item.name) ? 0 : 1);
    items.sort((a, b) => weight(a) - weight(b));
    const realItems = items.filter(item => weight(item) < 2);
    return realItems.length ? realItems : items;
}

function requestHost(req) {
    let host = String(req.headers.host || '');
    if (host.startsWith('[')) {
        const end = host.indexOf(']');
        host = end > 0 ? host.slice(1, end) : host;
    } else {
        host = host.split(':')[0];
    }
    return host.toLowerCase();
}

function networkInfo(req) {
    const urls = lanAccessUrls(PORT);
    const host = requestHost(req);
    const localRequest = isLoopbackHost(host) || urls.some(item => item.address === host);
    return {
        enabled: !APP_MODE && !isLoopbackHost(HOST) && urls.length > 0,
        app: APP_MODE,
        host: HOST,
        port: PORT,
        localUrl: `http://127.0.0.1:${PORT}`,
        urls: localRequest ? urls : [],
        localRequest,
    };
}

function parseCookies(req) {
    const raw = req.headers.cookie || '';
    const out = {};
    for (const part of raw.split(';')) {
        const idx = part.indexOf('=');
        if (idx > 0) out[part.slice(0, idx).trim()] = part.slice(idx + 1).trim();
    }
    return out;
}

function validExamId(value) {
    const id = String(value || '').trim();
    if (!/^\d{4,12}$/.test(id)) throw new Error('考试编号不正确');
    return id;
}

function validSubjectId(value) {
    const id = String(value || '').trim();
    if (!/^\d{1,5}$/.test(id)) throw new Error('科目编号不正确');
    return id;
}

function validQIndex(value) {
    const id = String(value || '').trim();
    if (!/^\d{1,5}$/.test(id)) throw new Error('题号不正确');
    return id;
}

function keyOf(value) {
    return String(value);
}

/* ---------------- 会话 ---------------- */

const sessions = new Map();

function createSession(cookie, children) {
    const id = crypto.randomBytes(18).toString('hex');
    const session = {
        id,
        cookie,
        children,
        child: null,
        createdAt: Date.now(),
        lastUsed: Date.now(),
    };
    sessions.set(id, session);
    return session;
}

function getSession(req) {
    const sid = parseCookies(req).duo_session;
    if (!sid) return null;
    const session = sessions.get(sid);
    if (!session) return null;
    if (Date.now() - session.lastUsed > SESSION_TTL) {
        sessions.delete(sid);
        return null;
    }
    session.lastUsed = Date.now();
    return session;
}

function setSessionCookie(res, session) {
    res.setHeader('Set-Cookie', `duo_session=${session.id}; Path=/; HttpOnly; SameSite=Lax; Max-Age=43200`);
}

function clearSessionCookie(res) {
    res.setHeader('Set-Cookie', 'duo_session=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}

/* ---------------- 上游请求 ---------------- */

class AuthError extends Error {}

function extractCookies(upstreamRes) {
    const list = typeof upstreamRes.headers.getSetCookie === 'function'
        ? upstreamRes.headers.getSetCookie()
        : [];
    const raw = list.length ? list.join('\n') : (upstreamRes.headers.get('set-cookie') || '');
    return raw
        .split(/\n|,(?=\s*[^;,=]+=[^;,]+)/)
        .map(part => part.split(';')[0].trim())
        .filter(part => part.includes('='))
        .join('; ');
}

function looksLikeAuthError(data) {
    if (!data || typeof data !== 'object') return false;
    if (data.errorCode === '-403' || data.errorCode === '-401') return true;
    if (data.errorCode === '500001') return true;
    if (data.errorCode === '100001') return true;
    return false;
}

async function upstream(session, options) {
    const method = options.method || 'GET';
    const url = UPSTREAM + options.path;
    const headers = {
        'User-Agent': UA,
        Accept: 'application/json, text/plain, */*',
        Cookie: session.cookie,
        Referer: 'https://weixin.eiduo.com/',
    };
    if (method !== 'GET') {
        headers['Content-Type'] = 'application/x-www-form-urlencoded';
    }

    const started = Date.now();
    let res;
    try {
        res = await fetch(url, {
            method,
            headers,
            body: method === 'GET' ? undefined : (options.body || ''),
            redirect: 'manual',
            signal: AbortSignal.timeout(options.timeout || 25000),
        });
    } catch (err) {
        throw new Error(`连接爱多分失败：${err.message || err.name}`);
    }

    const text = await res.text();
    let data;
    try {
        data = text ? JSON.parse(text) : {};
    } catch {
        data = text;
    }

    const result = {
        method,
        path: options.path,
        body: options.body || '',
        status: res.status,
        ms: Date.now() - started,
        bytes: Buffer.byteLength(text),
        data,
    };

    if ([301, 302, 303, 307, 308].includes(res.status)) throw new AuthError('登录已过期，请重新登录');
    if (res.status === 401 || res.status === 403) throw new AuthError('登录已过期，请重新登录');
    if (looksLikeAuthError(data)) throw new AuthError('登录已过期，请重新登录');
    if (res.status >= 400) {
        throw new Error(`爱多分接口返回 HTTP ${res.status}`);
    }
    return result;
}

async function upstreamOk(session, options) {
    const r = await upstream(session, options);
    if (r.data && typeof r.data === 'object' && r.data.errorCode && r.data.errorCode !== '000000' && r.data.code !== 1) {
        throw new Error(r.data.errorInfo || '爱多分接口返回异常');
    }
    return r;
}

/* ---------------- 并发与缓存 ---------------- */

async function runPool(tasks, limit = CONCURRENCY) {
    const out = new Array(tasks.length);
    let cursor = 0;
    async function worker() {
        while (true) {
            const index = cursor++;
            if (index >= tasks.length) return;
            try {
                out[index] = await tasks[index]();
            } catch (err) {
                out[index] = { error: err };
            }
        }
    }
    const workers = Array.from({ length: Math.min(limit, tasks.length) }, worker);
    await Promise.all(workers);
    return out;
}

const cache = new Map();

function cacheGet(key) {
    const item = cache.get(key);
    if (!item) return null;
    if (Date.now() > item.expires) {
        cache.delete(key);
        return null;
    }
    return item.value;
}

function cacheSet(key, value, ttl = CACHE_TTL) {
    cache.set(key, { value, expires: Date.now() + ttl });
    return value;
}

async function cached(key, ttl, producer) {
    const hit = cacheGet(key);
    if (hit) return hit;
    const value = await producer();
    return cacheSet(key, value, ttl);
}

/* ---------------- 登录与孩子 ---------------- */

function loginErrorMessage(data) {
    if (!data) return '登录失败，请稍后重试';
    if (data.errorCode === '500004') return '账号不存在或密码错误';
    if (data.errorCode === '500003') return '该账号绑定了多个学生，暂不支持';
    if (data.errorInfo && data.errorInfo !== 'Access success') return data.errorInfo;
    return '登录失败，请检查账号和密码';
}

async function loginParent(loginName, password) {
    let res;
    try {
        res = await fetch(`${UPSTREAM}/login4Parent`, {
            method: 'POST',
            headers: {
                'User-Agent': UA,
                Accept: 'application/json, text/plain, */*',
                'Content-Type': 'application/x-www-form-urlencoded',
            },
            body: new URLSearchParams({ loginName, password }),
            redirect: 'manual',
            signal: AbortSignal.timeout(20000),
        });
    } catch (err) {
        throw new Error(`连接爱多分失败：${err.message || err.name}`);
    }

    const text = await res.text();
    let data;
    try {
        data = JSON.parse(text);
    } catch {
        throw new Error('爱多分登录返回异常，请稍后重试');
    }

    if (!data || data.errorCode !== '000000' || !data.result || !data.result.parent) {
        throw new Error(loginErrorMessage(data));
    }

    const cookie = extractCookies(res);
    if (!cookie) throw new Error('登录成功但未获取到会话，请稍后重试');
    return { data, cookie };
}

async function listChildren(session) {
    const r = await upstreamOk(session, { path: '/getChildren' });
    if (!r.data || r.data.errorCode !== '000000' || !Array.isArray(r.data.result)) {
        throw new Error((r.data && r.data.errorInfo) || '读取孩子列表失败');
    }
    return r.data.result;
}

async function changeChild(session, studentId) {
    const r = await upstream(session, {
        path: `/changeChild?studentId=${encodeURIComponent(studentId)}`,
    });
    if (r.data && typeof r.data === 'object' && r.data.errorCode && r.data.errorCode !== '000000') {
        throw new Error(r.data.errorInfo || '切换孩子失败');
    }
}

function pickDefaultChild(children) {
    return children.find(child => !child.graduate) || children[0] || null;
}

/* ---------------- 数据采集 ---------------- */

function makeCollector(session) {
    return async function collect(key, method, path, body) {
        const started = Date.now();
        try {
            const r = await upstream(session, { method, path, body });
            return {
                key,
                ok: true,
                method,
                path,
                body: body || '',
                status: r.status,
                ms: r.ms,
                bytes: r.bytes,
                data: r.data,
                error: null,
                startedAt: started,
            };
        } catch (err) {
            return {
                key,
                ok: false,
                method,
                path,
                body: body || '',
                status: 0,
                ms: Date.now() - started,
                bytes: 0,
                data: null,
                error: err instanceof AuthError ? '登录已过期，请重新登录' : (err.message || '请求失败'),
                auth: err instanceof AuthError,
            };
        }
    };
}

function pack(results) {
    const data = {};
    const meta = [];
    let authFailed = false;
    for (const r of results) {
        if (!r) continue;
        if (r.auth) authFailed = true;
        data[r.key] = r.data;
        meta.push({
            key: r.key,
            method: r.method,
            path: r.path,
            body: r.body,
            ok: r.ok,
            status: r.status,
            ms: r.ms,
            bytes: r.bytes,
            error: r.error,
        });
    }
    return { data, meta, authFailed };
}

function subjectIdsFrom(value) {
    const list = Array.isArray(value) ? value : [];
    const ids = [];
    for (const item of list) {
        const id = Number(item);
        if (Number.isFinite(id) && !ids.includes(id)) ids.push(id);
    }
    return ids;
}

async function fetchSubjects(session, examId) {
    const r = await upstreamOk(session, {
        path: `/eiduo/report/getSubjects?examId=${encodeURIComponent(examId)}`,
    });
    const subjects = (r.data && Array.isArray(r.data.subjects)) ? r.data.subjects : [];
    return { subjects, raw: r.data, meta: r };
}

async function buildOverview(session, examId) {
    const key = `${session.id}:${session.child.systemNo}:overview:${examId}`;
    return cached(key, CACHE_TTL, async () => {
        const sys = encodeURIComponent(session.child.systemNo);
        const collect = makeCollector(session);
        const calls = [
            ['subjects', 'GET', `/eiduo/report/getSubjects?examId=${examId}`],
            ['report', 'GET', `/eiduo/report/getReportSubMI4?systemNo=${sys}&examId=${examId}`],
            ['report41', 'GET', `/eiduo/report/getReportSubMI41?systemNo=${sys}&examId=${examId}`],
            ['reportInfo', 'GET', `/eiduo/report/getReportInfo?systemNo=${sys}&examId=${examId}`],
            ['resultStudent', 'GET', `/eiduo/report/resultStudent?systemNo=${sys}&examId=${examId}`],
            ['proSubject', 'GET', `/eiduo/report/proSubject?systemNo=${sys}&examId=${examId}`],
            ['roomReduce', 'POST', '/eiduo/report/roomReduce', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['schoolReduce', 'POST', '/eiduo/report/schoolReduce', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['roomRankTotal', 'POST', '/eiduo/report/getRoomRank', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['schoolRankTotal', 'POST', '/eiduo/report/getSchoolRank', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['roomTrendTotal', 'POST', '/eiduo/report/roomSubjectRanking', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['schoolTrendTotal', 'POST', '/eiduo/report/schoolSubjectRanking', `examId=${examId}&subjectId=0&systemNo=${sys}`],
            ['history', 'POST', '/eiduo/report/getPrecedemmentReportStudent', ''],
            ['recent', 'POST', '/eiduo/report/getRecentReport', ''],
            ['studentPay', 'GET', '/eiduo/timem/getStudentPay'],
        ];
        const results = await runPool(calls.map(args => () => collect(...args)), CONCURRENCY);
        const packed = pack(results);
        if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');
        const reportOk = packed.data.report && packed.data.report.code === 1 && packed.data.report.data;
        if (!reportOk) {
            const msg = (packed.data.report && packed.data.report.mes) || '读取考试成绩失败';
            throw new Error(msg);
        }
        return {
            examId,
            student: session.child,
            fetchedAt: new Date().toISOString(),
            data: packed.data,
            meta: packed.meta,
        };
    });
}

async function buildExams(session) {
    const key = `${session.id}:${session.child.systemNo}:exams`;
    return cached(key, 60 * 1000, async () => {
        const collect = makeCollector(session);
        const results = await runPool([
            () => collect('history', 'POST', '/eiduo/report/getPrecedemmentReportStudent', ''),
            () => collect('recent', 'POST', '/eiduo/report/getRecentReport', ''),
        ], 2);
        const packed = pack(results);
        if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');
        const history = (packed.data.history && Array.isArray(packed.data.history.data))
            ? packed.data.history.data.slice()
            : [];
        const recent = (packed.data.recent && packed.data.recent.data) ? packed.data.recent.data : null;
        const seen = new Set(history.map(item => keyOf(item.examId)));
        if (recent && recent.examId && !seen.has(keyOf(recent.examId))) {
            history.unshift({
                examId: recent.examId,
                examTime: recent.examTime,
                examTimeStr: recent.examTimeStr,
                name: recent.name,
                subjectScore: recent.result ? recent.result.reduce((sum, s) => sum + Number(s.subjectScore || 0), 0) : null,
                value: null,
                recentOnly: true,
            });
        }
        history.sort((a, b) => Number(b.examTime || 0) - Number(a.examTime || 0));
        const latestId = (recent && recent.examId) || (history[0] && history[0].examId) || null;
        return {
            exams: history,
            latestExamId: latestId ? keyOf(latestId) : null,
            recent,
            meta: packed.meta,
        };
    });
}

function subjectListForAnalysis(overview, examId) {
    const subjects = (overview.data.subjects && overview.data.subjects.subjects) || [];
    const ids = subjectIdsFrom(subjects.map(s => s.id));
    const reportRows = ((overview.data.report && overview.data.report.data && overview.data.report.data.result) || [])
        .map(item => Number(item.subjectId));
    for (const id of reportRows) {
        if (Number.isFinite(id) && !ids.includes(id)) ids.push(id);
    }
    return { subjects, ids };
}

async function buildAnalysis(session, examId) {
    const key = `${session.id}:${session.child.systemNo}:analysis:${examId}`;
    return cached(key, CACHE_TTL, async () => {
        const overview = await buildOverview(session, examId);
        const { subjects, ids } = subjectListForAnalysis(overview, examId);
        const sys = encodeURIComponent(session.child.systemNo);
        const collect = makeCollector(session);
        const tasks = [];

        const totalIds = [0, ...ids];
        for (const id of totalIds) {
            tasks.push(() => collect(`roomTrend_${id}`, 'POST', '/eiduo/report/roomSubjectRanking', `examId=${examId}&subjectId=${id}&systemNo=${sys}`));
            tasks.push(() => collect(`schoolTrend_${id}`, 'POST', '/eiduo/report/schoolSubjectRanking', `examId=${examId}&subjectId=${id}&systemNo=${sys}`));
        }
        for (const id of ids) {
            tasks.push(() => collect(`distribution_${id}_room`, 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${id}&systemNo=${sys}&type=2`));
            tasks.push(() => collect(`distribution_${id}_school`, 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${id}&systemNo=${sys}&type=1`));
        }

        const results = await runPool(tasks, CONCURRENCY);
        const packed = pack(results);
        if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');

        const roomTrend = {};
        const schoolTrend = {};
        const distribution = {};
        for (const id of totalIds) {
            roomTrend[id] = packed.data[`roomTrend_${id}`];
            schoolTrend[id] = packed.data[`schoolTrend_${id}`];
        }
        for (const id of ids) {
            distribution[id] = {
                room: packed.data[`distribution_${id}_room`],
                school: packed.data[`distribution_${id}_school`],
            };
        }

        return {
            examId,
            subjects,
            roomTrend,
            schoolTrend,
            distribution,
            meta: packed.meta,
        };
    });
}

async function buildQuestions(session, examId) {
    const key = `${session.id}:${session.child.systemNo}:questions:${examId}`;
    return cached(key, CACHE_TTL, async () => {
        const overview = await buildOverview(session, examId);
        const { subjects, ids } = subjectListForAnalysis(overview, examId);
        const sys = encodeURIComponent(session.child.systemNo);
        const collect = makeCollector(session);
        const tasks = ids.map(id => () => collect(`question_${id}`, 'GET', `/eiduo/report/getQuestion?systemNo=${sys}&examId=${examId}&subjectId=${id}`));
        const results = await runPool(tasks, CONCURRENCY);
        const packed = pack(results);
        if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');
        const questions = {};
        for (const id of ids) questions[id] = packed.data[`question_${id}`];
        return { examId, subjects, questions, meta: packed.meta };
    });
}

async function buildPapers(session, examId) {
    const overview = await buildOverview(session, examId);
    const { ids } = subjectListForAnalysis(overview, examId);
    const collect = makeCollector(session);
    const results = await runPool(ids.map(id => () => collect(`paper_${id}`, 'GET', `/eiduo/report/getPaper?examId=${examId}&subjectId=${id}`)), CONCURRENCY);
    const packed = pack(results);
    if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');
    const papers = {};
    for (const id of ids) papers[id] = packed.data[`paper_${id}`];
    return { papers, meta: packed.meta };
}

async function buildSheets(session) {
    const key = `${session.id}:${session.child.systemNo}:sheets`;
    return cached(key, CACHE_TTL, async () => {
        const r = await upstream(session, { path: '/eiduo/timem/getStudentSheets' });
        return r.data;
    });
}

async function buildExport(session, examId) {
    const overview = await buildOverview(session, examId);
    const analysis = await buildAnalysis(session, examId);
    const questions = await buildQuestions(session, examId);
    const papers = await buildPapers(session, examId);
    const sheets = await buildSheets(session);

    const ids = analysis.subjects.map(s => Number(s.id)).filter(Number.isFinite);
    const sys = encodeURIComponent(session.child.systemNo);
    const collect = makeCollector(session);
    const tasks = [];
    for (const id of [0, ...ids]) {
        tasks.push(() => collect(`roomRank_${id}`, 'POST', '/eiduo/report/getRoomRank', `examId=${examId}&subjectId=${id}&systemNo=${sys}`));
        tasks.push(() => collect(`schoolRank_${id}`, 'POST', '/eiduo/report/getSchoolRank', `examId=${examId}&subjectId=${id}&systemNo=${sys}`));
    }
    tasks.push(() => collect('paidReportOrder', 'GET', '/eiduo/report/getPaidReportOrder'));
    tasks.push(() => collect('studentPayCount', 'GET', '/eiduo/report/getStudentPayCount'));
    const detailKeys = new Set();
    for (const [subjectId, response] of Object.entries(questions.questions)) {
        const all = response && response.data && Array.isArray(response.data.all) ? response.data.all : [];
        for (const item of all) {
            const myScore = Number(item.myScore);
            const paperScore = Number(item.paperScore);
            const qIndex = Number(item.qIndex ?? item.qNo);
            if (!Number.isFinite(myScore) || !Number.isFinite(paperScore) || myScore >= paperScore || !Number.isFinite(qIndex)) continue;
            const key = `qdetail_${subjectId}_${qIndex}`;
            if (detailKeys.has(key)) continue;
            detailKeys.add(key);
            tasks.push(() => collect(key, 'GET', `/eiduo/report/getQuestionByIndex?systemNo=${sys}&examId=${examId}&subjectId=${subjectId}&qIndex=${qIndex}`));
        }
    }
    const extra = await runPool(tasks, CONCURRENCY);
    const extraPacked = pack(extra);
    if (extraPacked.authFailed) throw new AuthError('登录已过期，请重新登录');

    const endpoints = {};
    function add(key, method, path, body, data) {
        endpoints[key] = {
            request: { method, path, body: body || '' },
            response: data,
        };
    }

    for (const meta of overview.meta) {
        add(meta.key, meta.method, meta.path, meta.body, overview.data[meta.key]);
    }
    // analysis.meta 里只有请求信息，数据在 analysis 的聚合字段中
    for (const [id, data] of Object.entries(analysis.roomTrend)) add(`roomTrend_${id}`, 'POST', '/eiduo/report/roomSubjectRanking', `examId=${examId}&subjectId=${id}&systemNo=${sys}`, data);
    for (const [id, data] of Object.entries(analysis.schoolTrend)) add(`schoolTrend_${id}`, 'POST', '/eiduo/report/schoolSubjectRanking', `examId=${examId}&subjectId=${id}&systemNo=${sys}`, data);
    for (const [id, item] of Object.entries(analysis.distribution)) {
        add(`distribution_${id}_room`, 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${id}&systemNo=${sys}&type=2`, item.room);
        add(`distribution_${id}_school`, 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${id}&systemNo=${sys}&type=1`, item.school);
    }
    for (const [id, data] of Object.entries(questions.questions)) add(`question_${id}`, 'GET', `/eiduo/report/getQuestion?systemNo=${sys}&examId=${examId}&subjectId=${id}`, '', data);
    for (const [id, data] of Object.entries(papers.papers)) add(`paper_${id}`, 'GET', `/eiduo/report/getPaper?examId=${examId}&subjectId=${id}`, '', data);
    add('studentSheets', 'GET', '/eiduo/timem/getStudentSheets', '', sheets);
    for (const meta of extraPacked.meta) {
        add(meta.key, meta.method, meta.path, meta.body, extraPacked.data[meta.key]);
    }

    const exam = ((overview.data.history || {}).data || []).find(item => keyOf(item.examId) === keyOf(examId)) || {};
    const examName = exam.name || ((overview.data.report || {}).data || {}).name || '';
    return {
        generatedAt: new Date().toISOString(),
        examId,
        examName,
        student: session.child,
        endpoints,
        summary: {
            endpointCount: Object.keys(endpoints).length,
            bytes: Object.values(endpoints).reduce((sum, item) => sum + Buffer.byteLength(JSON.stringify(item.response || '')), 0),
        },
    };
}

/* ---------------- 业务路由 ---------------- */

async function handleLogin(req, res) {
    let body;
    try {
        body = await readJson(req);
    } catch (err) {
        return sendJson(res, 400, { ok: false, error: err.message });
    }

    const loginName = String(body.loginName || '').trim();
    const password = String(body.password || '');
    if (!/^\d{6,20}$/.test(loginName)) {
        return sendJson(res, 200, { ok: false, error: '请输入正确的手机号' });
    }
    if (!password || password.length > 64) {
        return sendJson(res, 200, { ok: false, error: '请输入密码' });
    }

    try {
        const { cookie } = await loginParent(loginName, password);
        const temp = {
            id: 'temp',
            cookie,
            children: [],
            child: null,
            createdAt: Date.now(),
            lastUsed: Date.now(),
        };
        const children = await listChildren(temp);
        if (!children.length) throw new Error('该账号下没有孩子信息');
        const child = pickDefaultChild(children);
        await changeChild(temp, child.studentId);

        const session = createSession(cookie, children);
        session.child = child;
        setSessionCookie(res, session);
        return sendJson(res, 200, {
            ok: true,
            children,
            currentChild: child,
        });
    } catch (err) {
        return sendJson(res, 200, { ok: false, error: err.message || '登录失败' });
    }
}

function handleNetwork(req, res) {
    return sendJson(res, 200, { ok: true, ...networkInfo(req) });
}

async function handleChildren(req, res) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    return sendJson(res, 200, {
        ok: true,
        children: session.children,
        currentChild: session.child,
    });
}

async function handleChild(req, res) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    const body = await readJson(req).catch(() => ({}));
    const studentId = String(body.studentId || '');
    const child = session.children.find(item => keyOf(item.studentId) === studentId);
    if (!child) return sendJson(res, 200, { ok: false, error: '孩子不存在' });
    try {
        await changeChild(session, child.studentId);
        session.child = child;
        for (const key of [...cache.keys()]) {
            if (key.startsWith(`${session.id}:`)) cache.delete(key);
        }
        return sendJson(res, 200, { ok: true, currentChild: child });
    } catch (err) {
        return sendJson(res, 200, { ok: false, error: err.message || '切换孩子失败' });
    }
}

async function handleExams(req, res) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const data = await buildExams(session);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        return sendJson(res, 200, { ok: false, error: err.message || '读取考试列表失败' });
    }
}

async function handleOverview(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        if (url.searchParams.get('refresh') === '1') {
            const prefix = `${session.id}:`;
            for (const key of [...cache.keys()]) {
                if (key.startsWith(prefix)) cache.delete(key);
            }
        }
        const data = await buildOverview(session, examId);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取考试数据失败' });
    }
}

async function buildComparison(session, examId) {
    const key = `${session.id}:${session.child.systemNo}:compare:${examId}`;
    return cached(key, CACHE_TTL, async () => {
        const current = await buildOverview(session, examId);
        const history = ((current.data.history && Array.isArray(current.data.history.data)) ? current.data.history.data.slice() : [])
            .sort((a, b) => Number(b.examTime || 0) - Number(a.examTime || 0));
        const currentIndex = history.findIndex(item => keyOf(item.examId) === String(examId));
        const currentTime = currentIndex >= 0 ? Number(history[currentIndex].examTime || 0) : 0;
        let previous = currentIndex >= 0 ? history[currentIndex + 1] : history.find(item => Number(item.examTime || 0) < currentTime);
        if (!previous && currentIndex < 0) previous = history[0] || null;
        if (!previous) return { previous: null, subjects: {} };

        const previousExamId = keyOf(previous.examId);
        const previousOverview = await buildOverview(session, previousExamId);
        const rows = (previousOverview.data.resultStudent && Array.isArray(previousOverview.data.resultStudent.data))
            ? previousOverview.data.resultStudent.data
            : [];
        const subjects = {};
        for (const row of rows) {
            const id = String(row.subjectId);
            const score = Number(row.value);
            const full = Number(row.subjectScore);
            if (!Number.isFinite(score)) continue;
            subjects[id] = {
                score,
                full: Number.isFinite(full) ? full : null,
            };
        }
        return {
            previous: {
                examId: previousExamId,
                name: previous.name || previousOverview.data.report?.data?.name || '',
                examTimeStr: previous.examTimeStr || previousOverview.data.report?.data?.examTimeStr || '',
                score: Number.isFinite(Number(previous.value)) ? Number(previous.value) : null,
                full: Number.isFinite(Number(previous.subjectScore)) ? Number(previous.subjectScore) : null,
            },
            subjects,
        };
    });
}

async function handleComparison(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const data = await buildComparison(session, examId);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取上次考试对比失败' });
    }
}

async function handleAnalysis(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const data = await buildAnalysis(session, examId);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取趋势数据失败' });
    }
}

async function handleQuestions(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const data = await buildQuestions(session, examId);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取题目数据失败' });
    }
}

async function handleQuestionDetail(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const subjectId = validSubjectId(url.searchParams.get('subjectId'));
        const qIndex = validQIndex(url.searchParams.get('qIndex'));
        const sys = encodeURIComponent(session.child.systemNo);
        const key = `${session.id}:${session.child.systemNo}:qdetail:${examId}:${subjectId}:${qIndex}`;
        const data = await cached(key, CACHE_TTL, async () => {
            const r = await upstream(session, {
                path: `/eiduo/report/getQuestionByIndex?systemNo=${sys}&examId=${examId}&subjectId=${subjectId}&qIndex=${qIndex}`,
            });
            return r.data;
        });
        return sendJson(res, 200, { ok: true, data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取题目详情失败' });
    }
}

async function handlePaper(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const subjectId = validSubjectId(url.searchParams.get('subjectId'));
        const key = `${session.id}:${session.child.systemNo}:paper:${examId}:${subjectId}`;
        const data = await cached(key, CACHE_TTL, async () => {
            const r = await upstream(session, {
                path: `/eiduo/report/getPaper?examId=${examId}&subjectId=${subjectId}`,
            });
            return r.data;
        });
        return sendJson(res, 200, { ok: true, data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取答题卡失败' });
    }
}

async function handleSubject(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const subjectId = validSubjectId(url.searchParams.get('subjectId'));
        const sys = encodeURIComponent(session.child.systemNo);
        const key = `${session.id}:${session.child.systemNo}:subject:${examId}:${subjectId}`;
        const data = await cached(key, CACHE_TTL, async () => {
            const collect = makeCollector(session);
            const idNum = Number(subjectId);
            const calls = [
                ['roomRank', 'POST', '/eiduo/report/getRoomRank', `examId=${examId}&subjectId=${subjectId}&systemNo=${sys}`],
                ['schoolRank', 'POST', '/eiduo/report/getSchoolRank', `examId=${examId}&subjectId=${subjectId}&systemNo=${sys}`],
            ];
            if (idNum !== 0) {
                calls.push(['distributionRoom', 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${subjectId}&systemNo=${sys}&type=2`]);
                calls.push(['distributionSchool', 'POST', '/eiduo/report/resultDistribution', `examId=${examId}&subjectId=${subjectId}&systemNo=${sys}&type=1`]);
            }
            const results = await runPool(calls.map(args => () => collect(...args)), CONCURRENCY);
            const packed = pack(results);
            if (packed.authFailed) throw new AuthError('登录已过期，请重新登录');
            return packed.data;
        });
        return sendJson(res, 200, { ok: true, data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取单科详情失败' });
    }
}

async function handleSheets(req, res) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const data = await buildSheets(session);
        return sendJson(res, 200, { ok: true, data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '读取答题卡列表失败' });
    }
}

async function handleExport(req, res, url) {
    const session = getSession(req);
    if (!session) return sendJson(res, 401, { ok: false, error: '请先登录' });
    try {
        const examId = validExamId(url.searchParams.get('examId'));
        const data = await buildExport(session, examId);
        return sendJson(res, 200, { ok: true, ...data });
    } catch (err) {
        if (err instanceof AuthError) return sendJson(res, 401, { ok: false, error: err.message });
        return sendJson(res, 200, { ok: false, error: err.message || '导出数据失败' });
    }
}

async function fetchImage(target, width) {
    let requestUrl = target.toString();
    if (width) {
        const existing = target.searchParams.get('x-oss-process');
        const process = existing
            ? `${existing.replace(/\/$/, '')}/resize,w_${width}/quality,q_82`
            : `image/resize,w_${width}/quality,q_82`;
        const params = new URLSearchParams(target.search);
        params.delete('x-oss-process');
        const query = params.toString();
        requestUrl = `${target.origin}${target.pathname}${query ? `?${query}&` : '?'}x-oss-process=${process}`;
    }
    return fetch(requestUrl, {
        headers: {
            'User-Agent': UA,
            Referer: 'https://weixin.eiduo.com/',
        },
        signal: AbortSignal.timeout(30000),
    });
}

async function handleImage(req, res, url) {
    const target = url.searchParams.get('url') || '';
    let parsed;
    try {
        parsed = new URL(target);
    } catch {
        return send(res, 400, 'Bad Request', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    if (parsed.protocol !== 'https:' || parsed.hostname !== 'eiduo-online.oss-cn-hangzhou.aliyuncs.com') {
        return send(res, 403, 'Forbidden', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    const rawWidth = Number(url.searchParams.get('w') || 0);
    const width = Number.isInteger(rawWidth) && rawWidth >= 120 && rawWidth <= 1600 ? rawWidth : 0;
    try {
        let r = await fetchImage(parsed, width);
        if (!r.ok && width) r = await fetchImage(parsed, 0);
        if (!r.ok) return send(res, 502, 'Image fetch failed', { 'Content-Type': 'text/plain; charset=utf-8' });
        const type = r.headers.get('content-type') || 'image/jpeg';
        if (!type.startsWith('image/')) {
            return send(res, 502, 'Not an image', { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        const buffer = Buffer.from(await r.arrayBuffer());
        if (buffer.length > 30 * 1024 * 1024) {
            return send(res, 502, 'Image too large', { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        return send(res, 200, buffer, {
            'Content-Type': type,
            'Content-Length': buffer.length,
            'Cache-Control': 'public, max-age=86400',
        });
    } catch {
        return send(res, 502, 'Image fetch failed', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
}

/* ---------------- 静态文件 ---------------- */

const STATIC_FILES = new Set(['/index.html', '/style.css', '/app.js', '/qrcode.js', '/brand-icon.png']);

function serveStatic(req, res, pathname) {
    const name = pathname === '/' ? '/index.html' : pathname;
    if (!STATIC_FILES.has(name)) {
        return send(res, 404, 'Not Found', { 'Content-Type': 'text/plain; charset=utf-8' });
    }
    const file = path.join(PUBLIC_DIR, name);
    fs.readFile(file, (err, buffer) => {
        if (err) return send(res, 404, 'Not Found', { 'Content-Type': 'text/plain; charset=utf-8' });
        const ext = path.extname(file).toLowerCase();
        return send(res, 200, buffer, {
            'Content-Type': MIME[ext] || 'application/octet-stream',
            'Cache-Control': 'no-store',
        });
    });
}

/* ---------------- 服务器 ---------------- */

const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, `http://${req.headers.host || HOST}`);

    try {
        if (url.pathname === '/api/login') {
            if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '请求方法不正确' });
            return await handleLogin(req, res);
        }
        if (url.pathname === '/api/logout') {
            if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '请求方法不正确' });
            const session = getSession(req);
            if (session) sessions.delete(session.id);
            clearSessionCookie(res);
            return sendJson(res, 200, { ok: true });
        }
        if (url.pathname === '/api/network') return handleNetwork(req, res);
        if (url.pathname === '/api/children') return await handleChildren(req, res);
        if (url.pathname === '/api/child') {
            if (req.method !== 'POST') return sendJson(res, 405, { ok: false, error: '请求方法不正确' });
            return await handleChild(req, res);
        }
        if (url.pathname === '/api/exams') return await handleExams(req, res);
        if (url.pathname === '/api/overview') return await handleOverview(req, res, url);
        if (url.pathname === '/api/compare') return await handleComparison(req, res, url);
        if (url.pathname === '/api/analysis') return await handleAnalysis(req, res, url);
        if (url.pathname === '/api/questions') return await handleQuestions(req, res, url);
        if (url.pathname === '/api/qdetail') return await handleQuestionDetail(req, res, url);
        if (url.pathname === '/api/paper') return await handlePaper(req, res, url);
        if (url.pathname === '/api/subject') return await handleSubject(req, res, url);
        if (url.pathname === '/api/sheets') return await handleSheets(req, res);
        if (url.pathname === '/api/export') return await handleExport(req, res, url);
        if (url.pathname === '/api/image') return await handleImage(req, res, url);

        if (url.pathname.startsWith('/api/')) {
            return sendJson(res, 404, { ok: false, error: '接口不存在' });
        }

        if (req.method !== 'GET') {
            return send(res, 405, 'Method Not Allowed', { 'Content-Type': 'text/plain; charset=utf-8' });
        }
        return serveStatic(req, res, url.pathname);
    } catch (err) {
        console.error('[server]', err && err.message ? err.message : err);
        if (!res.headersSent) {
            sendJson(res, 500, { ok: false, error: '服务器内部错误' });
        } else {
            res.end();
        }
    }
});

server.on('error', err => {
    if (err.code === 'EADDRINUSE') {
        console.error(`端口 ${PORT} 已被占用。${APP_MODE ? '' : '可以换一个端口运行：'}`);
        if (!APP_MODE) console.error('  set PORT=8791 && node server.js');
    } else {
        console.error('[server]', err);
    }
    // 应用模式不主动结束进程，交给启动页超时提示，避免直接闪退
    if (!APP_MODE) process.exit(1);
});

setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions) {
        if (now - session.lastUsed > SESSION_TTL) sessions.delete(id);
    }
    for (const [key, item] of cache) {
        if (now > item.expires) cache.delete(key);
    }
}, 10 * 60 * 1000).unref();

server.listen(PORT, HOST, () => {
    const localUrl = `http://127.0.0.1:${PORT}`;
    const lanUrls = APP_MODE ? [] : lanAccessUrls(PORT);
    console.log(`多分宝学情分析面板已启动：${localUrl}`);
    if (APP_MODE) {
        console.log('Android 应用内置服务已就绪（仅监听本机回环地址）。');
    } else if (!isLoopbackHost(HOST) && lanUrls.length) {
        console.log('局域网访问地址（手机与电脑需在同一网络）：');
        for (const item of lanUrls) console.log(`  ${item.url}  (${item.name})`);
        console.log('手机打不开时，请允许 Node.js 通过 Windows 防火墙（专用网络）。');
    } else if (isLoopbackHost(HOST)) {
        console.log('当前仅本机可访问；需要手机访问请运行 start-phone.bat（或设置 HOST=0.0.0.0）。');
    } else {
        console.log('未检测到可用的局域网 IPv4 地址，请检查网络连接。');
    }
    console.log('按 Ctrl+C 停止服务。');
    if (!NO_OPEN) {
        if (process.platform === 'win32') {
            exec(`start "" "${localUrl}"`, err => {
                if (err) console.log(`请手动在浏览器打开：${localUrl}`);
            });
        } else if (process.platform === 'darwin') {
            exec(`open "${localUrl}"`);
        }
    }
});

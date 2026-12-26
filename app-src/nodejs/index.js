'use strict';

// Android 内嵌 Node 入口：在手机本地启动 duo-web 的 server.js
const http = require('http');
const { channel } = require('bridge');

const HOST = '127.0.0.1';
const PORT = 8790;
const BASE_URL = `http://${HOST}:${PORT}/`;

process.env.NO_OPEN = '1';
process.env.HOST = HOST;
process.env.PORT = String(PORT);
process.env.DUO_APP = '1';

let serverReady = false;
let appReady = false;
let failed = false;
let retries = 0;
let lastError = '本地服务启动失败';

function sendReady() {
    if (serverReady && appReady) channel.send('server-ready', BASE_URL);
}

function fail(message) {
    if (failed) return;
    failed = true;
    lastError = message;
    channel.send('server-error', message);
}

channel.addListener('app-ready', () => {
    appReady = true;
    if (failed) {
        channel.send('server-error', lastError);
        return;
    }
    sendReady();
});

try {
    require('./server.js');
} catch (err) {
    fail(err && err.message ? err.message : String(err));
}

function probe() {
    if (serverReady || failed) return;
    const req = http.get(`${BASE_URL}api/network`, { timeout: 800 }, res => {
        res.resume();
        if (res.statusCode !== 200) {
            fail(`本地服务返回异常状态（${res.statusCode}）`);
            return;
        }
        serverReady = true;
        sendReady();
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', () => {
        if (failed) return;
        retries += 1;
        if (retries > 100) {
            fail('本地服务启动超时');
            return;
        }
        setTimeout(probe, 150);
    });
}

probe();

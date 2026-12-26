import { NodeJS } from 'capacitor-nodejs';

const statusText = document.getElementById('statusText');
const errorBox = document.getElementById('errorBox');
const errorText = document.getElementById('errorText');
const retryBtn = document.getElementById('retryBtn');
const spinner = document.getElementById('spinner');

const FALLBACK_ERROR = '本地服务启动失败，请关闭应用后重新打开。';

let finished = false;
let timer = 0;

function setStatus(text) {
    statusText.textContent = text;
}

function showError(message) {
    if (finished) return;
    window.clearTimeout(timer);
    spinner.classList.add('hidden');
    errorBox.classList.remove('hidden');
    errorText.textContent = message || FALLBACK_ERROR;
    setStatus('启动遇到问题');
}

function requestStart() {
    if (finished) return;
    errorBox.classList.add('hidden');
    spinner.classList.remove('hidden');
    setStatus('正在启动本地服务…');
    window.clearTimeout(timer);
    timer = window.setTimeout(() => showError('启动超时，请点击重试；若仍失败请关闭应用后重新打开。'), 30000);
    NodeJS.send({ eventName: 'app-ready', args: [] }).catch(err => {
        showError(err && err.message ? err.message : '无法连接内置运行时');
    });
}

NodeJS.addListener('server-ready', event => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timer);
    setStatus('正在进入…');
    const url = event && event.args && event.args[0] ? event.args[0] : 'http://127.0.0.1:8790/';
    window.location.replace(url);
});

NodeJS.addListener('server-error', event => {
    const message = event && event.args && event.args[0] ? String(event.args[0]) : '';
    showError(message ? `${message}。请关闭应用后重新打开。` : FALLBACK_ERROR);
});

retryBtn.addEventListener('click', requestStart);

NodeJS.whenReady()
    .then(requestStart)
    .catch(err => showError(err && err.message ? err.message : '内置运行时就绪失败，请关闭应用后重新打开。'));

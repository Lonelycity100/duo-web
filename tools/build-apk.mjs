import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWin = process.platform === 'win32';

function run(command, args, cwd) {
    console.log(`\n> ${command} ${args.join(' ')}`);
    const result = spawnSync(command, args, { cwd, stdio: 'inherit' });
    if (result.error) {
        console.error(result.error.message);
        process.exit(1);
    }
    if (result.status !== 0) {
        process.exit(result.status ?? 1);
    }
}

function runNode(script, args, cwd) {
    run(process.execPath, [script, ...args], cwd);
}

// 1. 生成 Capacitor WebView 引导页 + 内嵌 Node 项目（app/）
runNode(path.join(root, 'tools', 'prepare-www.mjs'), [], root);

// 2. 同步到 Android 工程
runNode(path.join(root, 'node_modules', '@capacitor', 'cli', 'bin', 'capacitor'), ['sync', 'android'], root);

// 3. Gradle 构建 debug APK（按 ABI 拆分为 arm64-v8a / armeabi-v7a 两个包）
const androidDir = path.join(root, 'android');
const gradleArgs = ['assembleDebug', ...process.argv.slice(2)];
if (isWin) {
    const line = `gradlew.bat ${gradleArgs.join(' ')}`;
    run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], androidDir);
} else {
    run('sh', ['gradlew', ...gradleArgs], androidDir);
}

const apkDir = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug');
const apkNames = ['app-arm64-v8a-debug.apk', 'app-armeabi-v7a-debug.apk'];
const missing = apkNames.filter(name => !fs.existsSync(path.join(apkDir, name)));
if (missing.length) {
    console.error(`未找到 APK：${missing.map(name => path.join(apkDir, name)).join('、')}`);
    process.exit(1);
}
for (const name of apkNames) {
    const apk = path.join(apkDir, name);
    const size = (fs.statSync(apk).size / 1024 / 1024).toFixed(1);
    console.log(`APK 已生成：${apk}（${size} MB）`);
}

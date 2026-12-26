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

// 3. Gradle 构建 debug APK
const androidDir = path.join(root, 'android');
const gradleArgs = ['assembleDebug', ...process.argv.slice(2)];
if (isWin) {
    const line = `gradlew.bat ${gradleArgs.join(' ')}`;
    run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', line], androidDir);
} else {
    run('sh', ['gradlew', ...gradleArgs], androidDir);
}

const apk = path.join(androidDir, 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk');
if (!fs.existsSync(apk)) {
    console.error(`未找到 APK：${apk}`);
    process.exit(1);
}
console.log(`\nAPK 已生成：${apk}`);

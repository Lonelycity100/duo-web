import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.join(root, 'app');
const outNode = path.join(outDir, 'nodejs');
const outPublic = path.join(outNode, 'public');

fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(outPublic, { recursive: true });

// Capacitor WebView 启动引导页
fs.copyFileSync(path.join(root, 'app-src', 'index.html'), path.join(outDir, 'index.html'));
fs.copyFileSync(path.join(root, 'public', 'brand-icon.png'), path.join(outDir, 'brand-icon.png'));
await build({
    entryPoints: [path.join(root, 'app-src', 'bootstrap.js')],
    bundle: true,
    format: 'iife',
    minify: true,
    target: ['chrome70'],
    outfile: path.join(outDir, 'bootstrap.js'),
    logLevel: 'warning',
});

// 内嵌 Node 项目：入口 + server.js + 静态资源
fs.copyFileSync(path.join(root, 'app-src', 'nodejs', 'index.js'), path.join(outNode, 'index.js'));
fs.copyFileSync(path.join(root, 'server.js'), path.join(outNode, 'server.js'));
fs.cpSync(path.join(root, 'public'), outPublic, { recursive: true });

const files = [];
function walk(dir) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else files.push(path.relative(outDir, full).replace(/\\/g, '/'));
    }
}
walk(outDir);
console.log(`已生成 app/（${files.length} 个文件）：${files.join(', ')}`);

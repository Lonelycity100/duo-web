# 多分宝学情分析面板（duo-web）

本地只读面板：登录爱多分家长账号后，读取某位孩子某次考试的完整报告数据，包括总览、学科成绩、排名趋势、成绩分布、单科详情，以及报告接口的原始 JSON。

- 不修改 `eiduo-web`，两者互不影响。
- 需要 Node.js 18 或更高版本（使用内置 `fetch`）。本地 Web 版无需 `npm install`；构建 Android APK 需要 Node.js 22+（Capacitor 8 CLI 要求）。
- 账号密码只保存在本地服务内存中的会话里，退出或重启即清空，不写入磁盘、不写日志。
- 可打包为独立 Android APK（包名 `com.lonelycity.duoweb`，应用名「多分宝破解」），手机端不再依赖电脑或同一 Wi-Fi，详见下方「Android APK」。

## 启动

默认只允许本机访问。双击 `start.bat`，或在命令行执行：

```bat
cd /d <duo-web 所在目录>
node server.js
```

浏览器会自动打开 `http://127.0.0.1:8790`。若没有自动打开，手动访问该地址即可。

### 手机访问

双击 `start-phone.bat`（等价于设置 `HOST=0.0.0.0` 后启动）。启动后：

1. 控制台会打印形如 `http://192.168.1.23:8790` 的局域网地址。
2. 电脑端登录页会显示二维码，手机与电脑连同一个 Wi-Fi，扫码即可打开。
3. 如果手机打不开，请以管理员身份运行 PowerShell，放行 8790 端口：

```powershell
New-NetFirewallRule -DisplayName "duo-web 8790" -Direction Inbound -Protocol TCP -LocalPort 8790 -Action Allow -Profile Private
```

注意：访客 Wi-Fi、路由器 AP 隔离可能导致手机无法访问；不要在公共 Wi-Fi 下开放端口。

可通过环境变量调整：

| 变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8790` | 本地监听端口 |
| `HOST` | `127.0.0.1` | 设为 `0.0.0.0` 允许局域网访问 |
| `NO_OPEN` | 空 | 设为 `1` 时不自动打开浏览器 |
| `DUO_APP` | 空 | Android 入口自动设为 `1`：隐藏手机访问二维码、服务报错时不退出进程；电脑端无需设置 |

## Android APK

APK 采用 Capacitor 8 + Capacitor-NodeJS 把 `server.js` 和 Node 运行时直接打进安装包：打开应用后，手机本机启动 `127.0.0.1:8790` 的本地服务，WebView 加载同一套看板页面。除访问爱多分外不需要其他网络条件，不再需要电脑或同一 Wi-Fi。

### 云构建（GitHub Actions，推荐）

仓库已包含工作流 `.github/workflows/android-apk.yml`，在 GitHub 的云端机器上完成 Android 编译，本地无需安装 JDK / Android SDK（本机目前也未安装）。

1. 在 GitHub 新建一个空仓库（建议私有），把本项目推送到 `main` 或 `master` 分支：

```bash
cd /d <duo-web 所在目录>
git remote add origin https://github.com/<你的用户名>/<仓库名>.git
git push -u origin HEAD:main
```

2. 推送后自动触发 `Build Android APK`；也可以在仓库的 **Actions → Build Android APK → Run workflow** 手动触发。
3. 等待构建完成，在该次运行页面底部 **Artifacts** 下载 `duo-web-android-debug`（zip），解压得到 `duo-web-android-debug.apk`。
4. 把 APK 发送到手机安装（需允许「安装未知来源应用」）。这是 debug 签名包，适合自用；云端每次构建会重新生成调试签名，安装新构建的包前需先卸载旧版本（应用卸载后会清空本地保存的孩子/考试选择，需重新登录）。

工作流会安装 Node.js 22、JDK 21、Android SDK（platform 36、build-tools 35/36、NDK 27.0.12077973、CMake 3.22.1），执行 `npm ci` 与 `npm run build:apk -- --no-daemon`，并把 APK 作为 artifact 上传（保留 30 天）。`node_modules/`、`app/`、`android/app/build/` 等生成目录已在 `.gitignore` 中排除，需要提交的是 `android/` 工程本身（含 Gradle wrapper）。

### 本地构建（可选）

需要 Node.js 22+、JDK 21、Android SDK（`ANDROID_HOME` 指向 SDK，已安装 platform 36、build-tools 35/36、NDK 27.0.12077973、CMake 3.22.1），然后执行：

```bat
npm install
npm run build:apk
```

生成路径：`android\app\build\outputs\apk\debug\app-debug.apk`。可追加 Gradle 参数，例如 `npm run build:apk -- --no-daemon`。

设置 `server.androidScheme = "http"`、WebView 允许访问 `127.0.0.1` / `localhost`，并在 `AndroidManifest.xml` 中开启明文流量供本机回环地址使用；其他域名的网络请求仍由内置 Node 发起 HTTPS。内置 Node 入口见 `app-src/nodejs/index.js`（设置 `NO_OPEN=1`、`HOST=127.0.0.1`、`PORT=8790`、`DUO_APP=1` 后加载 `server.js`，就绪后通过 `bridge` 通知启动页跳转）。

### Android 端适配

- 启动页 `app-src/index.html` + `app-src/bootstrap.js`：展示品牌启动界面，等待内置 Node 服务就绪后跳转到看板；失败时给出提示。`MainActivity` 在 `super.onCreate` 前调用 `SplashScreen.installSplashScreen(this)`，系统启动图（`AppTheme.NoActionBarLaunch`）结束后切换到正式浅色主题。
- 二维码面板：`/api/network` 在应用模式返回 `app: true`，登录页显示「应用内置服务 · 数据仅在手机本地处理」并隐藏局域网二维码。
- 导出 JSON：`window.DuoAndroid.saveJson()`（`DuoBridge.java`）。Android 10+ 直接保存到「下载/多分宝破解/」；旧系统或写入失败时回退到系统分享面板。
- 返回键（`MainActivity.java`）：先关闭已打开的弹窗，其次回退 WebView 历史，否则把应用切到后台（不结束进程，回来仍保留登录状态）。
- 图标与启动图由 `tools/generate-android-assets.py` 生成：以 `tools/icon-source.jpg`（蓝底金色「多」、上升箭头与柱状图）为源图，自动生成各密度圆角/圆形图标、自适应图标前景、启动图，以及应用内顶栏、启动引导页和 favicon 共用的 `public/brand-icon.png`，均已随仓库提交，构建时无需重新生成。
- 系统栏：Capacitor 8 内置 `SystemBars` 处理 Android 15/16 的 edge-to-edge 安全区；界面固定为浅色主题。

### 目录说明

| 路径 | 说明 |
| --- | --- |
| `app-src/` | WebView 启动页（`index.html`、`bootstrap.js`）与内置 Node 入口（`nodejs/index.js`） |
| `tools/prepare-www.mjs` | 生成 `app/`：打包启动脚本、复制 `server.js` 与 `public/` 到 `app/nodejs/` |
| `tools/build-apk.mjs` | 一键执行生成 `app/` → `cap sync android` → Gradle `assembleDebug` |
| `tools/generate-android-assets.py` | 重新生成 Android 图标、启动图与应用内品牌图标（需 Python 3 + Pillow + numpy；源图为 `tools/icon-source.jpg`，仅修改品牌图时需要） |
| `android/` | Capacitor Android 工程（含 `MainActivity`、`DuoBridge`、资源与 Gradle wrapper） |
| `capacitor.config.json` | 应用 ID/名称、`webDir: app`、允许导航与插件配置 |
| `.github/workflows/android-apk.yml` | GitHub Actions 云构建 APK 工作流 |

### 已知限制与风险

- Capacitor-NodeJS 目前为 `v1.0.0-beta.10`，其底层 nodejs-mobile 停留在已停止维护的 Node.js 18.20.4（2025 年中已 EOL）；插件作者已不推荐新项目使用并建议迁移 Tauri。本项目因 `server.js` 只依赖 Node 内置模块且需要沿用现有后端而采用该方案；如遇插件或运行时问题，可考虑后续替换为 Tauri 或原生 Java 后端。
- 内置 Node 的根证书库较旧；已确认爱多分当前证书链根为 DigiCert Global Root G2（有效期至 2038 年）。若将来上游更换根证书，可能需要升级插件版本。
- GitHub Actions 产物为 debug 签名，未做代码混淆与 release 优化；仅适合个人自用安装。云端每次构建使用临时调试签名，升级新包需先卸载旧版；若需要稳定覆盖升级，可自行生成固定 keystore 并配置签名（不要提交到公开仓库）。
- 应用被系统回收后重新打开需要重新登录（会话只在内存中）；孩子在应用内保存的当前孩子/考试/标签页会通过本地存储恢复。

## 使用

1. 登录页与报告内容共用同一页面框架：未登录时内容区显示登录卡片（含手机访问二维码），输入手机号和密码后点击「登录并读取数据」，同一区域内切换为成绩报告；点击右上角「退出」回到登录卡片。
2. 顶部可切换孩子、切换考试。
3. 标签页说明：
   - **总览**：总分、班级/年级排名、各科卡片（含得分率较上次）、总分排名前 7、考试档案。
   - **学科成绩**：逐科得分、得分率、得分率较上次、班均/年均、最高分、排名、超过班级/年级同学比例、分差对照表。
   - **排名趋势**：最近 10 次考试的班级/年级排名折线图与总分走势，可按科目切换；点击/轻触数据点查看详情。总分走势按得分率自动聚焦纵轴并适配手机宽度，排名图在手机上可横向滑动。
   - **成绩分布**：按科目查看本班、本年级各分数段人数，并高亮自己的分数段。
   - **接口数据**：本次页面调用的每个接口的状态、耗时、返回大小，可查看原始 JSON；「抓取全部接口数据」会打包报告接口并支持下载，抓取后还可按名称或路径筛选并浏览全部接口。

总览中的学科卡片可打开单科详情弹窗（排名与分数分布）；接口数据弹窗内可复制 JSON。

当前孩子、考试和标签页会写入 URL（如 `?child=<studentId>&exam=<examId>&tab=trend`）和浏览器本地存储；刷新页面、复制链接或重新登录后会自动恢复。

## 数据来源

全部数据来自爱多分网页端报告接口，由本地 `server.js` 代理请求，包括：

`getSubjects`、`getReportSubMI4`、`getReportSubMI41`、`getReportInfo`、`resultStudent`、`proSubject`、`roomReduce`、`schoolReduce`、`getRoomRank`、`getSchoolRank`、`roomSubjectRanking`、`schoolSubjectRanking`、`resultDistribution`、`getPrecedemmentReportStudent`、`getRecentReport` 等，以及导出时服务端抓取的其他报告接口。

## 说明

- 官方页面在未付费时会隐藏部分分析模块，但底层报告接口仍返回这些数据；本面板直接读取接口，因此能看到完整内容。
- 数据仅供本人查看，请勿传播他人成绩。
- 若登录失效，页面会回到登录界面，当前 URL 和本地记录仍保留；重新登录后自动回到原孩子、考试和标签页。

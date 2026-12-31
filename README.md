# 多分宝破解（duo-web）

> 把爱多分家长端的考试报告，变成一页看清 **成绩、排名、趋势和分数分布** 的学情看板。浏览器打开即用，也能装成独立的 Android APK。

> [!NOTE]
> 🤖 **AI 生成声明**：本项目全程由 AI 生成（模型：**DeepSeek V4.1 Flash**），包括代码、文档、图标、截图与构建配置。

[![Release v1.2](https://img.shields.io/badge/Release-v1.2-16a34a?logo=github&logoColor=white)](https://github.com/Lonelycity100/duo-web/releases/latest)
[![Build Android APK](https://github.com/Lonelycity100/duo-web/actions/workflows/android-apk.yml/badge.svg)](https://github.com/Lonelycity100/duo-web/actions/workflows/android-apk.yml)
![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-3c873a?logo=nodejs&logoColor=white)
![Android APK](https://img.shields.io/badge/Android-APK-0A4BD8?logo=android&logoColor=white)
![AI Generated](https://img.shields.io/badge/AI%20Generated-DeepSeek%20V4.1%20Flash-7c3aed)

![多分宝破解 · 学情分析面板预览](docs/social-preview.png)

## 快速开始（2 分钟）

### 方式一：电脑浏览器直接用（最快）

1. 安装 [Node.js](https://nodejs.org/) 18 或更高版本。
2. 获取代码（二选一）：
   - **下载压缩包**：打开 [Releases](https://github.com/Lonelycity100/duo-web/releases/latest)，下载电脑版 `duo-web-v1.2-pc.zip`（含网页本体、启动脚本与使用说明），解压后双击 `start.bat`。
   - **或直接 git clone 运行**（与最新源码同步，无需 `npm install`）：

     ```bash
     git clone https://github.com/Lonelycity100/duo-web.git
     cd duo-web
     node server.js
     ```

3. 浏览器打开 <http://127.0.0.1:8790>（通常会自动打开），输入爱多分家长端手机号和密码，点击「登录并读取数据」。

> **想用手机看但不想装 APK？** 让手机和电脑连同一个 Wi-Fi，双击 `start-phone.bat`，用手机扫描登录页上的二维码即可。

### 方式二：手机安装独立 APK（无需电脑）

1. 打开 [Releases](https://github.com/Lonelycity100/duo-web/releases/latest)，按手机架构二选一下载（各约 23 MB）：
   - **绝大多数手机**：`duo-web-v1.2-android-arm64-v8a.apk`
   - **老款 32 位手机**：`duo-web-v1.2-android-armeabi-v7a.apk`
   - 拿不准就选 `arm64-v8a`（2016 年后的手机基本都是 64 位）。
2. 把 APK 发到手机安装（需允许「安装未知来源应用」），打开 **多分宝破解**；首次打开需先阅读并同意免责声明，之后输入手机号和密码即可。安装后不再依赖电脑或同一 Wi-Fi。

> 提示：**自 v1.2 起 APK 使用固定签名密钥**，后续同签名的新版本可以直接覆盖安装并保留本地数据，无需再卸载。由于 v1.0 / v1.1 使用的是临时调试签名，从它们升级到 v1.2 仍需**最后卸载一次**（会清空本地保存的选择，重新登录即可）。想体验最新提交，也可以从 [Actions · Build Android APK](https://github.com/Lonelycity100/duo-web/actions/workflows/android-apk.yml) 的运行记录底部 **Artifacts** 下载 `duo-web-android-debug`（zip 内含上述两个 ABI 的 APK，需登录 GitHub，产物保留 30 天；与 Release 使用同一固定签名，可直接覆盖升级）。

## 功能亮点

- **一页总览**：总分、得分率、班级 / 年级排名、超过同学比例，以及班均、年均、最高分对照。
- **各科成绩卡片**：各科得分、得分率、排名与「得分率较上次」变化；点击卡片查看单科排名和分数分布。
- **学科成绩对比表**：一表看清得分、排名、班均 / 年均、最高分、差值与超过同学比例。
- **最近 10 次排名趋势**：班级 / 年级排名折线，可按科目切换，点数据点查看名次。
- **总分走势**：按得分率绘制，纵轴自动聚焦分数区间；电脑和手机自适应，手机端完整显示折线与每次考试总分。
- **成绩分布**：按科目查看本班、本年级各分数段人数，自动高亮「我」所在分数段。
- **手机独立 APK**：内置 Node 服务与全部看板页面，不需要电脑，也不要求手机和电脑在同一个 Wi-Fi；按 ABI 拆包并压缩运行时，单包约 23 MB；固定签名支持直接覆盖升级。
- **免责声明确认**：首次打开必须阅读并同意免责声明后才可继续使用，同意状态保存在浏览器 / 应用本地存储中；登录页与页脚可随时重新查看。
- **多孩子 / 多考试切换**：顶部一键切换；当前孩子、考试和标签页写入 URL 与本地存储，刷新或重新登录后自动恢复。
- **接口数据可查可导出**：查看本次调用的每个接口状态、耗时、大小与原始 JSON；一键抓取全部接口数据并下载 JSON。
- **隐私友好**：账号密码只在本地服务内存中用于登录，不写入磁盘、不写日志。

5 个标签页：**总览** · **学科成绩** · **排名趋势** · **成绩分布** · **接口数据**。

## 效果截图

> 截图中的学生姓名、学校、班级均为脱敏后的示例信息。

### 桌面端

| 总览 | 总分走势 |
| :---: | :---: |
| <img src="docs/screenshots/overview.png" alt="总览" width="100%"> | <img src="docs/screenshots/trend-score.png" alt="总分走势" width="100%"> |
| 总分、排名、各科卡片一屏掌握 | 纵轴自动聚焦，点击数据点查看考试明细 |

| 排名趋势 | 学科成绩对比 |
| :---: | :---: |
| <img src="docs/screenshots/trend-rank.png" alt="排名趋势" width="100%"> | <img src="docs/screenshots/subjects.png" alt="学科成绩对比" width="100%"> |
| 班级 / 年级排名折线，可按科目切换 | 一表看全各科得分、均分、排名与差值 |

| 成绩分布 | 接口数据 |
| :---: | :---: |
| <img src="docs/screenshots/distribution.png" alt="成绩分布" width="100%"> | <img src="docs/screenshots/raw.png" alt="接口数据" width="100%"> |
| 班级 / 年级各分数段人数，高亮自己所在分段 | 查看原始 JSON，一键抓取并导出全部接口 |

### 手机端

| 总览 | 总分走势 | 成绩分布 |
| :---: | :---: | :---: |
| <img src="docs/screenshots/mobile-overview.png" alt="手机端总览" width="100%"> | <img src="docs/screenshots/mobile-trend.png" alt="手机端总分走势" width="100%"> | <img src="docs/screenshots/mobile-distribution.png" alt="手机端成绩分布" width="100%"> |

<details>
<summary>展开查看登录页截图</summary>
<p align="center"><img src="docs/screenshots/login.png" width="80%" alt="登录页"></p>
</details>

## 技术细节

### 项目结构

| 路径 | 说明 |
| --- | --- |
| `server.js` | 零依赖本地 HTTP 服务：托管静态页面、代理爱多分报告接口、维护内存会话与数据导出 |
| `public/` | 前端单页（`index.html`、`style.css`、`app.js`、`qrcode.js`、`brand-icon.png`），无需构建 |
| `start.bat` / `start-phone.bat` | Windows 一键启动（本机 / 局域网手机访问） |
| `app-src/` | Android WebView 启动页（`index.html`、`bootstrap.js`）与内置 Node 入口（`nodejs/index.js`） |
| `tools/prepare-www.mjs` | 生成 `app/`：打包启动脚本、复制 `server.js` 与 `public/` 到 `app/nodejs/` |
| `tools/build-apk.mjs` | 一键执行生成 `app/` → `cap sync android` → Gradle `assembleDebug`（按 ABI 拆出 arm64-v8a / armeabi-v7a 两个 debug APK） |
| `tools/generate-android-assets.py` | 重新生成 Android 图标、启动图与应用内品牌图标（需 Python 3 + Pillow + numpy；源图为 `tools/icon-source.jpg`） |
| `android/` | Capacitor Android 工程（含 `MainActivity`、`DuoBridge`、资源与 Gradle wrapper） |
| `capacitor.config.json` | 应用 ID / 名称、`webDir: app`、允许导航与插件配置 |
| `.github/workflows/android-apk.yml` | GitHub Actions 云构建 APK 工作流 |
| `docs/` | README 截图与 1280×640 Social Preview 图 |

### 运行环境与配置

- 本地 Web 版：需要 Node.js 18 或更高版本（使用内置 `fetch`），无需 `npm install`。
- 构建 Android APK：需要 Node.js 22+（Capacitor 8 CLI 要求）、JDK 21、Android SDK（platform 36、build-tools 35/36、NDK 27.0.12077973、CMake 3.22.1）。
- 不修改 `eiduo-web`，两者互不影响。

| 环境变量 | 默认值 | 说明 |
| --- | --- | --- |
| `PORT` | `8790` | 本地监听端口 |
| `HOST` | `127.0.0.1` | 设为 `0.0.0.0` 允许局域网访问 |
| `NO_OPEN` | 空 | 设为 `1` 时不自动打开浏览器 |
| `DUO_APP` | 空 | Android 入口自动设为 `1`：隐藏手机访问二维码、服务报错时不退出进程；电脑端无需设置 |

#### 手机访问（同一 Wi-Fi，可选）

双击 `start-phone.bat`（等价于设置 `HOST=0.0.0.0` 后启动）：

1. 控制台会打印形如 `http://192.168.1.23:8790` 的局域网地址。
2. 电脑端登录页会显示二维码，手机与电脑连同一个 Wi-Fi，扫码即可打开。
3. 如果手机打不开，请以管理员身份运行 PowerShell，放行 8790 端口：

   ```powershell
   New-NetFirewallRule -DisplayName "duo-web 8790" -Direction Inbound -Protocol TCP -LocalPort 8790 -Action Allow -Profile Private
   ```

> 访客 Wi-Fi、路由器 AP 隔离可能导致手机无法访问；不要在公共 Wi-Fi 下开放端口。

### 工作原理

- 浏览器 / Android WebView 加载同一套看板页面；`server.js` 使用 Node 内置模块代理爱多分报告接口，登录会话只保存在内存中，账号密码不写入磁盘、不写日志。
- Android APK 采用 Capacitor 8 + Capacitor-NodeJS 把 `server.js` 和 Node 运行时直接打进安装包：打开应用后，手机本机启动 `127.0.0.1:8790` 的本地服务，WebView 加载同一套看板页面。除访问爱多分外不需要其他网络条件，不再需要电脑或同一 Wi-Fi。
- 应用名「多分宝破解」，包名 `com.lonelycity.duoweb`。默认只允许本机访问，且不修改 `eiduo-web`。
- 内置 Node 入口见 `app-src/nodejs/index.js`：设置 `NO_OPEN=1`、`HOST=127.0.0.1`、`PORT=8790`、`DUO_APP=1` 后加载 `server.js`，就绪后通过 `bridge` 通知启动页跳转。
- 设置 `server.androidScheme = "http"`、WebView 允许访问 `127.0.0.1` / `localhost`，并在 `AndroidManifest.xml` 中开启明文流量供本机回环地址使用；其他域名的网络请求仍由内置 Node 发起 HTTPS。

### 五个标签页

- **总览**：总分、班级 / 年级排名、各科卡片（含得分率较上次）、总分排名前 7、考试档案与考试提示。
- **学科成绩**：逐科得分、得分率、得分率较上次、班均 / 年均、最高分、排名、超过班级 / 年级同学比例、分差对照表。
- **排名趋势**：最近 10 次考试的班级 / 年级排名折线图与总分走势，可按科目切换；点击 / 轻触数据点查看详情。总分走势按得分率自动聚焦纵轴并适配手机宽度，排名图在手机上可横向滑动；趋势明细表对比历次班级 / 年级排名。
- **成绩分布**：按科目查看本班、本年级各分数段人数，并高亮自己的分数段。
- **接口数据**：本次页面调用的每个接口状态、耗时、返回大小，可查看原始 JSON；「抓取全部接口数据」会打包报告接口并支持下载，抓取后还可按名称或路径筛选并浏览全部接口。

其他说明：

- 旧版链接中的 `tab=wrong`、`tab=paper` 会自动归一到 `overview`；旧版错题精析 / 答题卡界面已移除，相关后端接口与数据导出仍保留。
- 总览中的学科卡片可打开单科详情弹窗（排名与分数分布）；接口数据弹窗内可复制 JSON。
- 当前孩子、考试和标签页会写入 URL（如 `?child=<studentId>&exam=<examId>&tab=trend`）和浏览器本地存储；刷新页面、复制链接或重新登录后会自动恢复。
- 界面固定为浅色主题，Capacitor 8 内置 `SystemBars` 处理 Android 15/16 的 edge-to-edge 安全区。

### Android APK 构建

#### 云构建（GitHub Actions，推荐）

仓库已包含工作流 `.github/workflows/android-apk.yml`，在 GitHub 的云端机器上完成 Android 编译，本地无需安装 JDK / Android SDK。

- 推送到 `main` / `master` 且涉及 `server.js`、`public/**`、`app-src/**`、`tools/**`、`android/**`、`capacitor.config.json`、`package.json`、`package-lock.json` 或工作流文件时自动触发；也可以在 **Actions → Build Android APK → Run workflow** 手动触发。
- 工作流会安装 Node.js 22、JDK 21、Android SDK（platform 36、build-tools 35/36、NDK 27.0.12077973、CMake 3.22.1），从仓库 Secrets 解码固定签名 keystore，执行 `npm ci` 与 `npm run build:apk -- --no-daemon`；随后校验两个 ABI 分包的体积、ABI、`.so` 压缩状态和免责声明页面是否已打入，再用 `apksigner` 校验证书并打印指纹与版本号，最后作为 `duo-web-android-debug` artifact 上传（保留 30 天）。
- 手动触发 `Run workflow` 时可填 `release_tag`（需先在 Releases 页面创建好对应标签的 Release，草稿也可以）：工作流会把两个 APK 以 `duo-web-<tag>-android-arm64-v8a.apk`、`duo-web-<tag>-android-armeabi-v7a.apk` 的名字上传到该 Release。
- `node_modules/`、`app/`、`android/app/build/` 等生成目录已在 `.gitignore` 中排除，需要提交的是 `android/` 工程本身（含 Gradle wrapper）；签名密钥、`*.jks` / `*.p12` / `keystore.properties` 也被 `.gitignore` 排除，切勿提交。

#### 固定签名与覆盖升级

- 自 v1.2 起，工作流使用固定 keystore 签名 `debug` 变体（仍保留 `debuggable`，功能不变），因此后续构建的 APK 只要签名一致即可直接覆盖安装旧版本、保留本地存储。v1.2 之前的旧包为临时调试签名，升级到 v1.2 仍需最后卸载一次。
- 需要配置 4 个 GitHub Actions Secrets：`ANDROID_KEYSTORE_BASE64`（PKCS12 keystore 的单行 Base64）、`ANDROID_KEYSTORE_PASSWORD`、`ANDROID_KEY_ALIAS`、`ANDROID_KEY_PASSWORD`。工作流把它们解码到 runner 临时目录（`$RUNNER_TEMP/duo-release.p12`），构建后随 runner 销毁。
- `android/app/build.gradle` 会读取 `DUO_KEYSTORE_FILE`、`DUO_KEYSTORE_PASSWORD`、`DUO_KEY_ALIAS`、`DUO_KEY_PASSWORD`；未配置时本地构建自动回退 Android 默认 debug 签名（不能与 Release 版互相覆盖）。
- `versionCode` 由工作流按 `2000 + git 提交数` 生成（checkout 使用 `fetch-depth: 0`），每次提交后自动递增，避免版本号回退；`versionName` 为 `1.2`。
- **重要**：请妥善备份 keystore 和密码（仓库外）。一旦丢失，将无法再发布可覆盖升级的 APK，只能更换新密钥并让所有用户再卸载一次。keystore 与密码不能提交到公开仓库。

#### 本地构建（可选）

需要 Node.js 22+、JDK 21、Android SDK（`ANDROID_HOME` 指向 SDK，已安装 platform 36、build-tools 35/36、NDK 27.0.12077973、CMake 3.22.1），然后执行：

```bat
npm install
npm run build:apk
```

生成路径：`android\app\build\outputs\apk\debug\app-arm64-v8a-debug.apk` 与 `android\app\build\outputs\apk\debug\app-armeabi-v7a-debug.apk`。可追加 Gradle 参数，例如 `npm run build:apk -- --no-daemon`。

#### APK 体积优化

`capacitor-nodejs` 自带 `armeabi-v7a`、`arm64-v8a`、`x86_64`（仅模拟器用）三份约 45–52 MB 的 `libnode.so`，是 APK 体积的主要来源。`android/app/build.gradle` 中做了两项配置，使单包从约 154 MB 降到约 23 MB：

- `splits.abi` 只保留 `arm64-v8a` 与 `armeabi-v7a` 并拆成两个独立 APK（`universalApk false`），去掉 `x86_64`，每个包只带自己那一份 `libnode.so`。
- `packaging.jniLibs.useLegacyPackaging = true` 让 `.so` 压缩存入 APK（`libnode.so` 压缩率约 31%），安装时由系统解压到 `nativeLibraryDir`；插件通过 `System.loadLibrary("native-lib")` / `System.loadLibrary("node")` 加载，不受影响。
- 代价：`.so` 解压后手机实际占用会比安装包大（arm64-v8a 安装后约 70–80 MB，视系统统计口径而定），安装/首次启动略慢，换取传输与下载体积大幅减小。

#### Android 端适配

- 启动页 `app-src/index.html` + `app-src/bootstrap.js`：展示品牌启动界面，等待内置 Node 服务就绪后跳转到看板；失败时给出提示。`MainActivity` 在 `super.onCreate` 前调用 `SplashScreen.installSplashScreen(this)`，系统启动图（`AppTheme.NoActionBarLaunch`）结束后切换到正式浅色主题。
- 二维码面板：`/api/network` 在应用模式返回 `app: true`，登录页显示「应用内置服务 · 数据仅在手机本地处理」并隐藏局域网二维码。
- 导出 JSON：`window.DuoAndroid.saveJson()`（`DuoBridge.java`）。Android 10+ 直接保存到「下载/多分宝破解/」；旧系统或写入失败时回退到系统分享面板。
- 返回键（`MainActivity.java`）：先关闭已打开的弹窗，其次回退 WebView 历史，否则把应用切到后台（不结束进程，回来仍保留登录状态）。
- 图标与启动图由 `tools/generate-android-assets.py` 生成：以 `tools/icon-source.jpg`（蓝底金色「多」、上升箭头与柱状图）为源图，自动生成各密度圆角 / 圆形图标、自适应图标前景、启动图，以及应用内顶栏、启动引导页和 favicon 共用的 `public/brand-icon.png`，均已随仓库提交，构建时无需重新生成。

### 数据来源

全部数据来自爱多分网页端报告接口，由本地 `server.js` 代理请求，包括：

`getSubjects`、`getReportSubMI4`、`getReportSubMI41`、`getReportInfo`、`resultStudent`、`proSubject`、`roomReduce`、`schoolReduce`、`getRoomRank`、`getSchoolRank`、`roomSubjectRanking`、`schoolSubjectRanking`、`resultDistribution`、`getPrecedemmentReportStudent`、`getRecentReport` 等，以及导出时服务端抓取的其他报告接口。

- 官方页面在未付费时会隐藏部分分析模块，但底层报告接口仍返回这些数据；本面板直接读取接口，因此能看到完整内容。
- 数据仅供本人查看，请勿传播他人成绩。

### 免责声明与使用须知

首次打开页面 / 应用时会强制弹出免责声明，同意后才能继续使用（记录在本地存储，登录页与页脚可随时重新查看）：

- 本项目（多分宝破解 / duo-web）是个人学习与技术研究用途的**第三方非官方工具**，与爱多分、多分宝及其关联方无任何关系，也未获其授权或认可。
- 本项目全程由 AI 生成（模型：DeepSeek V4.1 Flash），可能存在缺陷或与平台实际情况不一致之处，请自行评估并承担使用风险。
- 数据来自爱多分家长端报告接口，仅供查看本人或已获授权孩子的成绩，请勿传播他人成绩、用于商业用途或任何违法用途；数据及相关权利归原平台所有。
- 账号和密码仅保存在本机内存会话中，用于向爱多分发起登录，不写入磁盘或日志；请勿在公共设备或公共 Wi-Fi 下使用。
- 因使用或无法使用本工具产生的任何直接或间接损失，作者不承担责任；如相关方认为本项目侵权，请联系处理，将及时调整或下架。

### 隐私说明

- 账号密码只用于向爱多分发起登录，保存在本地服务内存中的会话里，退出或重启即清空，不写入磁盘、不写日志；导出的 JSON 不包含账号密码。
- 当前孩子、考试、标签页选择与免责声明同意记录保存在浏览器本地存储中，仅用于恢复界面与减少重复弹窗；APK 卸载后清空。
- 仓库内 README 截图已对姓名、学校、班级做脱敏处理（使用虚构示例信息）。
- 本项目为个人自用工具，请勿传播他人成绩或用于商业用途；数据版权归原平台所有。

### 已知限制与风险

- Capacitor-NodeJS 目前为 `v1.0.0-beta.10`，其底层 nodejs-mobile 停留在已停止维护的 Node.js 18.20.4（2025 年中已 EOL）；插件作者已不推荐新项目使用并建议迁移 Tauri。本项目因 `server.js` 只依赖 Node 内置模块且需要沿用现有后端而采用该方案；如遇插件或运行时问题，可考虑后续替换为 Tauri 或原生 Java 后端。
- 内置 Node 的根证书库较旧；已确认爱多分当前证书链根为 DigiCert Global Root G2（有效期至 2038 年）。若将来上游更换根证书，可能需要升级插件版本。
- GitHub Actions 产物为固定签名密钥签名的 debug 变体（未做代码混淆与 release 优化），仅适合个人自用安装。自 v1.2 起新版本可直接覆盖升级；v1.0 / v1.1 使用临时调试签名，升级到 v1.2 仍需最后卸载一次。若固定密钥丢失，将无法再覆盖升级。
- 应用被系统回收后重新打开需要重新登录（会话只在内存中）；孩子在应用内保存的当前孩子 / 考试 / 标签页会通过本地存储恢复。
- 若登录失效，页面会回到登录界面，当前 URL 和本地记录仍保留；重新登录后自动回到原孩子、考试和标签页。

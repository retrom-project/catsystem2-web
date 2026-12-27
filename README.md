# CatSystem2 Web

独立运行的纯 JavaScript CatSystem2 浏览器引擎实现，基于 WebGL2、Canvas2D、Web Audio 与 IndexedDB，不加载或执行原生 Windows EXE / DLL 代码。已作为独立浏览器核心正式接入 `retrom-runtime` 与 Retrom。

## 核心能力

- **纯 JS 运行时与多版本 ABI**：内建 14 个显式登记引擎 ABI（`2.5.3.19`、`2.6.1.23`～`2.6.1.92`），并支持基于 PE 静态锚点的 `2.3.x` / `2.5.x` / `2.6.x` 未登记小版本动态 ABI 推导（含传统 `startup.ini` / `setup.ini` 启动配置解析）；未知版本或未支持操作快速失败报错。
- **按需内容读取与补丁叠加**：按需读取已安装的 `.int`、`update*.int` 补丁归档和松散资源，支持基于 `V_CODE2` 的按需 KIF 解密，无需将整个游戏装入内存。`.FWP` 是安装介质，须先正常安装游戏，再导入完整的安装目录；它不会作为运行归档、松散资源或路径别名挂载。
- **多语言与本地化兼容**：支持 Shift_JIS、GBK、Big5、UTF-8 窄字符自动识别与解码，以及 CJK 字体回退链与舞台内自绘文本输入弹窗。
- **完整视觉小说子系统**：覆盖 KCS VM、FES/CST 界面与脚本、MOT/KX2 动画、E-mote（含 PSB v2 密钥动态提取）、PTCL/PPI 粒子、Effekseer GPU 特效、WebGL2 3D 场景引擎（`kcTask3DView`，`.kxs` / `.shd`）、MS-ADPCM/Ogg/Web Audio 音频、影片播放、原生存档槽与便携 checkpoint。

## 快速开始

环境要求：Node.js 24、现代 Chrome / Chromium（支持 WebGL2，运行于 `localhost` 或 HTTPS），以及固定版本 Emscripten `3.1.74`（用于编译本地 zlib / FreeType WASM 依赖）。

```sh
npm ci
python3 scripts/prepare-native-zlib.py --emsdk /path/to/emsdk
python3 scripts/prepare-native-freetype.py --emsdk /path/to/emsdk
npm run dev -- --game /path/to/game --port 4101
```

打开 `http://localhost:4101` 点击 **Start game**（也可通过 **Open game folder** 选择本地目录）。

- **基本操作**：点击或轻触推进；方向键／手柄方向移动焦点，`Enter`／`A` 确认，`Escape`／`B` 打开或退出菜单，`Ctrl` 快进；工具栏提供快速存读档与 checkpoint 导入导出。
- **WMV 影片预处理**（可选，需本机安装 FFmpeg）：

  ```sh
  npm run prepare:media -- /path/to/game
  ```

  转换产物写入被忽略的 `.local/media/<source-identity>/`，开发服务器自动识别提供，源游戏目录保持只读。

## 常用验证与构建

```sh
npm run typecheck     # TypeScript 增量静态类型检查（tsc --noEmit）
npm run check         # 边界检查、测试分组校验、类型检查、ESLint 与 Prettier
npm run test:js       # 纯 JS / golden 单元测试（不依赖私有游戏资源）
npm run test:browser  # 公共 Playwright 浏览器测试
npm run build         # 依据普通入口 ESM 图构建静态产物 dist/
```

完整测试矩阵（含 `config/playwright/` 下的专项浏览器套件、oracle/differential 差分与私有游戏回归）见 [测试与验收指南](docs/testing.md)。

## 文档导航

所有技术细节、设计取舍、测试流程与逆向契约均集中在 [docs/README.md](docs/README.md)：

| 文档 / 目录                                     | 内容说明                                                                                |
| :---------------------------------------------- | :-------------------------------------------------------------------------------------- |
| [文档总览](docs/README.md)                      | 按角色划分的阅读路径与全仓库文档目录                                                    |
| [当前现状与设计取舍](docs/status-and-design.md) | 当前版本能力边界、实机验证范围、核心性能优化与关键设计取舍 / 非目标                     |
| [架构与嵌入接口](docs/architecture.md)          | 模块分层、运行时与 oracle 边界、宿主嵌入 API（`GameFiles` / `CatSystem2` / checkpoint） |
| [测试与验收指南](docs/testing.md)               | Node 测试分组、Playwright 配置说明、语料检查与私有游戏/SDK 回归命令                     |
| [问题定位与差分](docs/debugging.md)             | 现场诊断、分层核对、原生差分方法与帧时钟预算                                            |
| [构建与发布](docs/releasing.md)                 | 可复现 standalone 产物构建、CI 门禁与 Retrom 跨仓发布顺序                               |
| [通用实现标准](docs/completion.md)              | 通用模拟器的长期工程约束与验收口径                                                      |
| [子系统设计](docs/subsystems/README.md)         | KCS VM、FES/CST、图形设备、3DView、E-mote、PPI/PTCL、Effekseer 专项文档                 |
| [Native 契约库](docs/native/README.md)          | 按领域归档的 ABI 数据、签名、渲染、音频、存档与平台行为契约                             |
| [历史归档](docs/archive/README.md)              | 早期分阶段执行记录与 `v0.1.0` 发布前 PFB 交接快照                                       |

## 来源与许可

主要格式解析与基础执行模型移植自固定提交的 [CatSystemKit](https://github.com/OWCramer/CatSystemKit)，对照来源与指纹见 [references.json](references.json)。

本项目基于 **MPL-2.0** 许可开源；第三方归属（含 GARbro MIT 声明及内嵌依赖许可）见 [NOTICE.md](NOTICE.md)。本仓库不分发任何游戏素材或原生引擎二进制。

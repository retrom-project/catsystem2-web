# 测试与验收指南

本文档汇总 CatSystem2 Web 的静态检查、Node 分组测试、Playwright 浏览器套件以及私有游戏 / SDK 回归入口。

## 1. 快速检查（无私有依赖）

在日常提交与 CI 中，优先运行不依赖私有游戏资源的基础门禁：

```sh
npm run typecheck     # TypeScript 增量静态类型检查（tsc --noEmit）
npm run check         # 源码边界检查、测试分组检查、类型检查、ESLint、Prettier
npm run test:js       # 纯 JS / golden 单元测试
npm run build         # 验证 standalone 产物打包
```

静态类型检查通过根目录 `tsconfig.json`（`allowJs: true`、`checkJs: false`、`strict: true`、`noEmit: true`）以增量方式运行，不引入编译或打包步骤：共享领域类型声明集中在 `types/*.d.ts`（含 `types/abi.d.ts` 与在编译期校验 `src/engine.mjs` / `src/files.mjs` 导出满足 `retrom-runtime` 宿主契约的 `types/host-contract-check.d.ts`），源码模块通过在文件头添加 `// @ts-check` 并配合 JSDoc 注释按需接入。`tsconfig.json` 与 `types/*.d.ts` 仅用于开发与 CI 检查，不会进入 `dist/`。

如果修改了 `scripts/fes-audit.contracts.json` 或 FES 契约，可同步校验契约矩阵：

```sh
node scripts/fes-audit.mjs --check
```

## 2. Node 测试分组

`scripts/test-native.mjs` 会根据测试文件的实际导入闭包与环境变量读取，自动将每个 Node 测试归入单一执行组：

| 命令                        | 分组说明                                                                           | 私有资源要求                   |
| :-------------------------- | :--------------------------------------------------------------------------------- | :----------------------------- |
| `npm run test:js`           | 纯 JS 契约与 golden 测试，自动清除私有环境变量，使用自制 PE32 内存与固定 WASM 后端 | 无                             |
| `npm run test:oracle`       | 原生 EXE 及私有插件（E-mote / PPI DLL）行为回归                                    | 需配置环境变量，缺失时显式跳过 |
| `npm run test:differential` | 独立 JS 计算路径与原生 wrapper 逐项差分（含标量、向量/矩阵等）                     | 需对应 EXE，缺失时逐 ABI 跳过  |
| `npm test`                  | 运行全部测试组（缺失私有资源时报告跳过原因）                                       | 可选                           |
| `npm run test:full`         | 强制要求全部私有资源与 PPI 后端齐备，缺失则在执行前失败                            | 必需                           |

查看当前各文件所属分组：

```sh
node scripts/test-native.mjs --list
```

CI 将静态检查、原生库准备、Node 测试、三组浏览器测试及 standalone 构建拆为独立 job。
Node 使用四个文件分片并行执行，包含全部 JS、oracle 与 differential 分组，不按私有资源可用性删减测试：

```sh
npm test -- --shard 1/4 # 其余分片为 2/4、3/4、4/4
node scripts/test-native.mjs --shard 1/4 --list
```

分片按排序后的测试文件轮询分配；四片互不重叠，合起来覆盖完整文件集合，每片保留既有的
`--test-concurrency=4`。三组浏览器 job 复用匹配锁文件版本的 Playwright 官方镜像，预装 Chromium
及系统依赖。最终 `standalone` 汇总要求全部模块成功，随后保存完整已测源码树的发布复用证明；
发布阶段复用该次检查与原生库产物，详见 [构建与发布](releasing.md#ci-and-publication-order)。

核对全部计算 golden（需配置两份私有 EXE；可在末尾附加 `scalar`、`geometry` 等族名）：

```sh
node scripts/capture-native-calculations.mjs --check
```

完整私有 Node 验收前，需先构建 PPI 测试后端并设置经指纹校验的资源路径（两份 EXE 相邻目录需包含 `config/startup.xml`）：

```sh
python3 scripts/prepare-ppi-backend.py --emsdk /path/to/emsdk --jobs 2

CATSYSTEM2_ENGINE_EXE=/path/to/prepared-game/NEKOPARAvol3.exe \
CATSYSTEM2_SDK_EXE=/path/to/sdk/system/cs2_open.exe \
CATSYSTEM2_EMOTE_DLL=/path/to/emotedriver.dll \
CATSYSTEM2_PPI_FIXTURES=/path/to/ptclpi \
npm run test:full
```

分组判定与差分比较规则详见 [问题定位与差分](debugging.md#原生差分)。

## 3. Playwright 浏览器测试

默认配置位于根目录 [playwright.config.mjs](../playwright.config.mjs)，其余 9 个专项配置统一存放在 `config/playwright/` 目录中。已有本机浏览器可通过 `PLAYWRIGHT_CHROMIUM_EXECUTABLE=/absolute/path/to/chrome` 复用，否则执行 `npx playwright install chromium`。

### 3.1 公共浏览器套件（无私有游戏依赖）

```sh
npm run test:browser                                             # 默认公共套件（public / task-dump / emote-js / effekseer / graphics-device）
npx playwright test --config config/playwright/ppi.config.mjs    # PPI / PTCL 浏览器测试（需先 prepare-ppi-backend）
npx playwright test --config config/playwright/emote.config.mjs  # E-mote 与 VMR 浏览器测试
npx playwright test --config config/playwright/image.config.mjs  # 图像、位图、Tile/Trail 与区域/屏幕特效测试
npx playwright test --config config/playwright/text.config.mjs   # 文本、渲染预算与控件测试
npx playwright test --config config/playwright/capture.config.mjs # 截屏与图像命令测试
```

### 3.2 私有游戏与官方 SDK 回归套件

请勿将私有游戏、截图、存档或反编译数据库添加到本仓库。所有私有回归均通过本地只读开发服务器运行：

1. 启动游戏开发服务器并按需转换 WMV 影片：

   ```sh
   npm run prepare:media -- /path/to/prepared-game
   npm run dev -- --game /path/to/prepared-game --port 4101
   ```

2. 运行语料解码与浏览器回归：

   ```sh
   npm run corpus -- /path/to/prepared-game --decode --walk 01
   CAT2_GAME_URL=http://localhost:4101 npm run test:native-game
   CAT2_GAME_URL=http://localhost:4101 npm run test:game
   CAT2_GAME_URL=http://localhost:4101 npm run test:route
   ```

   - `corpus`：检查全部支持格式；`--decode` 解码所有 HG 帧与 PSB 模型；`--walk 01` 仅遍历脚本命令。
   - `test:native-game`（`config/playwright/native-game.config.mjs`）：启动原生 World 验证语言选择、标题、输入、checkpoint 恢复及原场景 PPI 粒子（可用 `-- --grep 'original scene particle'` 单跑）。
   - `test:game`（`config/playwright/game.config.mjs`）：验证 FES、CST、配置、原生存档与恢复。
   - `test:route`（`config/playwright/route.config.mjs`）：验证 14 章完整主线对白、影片播放/跳过与返回标题。测试已获资格的剧情 ED 跳过时，传入同源 checkpoint：

     ```sh
     CAT2_GAME_URL=http://localhost:4101 \
     CATSYSTEM2_ROUTE_ED_CHECKPOINT=/path/to/earned-pre-ed.cs2web \
     npm run test:route -- --grep 'earned ending'
     ```

3. 官方 SDK 4.01 独立回归（需另起端口挂载 SDK 的 `system` 目录）：

   ```sh
   npm run dev -- --port 4111 --game /path/to/sdk/system
   CAT2_SDK_URL=http://localhost:4111 npm run test:native-sdk
   ```

   鉴赏专项可用 `-- --grep 'registers and opens'` 单独运行。

### 3.3 进度门禁与完整模式说明

- `game` 与 `route` 默认采用仓库内已审核进度点（[tests/browser/progress-points.json](../tests/browser/progress-points.json)）控制日常耗时；传入 `CATSYSTEM2_FULL_ACCEPTANCE=1` 可移除进度停止并运行完整路径。
- `native-game` 与 `native-sdk` 保留 `fullyParallel: true` 且默认 `workers: 1`（各用例的浏览器 context、IndexedDB 与 World 隔离）；如需并发测量可显式传 `--workers 2`。
- 连续请求 300 帧或 3 分钟 World 帧未推进时将触发无进展保护并输出调用栈、CST 位置及最近 16 次 native 调用，详见 [时钟与预算说明](debugging.md#acceptance-clock-and-wall-budgets)。

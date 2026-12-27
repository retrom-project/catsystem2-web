# 当前现状与设计取舍

本文档记录 CatSystem2 Web 在 **`v0.16.x`**（基于 `v0.16.0` 及配套 `retrom-runtime`、`retrom` 主线）阶段的真实进展、已验证能力范围以及核心工程取舍，用于替代早期仅针对单样本（解包版 NEKOPARA Vol. 3）与 `v0.1.0` 交接前的阶段性描述。

## 1. 当前版本与上线状态

- **独立核心发布**：已迭代发布不可变版本至 `v0.16.0`，通过确定性构建产出 `catsystem2-web.tar.gz` 与 `catsystem2-web-LICENSE.txt`。
- **Retrom 集成状态**：已完成 `retrom-runtime` 正式源聚合与 Retrom 平台接入；CatSystem2 平台已在生产环境稳定运行，已上架 41 款跨代 CatSystem2 实机作品（涵盖 `2.3.3.1` 至 `2.6.1.92` 及动态推导版本），覆盖导入、汉化/码表补丁切换、进游、存读档与验收审批。
- **质量与契约自动化**：`npm run check` 已串联零 EXE 地址门禁、各子系统边界检查（含 `scripts/check-text-hook-boundary.mjs`）、FES/CST 契约台账一致性（`scripts/fes-audit.mjs --check`）与 Native ABI / PPI 统计及正文防漂移校验（`scripts/native-abi-docs.mjs --check`）。

## 2. 当前支持范围与关键能力

### 2.1 多版本 ABI 与游戏准入

引擎不再局限于最初的 5 个精确 PE 样本，而是形成了“显式登记 + 动态推导”的两层 ABI 机制：

- **16 个显式登记 Profile（覆盖 14 个引擎版本）**：`2.5.3.19`、`2.6.1.23`、`2.6.1.37`、`2.6.1.39`、`2.6.1.58`、`2.6.1.63`、`2.6.1.67`、`2.6.1.68`、`2.6.1.73`、`2.6.1.74`（双 Profile）、`2.6.1.76`、`2.6.1.80`、`2.6.1.90`、`2.6.1.92`（双 Profile），共涵盖 1,013 个主语义（含已恢复的 `Main 688`、`.74`/`.76` 升格槽位及传统引擎扩展语义）与 17,772 个静态登记槽位（详见 [native-abi-data.md](native/native-abi-data.md)）。
- **未登记小版本动态推导（`2.3.x` / `2.5.x` / `2.6.x`）**：对未显式登记的 `2.3.x` / `2.5.x` / `2.6.x` 普通未加壳 EXE，支持通过 PE 静态锚点分析自动推导运行时 ABI 与结构布局，并保留安全校验边界。其中新增三个早期版本动态家族（均采用 43 槽 Generic 表与紧凑配置块）：
  - **`2.5.2.x`（Family 6）**：`2856/32/24/12` 配置块、`startup.xml`、可选 `kcTask3DView`（kind 42）与 `kcTaskChangeWP`（kind 43，`Main 600/601`）、`kcTaskStringPlane2`（kind 45）、`Slider`（kind 41）、`MesList`（kind 44）及紧凑 188 字节文字配置包。
  - **`2.5.1.x`（Family 7）**：`1320/32/24/12` 配置块、`startup.ini` / `setup.ini`、传统 `.anm` 保留动画槽位（`Main 429/432/439/464`）、可选 `kcTask3DView`（kind 42）、`Slider`（kind 41）与 `MesList`（kind 43）。
  - **`2.3.x`（Family 8）**：`1172/32/24/12` 配置块、`startup.ini` / `setup.ini`、无 FES / 无 3DView、`Main 2` 分类注册及传统 `.anm` 槽位（`Main 429/432/439`）。
- **补丁、传统配置与归档读取**：支持已安装的 `.int`、`update*.int` 补丁叠加优先级和松散资源布局，过滤非 KIF 辅助 `.int` 文件，并基于 EXE 中 `V_CODE2` 资源按需解密 KIF；支持将传统 Shift_JIS 编码的 `startup.ini` 与 `setup.ini` 解析为统一 `NativeXMLNode` 配置树（偏好持久化沿用 `setup.xml`）。`.FWP` 安装介质须先经原安装器处理，不作为运行资源；缺少对应安装产物时给出安装后导入的启动错误。

### 2.2 本地化、UI 与子系统完整度

- **多编码文本、字体与外部 TextHook**：支持 Shift_JIS、GBK、Big5、UTF-8 自动识别与解码（含 `startup.xml`、`startup.ini`、FES 面板 SSTR、`NVSTRING8`、UIF `text-codepage.bin` 码表映射、覆盖/更新 CST 优先检测与 `%LANG%` 元数据），内置 CJK 字体回退链并保持字形基线与外轮廓完整；支持 `RTXTTHK1` 零延迟外部翻译挂载、防冲突 CST `byId` 溯源链（含便携 checkpoint 冷启动恢复）、严格 fail-fast UTF-8 校验、`fontPriority` CJK 字体优先策略、`userfont` 自定义字形图在 Unicode 模式下的窄字符反向查表（`lookupNarrowCharacterMap`，覆盖 kind 8 `glyphMap` 与 kind 45/48/49 `fontImages`，缺图空格回退统一为 `U+3000`），以及 `2.3.x`/`2.5.1.x` 传统图集整数像素原点重采样（`legacyGlyphPixelOrigin`）与 `2.5.2.x` 紧凑文字包字段边界保护（`textPacketHasBackendWord`）（详见 [text-hook.md](subsystems/text-hook.md)）。
- **3D 场景引擎（`kcTask3DView`）与传统交互**：纯 WebGL2 实现 kind 42 `kcTask3DView` 场景引擎，覆盖 27 个 Main ABI 槽位、`kxs\0`（zlib COLLADA 1.4.1）场景图、`.shd` 双通道（不透明/透明）渲染、公告板、`TexLight` 聚光投影、线性雾、高光与材质色覆盖，经共享 `StageRenderer` / `ParticlesGL` FBO 严格按 priority Z 序与 2D 图层混排，并支持 `0x824` 字节 `Main 575/576` 状态块持久化、`snapshot`/`restore` 与 WebGL 上下文丢失重建（详见 [view3d.md](subsystems/view3d.md)）；同步补齐 `2.5.1.x`/`2.5.2.x` FES `BUTTON lock` 区域冻结语义（`fes.buttonLockFreezesRegion`）与传统 `.anm` 保留动画。
- **E-mote / PPI / Effekseer**：纯 JS 运行时完整承接；PPI 覆盖 135 个插件算法（含 16 个命名兼容变体、157 份已验 DLL 版本指纹）；E-mote 登记 5 份已验 `emotedriver.dll` 构建指纹（含 PR #57 新增 4 份），支持动态提取 PSB v2 `xorshift128` 密钥、多图集 PSZ Worker 解码与 M2 CPU 文档 LRU；Effekseer 经 `mesh-batch.mjs` / `EffekseerTaskGPU` 接入共享 StageRenderer GPU，并完成 WebGL 上下文丢失与重建全链路恢复（`CL-1..CL-4`）；支持 `2.6.1.90/92` Camera task（kind 65）、FES `TIPS`（type 41）与 `getexvar`/`setexvar`。
- **原生交互与存档闭环**：实现舞台内自绘 5 参数 `input_text` 弹窗（不抢占宿主顶栏退出交互），打通原生存档槽、快速存读档、便携 checkpoint（保留 `RTXTTHK1` `byId` 溯源）、IndexedDB 配额不足时的自动回收，以及无黑屏的存档缩略图捕获；缺失过渡遮罩或视频素材时按受控降级与诊断路径处理，不污染后续帧或渲染管线。

### 2.3 已完成的关键性能与内存优化

- **启动与后台 Worker 卸载**：延迟加载字体、批量读取 `EmoteProfiles`、并行打开 KIF 归档、O(1) 文件名 MT19937、展开 Blowfish、延迟 ABI 解析与按需分配 `OffscreenCanvas`；全引擎版本解除场景 Worker 门控，支持多图集 PSZ、`img_jpg` 与 24-bit HG3 后台预解码，以及 M2 CPU 文档 LRU（上限 3 份 / 192 MiB）。
- **渲染与合成**：优化 WebGL2 纹理上传/所有权检查与同步停顿、拆分极简 2D Shader、直出 Canvas、双缓冲 retained draw、行级内联 32-bit 混合、16-bit 抖动增量上传、消除像素滤镜逐像素分配、缓存细分网格并跳过空闲快照与按 revision 追踪 `>2 MiB` 图层；完善 WebGL Context Loss/Restore 恢复（`CL-1..CL-4`）。
- **音频与内存**：静态循环音频切换至 WebAudio 硬件循环（`AudioBufferSourceNode.loop`），MS-ADPCM 流式续填实现采样级精确边界衔接；惰性 PCM 解码、解析后释放 PSB 原始字节缓冲、清理启动期 EXE 临时缓存。
- **按需 I/O 协同**：在 `retrom-runtime` 侧统一采用 **256 KiB** 分块 `archiveFetchPolicy`（并同步推广至所有 8 个视觉小说核心），兼顾冷启动吞吐与随机跳转延迟。

## 3. 核心设计取舍与明确非目标

以下取舍决定了当前维护策略，避免在低收益方向上过度工程化：

### 3.1 从“全槽位穷举逆向证明”转向“真实游戏问题驱动”

早期阶段围绕 5 个精确 PE 建立了数千个消息槽位的逐项逆向台账（见 [历史交接快照](archive/handoff-20261128/remaining-work.md)）。其中仍有部分低频消息（如 `exact23` 少数 active RT、冷门音频/空间/半秒缓冲续填边界 `halfPCM` 路径、完整原生 `App0` 构造析构、桌面作者/导出类工具槽位及 `plugin693` 等）处于 guard 状态。

- **取舍**：不再为了清空台账中的未证槽位而专门立项补齐冷门实现；**保留未知/未支持消息的 fail-fast 报错边界**（绝不静默返回 0 掩盖缺陷），只有后续新导入的真实游戏实际命中某个 guard 时，再按需补实现与回归测试。
- **理由**：当前已覆盖 41 款跨代实机作品（`2.3.3.1`～`2.6.1.92`）及 NEKOPARA Vol. 3 / SDK 4.01，继续穷举冷门槽位的边际投入产出比极低。

### 3.2 不在浏览器中模拟原生 Win32 多线程预载（`CRITICAL_SECTION` 搬移）

原生引擎的 enabled preload 依赖复制/搬移 Windows `CRITICAL_SECTION` 与后台线程状态机。

- **取舍**：保持安全边界，不在 JS 中伪造或硬模拟原生线程锁搬移。
- **理由**：Web 侧已通过并行 KIF 打开、256 KiB Content I/O 分块预读与惰性字体/PCM 解码在架构层面解决了加载卡顿，收益更高且更稳定。

### 3.3 保持 VM `Main27` 扩展段数值偏移语义

`Main27` 返回的是 VM 扩展段数值偏移而非 C 进程指针；非 LIFO 释放时原生静态逻辑本身会按当前链表压缩偏移而不保留空洞（详见 [native-guest-memory.md](native/native-guest-memory.md)）。

- **取舍**：保持与原生一致的 VM 规则，不做 Web 特有的 allocator 改写或私有 schema 分叉。

### 3.4 严格隔离普通运行时与 `oracle/`

- **取舍**：普通构建产物（`dist/` 与 release 归档）严禁包含原 EXE 内部地址、x86/Unicorn 执行器、原 DLL 加载器或游戏专用白名单特判，由 `npm run check` 强制实行零执行依赖门禁。
- **理由**：保证核心的通用性、可维护性与开源合规边界（MPL-2.0），将原生二进制执行严格限制在离线取证与差分测试中。

### 3.5 不在引擎内为外部驱动缺陷或加壳特例做脆弱变通

- **Linux Chromium 硬件视频解码 context loss**（Intel UHD730 VA-API → SharedImage）：纯 HTML `<video>` 即可复现，属浏览器/驱动层问题；引擎保持软件视频路径可用，不引入绕过驱动的脆弱 hack。
- **加壳/加密保护 EXE**（如交接记录中的 `wrapped 638e…`）：当前动态 ABI 推导面向标准未加壳 PE；若未来遇到加壳作品，按个案评估输入准备策略，不破坏通用准入契约。
- **历史冻结实验原型**（`hot-chain own8`、`zero-border/50MB`、`prepared/resident/worker`）：原实验已被证无收益或撤回，且新渲染/IO 优化已达成实际流畅体验，不复活旧实验分支。

### 3.6 `v0.16.0` 已知实现边界（透明约束）

- **`kcTask3DView` 点光源与原型二进制 `KXS\0`**：场景图解析并收集 COLLADA 点光源用于 `.shd` `TYPE` 位掩码匹配，当前统一 WebGL2 着色器实现环境光、平行光、高光与 `TexLight` 聚光投影，尚未包含点光源距离衰减着色；未压缩二进制原型 `KXS\0` 容器显式抛出 `UnsupportedKXSFormatError`（详见 [view3d.md](subsystems/view3d.md)）。
- **`setup.ini` 兼容读取与 `setup.xml` 持久化**：`startup.ini` 与既有 `setup.ini` 均可按 Shift_JIS 解析加载，运行时保存的用户偏好统一写入 `setup.xml` 存储契约，不回写 Windows INI 文件。
- **`kcTaskNetwork` 网络槽位**：传统动态家族（`2.3.x` / `2.5.1.x` / `2.5.2.x`）中的网络槽位集合（`LEGACY_NETWORK_MAIN_SLOTS`）保持 fail-closed 未知状态，不在浏览器运行时中模拟原生局域网/网络任务。

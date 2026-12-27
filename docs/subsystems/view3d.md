# 3D 场景引擎（`kcTask3DView`）

CatSystem2 Web 通过纯 JavaScript / WebGL2 实现传统 CatSystem2 的 3D 场景任务（`kcTask3DView`，任务类型 `VIEW3D_TASK_KIND = 42`），用于支持 `2.5.1.x` 与 `2.5.2.x` 等包含 3D 场景能力的动态派生 ABI。渲染直接复用 `StageRenderer` / `ParticlesGL` 的共享 WebGL2 上下文与目标 FBO，不新建独立 `<canvas>` 或并行渲染设备。

## 1. 模块划分与能力门控

| 模块                                                     | 职责                                                                                                   |
| :------------------------------------------------------- | :----------------------------------------------------------------------------------------------------- |
| [src/native/view3d.mjs](../../src/native/view3d.mjs)     | `NativeView3D` 资产管理器、`View3DTask`（kind 42 任务生命周期与消息分派）及 27 个 Main ABI 槽位注册    |
| [src/view3d/kxs.mjs](../../src/view3d/kxs.mjs)           | `.kxs` 容器解压（`kxs\0` zlib / 明文 COLLADA XML）与 COLLADA 1.4.1 DOM/资产解析                        |
| [src/view3d/shd.mjs](../../src/view3d/shd.mjs)           | `.shd` 二进制着色器容器解析、`TYPE` 位掩码匹配、渲染状态推导与内建 `DEFAULT_COMMON_SHADER`             |
| [src/view3d/scene.mjs](../../src/view3d/scene.mjs)       | CPU 场景图、节点/相机/灯光变换、关键帧动画求值、覆盖状态、`0x824` 字节状态块编解码与 checkpoint        |
| [src/view3d/renderer.mjs](../../src/view3d/renderer.mjs) | `View3DRendererGL` 借用 WebGL2 渲染器（统一 GLSL 300 es 着色器、VAO/纹理缓存、双通道提交与上下文恢复） |
| [src/view3d/math.mjs](../../src/view3d/math.mjs)         | 右手系矩阵/四元数、透视/正交投影、Y/XYZ 公告板矩阵及动画曲线插值                                       |

能力启用受 `abi.capabilities.view3dTask` 控制：

- `installNativeView3D(world)` 仅在 `abi.capabilities.view3dTask` 为真时注册 kind 42 任务工厂与 Main 槽位；
- 若在不支持 3DView 的 ABI 上请求创建 kind 42 任务，`createView3DTask()` 会发出 `view3d-unsupported-abi` 诊断并快速失败抛出异常；
- 单个 Main 槽位若在当前 ABI 表中标记为 `unknown`，同样跳过注册以维持 fail-closed 边界。

## 2. Main ABI 槽位与任务消息契约

`NATIVE_VIEW3D_SLOT_IDS` 覆盖 27 个 Main 槽位（`543..556`、`559..563`、`573..576`、`578..581`），通过 `world.sendEngine` 将请求转发为目标 `View3DTask` 的引擎消息 `base + offset`（其中 `base` 取自 `abi.messages.view3dBase`，默认 `DEFAULT_VIEW3D_MESSAGE_BASE = 0x12c`）。

|   Main 槽位   | 参数数 | 控制码 | 消息偏移（`VIEW3D_MESSAGE_OFFSETS`） | 语义说明                                                                                  |
| :-----------: | :----: | :----: | :----------------------------------- | :---------------------------------------------------------------------------------------- |
|     `543`     |   3    |  `2`   | `INIT_CONFIG (0)` → `LOAD_SCENE (1)` | 先按 float32 位型写入场景 `priority`，再加载基础 `.kxs` 场景（分类 9 / `kxs.int`）        |
|     `544`     |   4    |  `2`   | `ATTACH_MODEL (2)`                   | 将子模型 `.kxs`（分类 10 回退分类 9）挂接到目标节点                                       |
|     `545`     |   2    |  `2`   | `DELETE_NODE (3)`                    | 按原始字符串删除指定节点                                                                  |
|     `546`     |   2    |  `2`   | `LEGACY_MODE (9)`                    | 传统模式槽位（当前按 `nativeUnhandled` 保留）                                             |
|     `547`     |   2    |  `2`   | `SELECT_CAMERA (8)`                  | 按名称切换活动相机节点（自动切换关联相机节点可见性）                                      |
|     `548`     |   2    |  `2`   | `SET_FLAG (6)`                       | 设置 3D 场景标志位                                                                        |
|     `549`     |   1    |  `1`   | `GET_FLAG (7)`                       | 读取 3D 场景标志位（返回 `u32`）                                                          |
|     `550`     |   3    |  `2`   | `SET_VISIBLE (4)`                    | 设置节点可见性                                                                            |
|     `551`     |   2    |  `1`   | `GET_VISIBLE (5)`                    | 查询节点可见性（返回 `0`/`1`）                                                            |
| `552` / `559` |   3    |  `2`   | `REPARENT_NAME (10)`                 | 按名称重新设置子节点父级                                                                  |
|     `553`     |   3    |  `2`   | `PLAY_ANIM (22)`                     | 以当前任务时钟启动节点/相机动画并指定持续帧数                                             |
|     `554`     |   2    |  `1`   | `GET_ANIM_PLAYING (23)`              | 查询节点/相机动画是否仍在播放（用于 `wait anm3d` 等等待逻辑）                             |
|     `555`     |   2    |  `1`   | `GET_ANIM_ELAPSED (25)`              | 查询动画已播放时钟帧数                                                                    |
|     `556`     |   3    |  `2`   | `SEEK_ANIM (24)`                     | 按帧偏移定位动画进度                                                                      |
|     `560`     |   5    |  `2`   | `SET_OFFSET (11)`                    | 读取位置/缩放四元数向量及 4×4 旋转矩阵，转为 `(pos, scale, quat)` 节点偏移                |
|     `561`     |   5    |  `2`   | `LEGACY_OFFSET (12)`                 | 传统偏移槽位（当前按 `nativeUnhandled` 保留）                                             |
|     `562`     |   3    |  `2`   | `REPARENT_DIRECT (13)`               | 直接节点重挂载                                                                            |
|     `563`     |   3    |  `2`   | `SET_GLOBAL_TEX (14)`                | 绑定全局纹理槽位（槽位 0 对应 `TexLight` 投影贴图 `tlts`）                                |
|     `573`     |   2    |  `2`   | `CLEAR_GLOBAL_TEX (15)`              | 清除全局纹理槽位                                                                          |
|     `574`     |   3    |  `2`   | `SET_SHADER (16)`                    | 覆盖指定节点或材质使用的 `.shd` 着色器名称                                                |
|     `575`     |   3    |  `1`   | `SAVE_STATE (27)`                    | 导出 `0x824` 字节状态块并写入指定 `global-file` 句柄记录                                  |
|     `576`     |   3    |  `1`   | `LOAD_STATE (26)`                    | 从 `global-file` 句柄读取 `0x824` 字节状态块并恢复纹理/着色器覆盖（详见下文分派规则）     |
|     `578`     |   4    |  `2`   | `SET_FOG (17)`                       | 设置雾颜色与线性起止距离（`w = (start & 0xffff) \| ((end & 0xffff) << 16)`，`l = color`） |
|     `579`     |   3    |  `2`   | `SET_MAT_COLOR (18)`                 | 设置材质漫反射色（压缩 `AABBGGRR` 32 位词）                                               |
|     `580`     |   2    |  `1`   | `GET_MAT_COLOR (19)`                 | 读取材质漫反射色（默认 `0xffffffff`）                                                     |
|     `581`     |   1    |  `2`   | `FORCE_UPDATE (20)`                  | 强制在当前任务时钟刷新全场景变换矩阵                                                      |

> **关键分派规则（`Main 576` 共享槽位）**：在传统 ABI 中，`Main 576` 既可能针对 kind 42 `View3DTask` 加载状态块，也可能被脚本以非 3DView 任务句柄或目标 `0` 调用走常规持久化路径。`installNativeView3DCommands()` 在检测到 `targetRecord === null` 或 `targetRecord.kind !== 42` 时，自动回退调用先前注册的处理器或 `nativePersistence(576, ...)`，不劫持普通持久化逻辑。

## 3. `.kxs` 格式与 COLLADA 1.4.1 场景图

### 3.1 容器解压（`decompressKXS`）

1. **压缩 COLLADA 容器（`kxs\0`）**：头部 12 字节依次为魔数 `6B 78 73 00`、小端 `u32 uncompressedSize`、小端 `u32 compressedSize`，后续为标准 zlib 压缩流，解压为 UTF-8 COLLADA 1.4.1 XML。
2. **明文 COLLADA XML**：当输入以 `<?xml` 或 `<COLLADA` 开头（允许 UTF-8 BOM）时直接解析。
3. **原型二进制容器（`KXS\0`）**：魔数 `4B 58 53 00` 属于未支持的二进制原型格式，解析器显式抛出 `UnsupportedKXSFormatError`。

### 3.2 COLLADA 1.4.1 解析与场景语义

- **几何（`library_geometries`）**：解析顶点位置、法线与主纹理坐标，构建交错 8-float 顶点流（`KXS_FVF_XYZ_NORMAL_TEX1 = 0x112`：`pos[3] + normal[3] + uv[2]`）与 `Uint32` 索引。
- **材质与纹理（`library_images` / `library_effects` / `library_materials`）**：按分类挂载顺序（`image.int` / 散列资源）经 `openImage` 解码 `hg3`、`hg2`、`png`、`bmp`、`jpg`、`webp` 等贴图；保留漫反射色、高光色、反射率、透明通道标记及材质级 `.shd` 名称。
- **相机与灯光（`library_cameras` / `library_lights` / `library_visual_scenes`）**：
  - 透视投影始终采用实际视口宽高比（忽略 COLLADA `<aspect_ratio>`），`znear` 下限钳制为 `1.0`；支持正交投影。
  - 首次注册的相机默认激活且可见，后续相机节点默认隐藏，从而避免未选中相机节点下挂载的聚光灯提前参与照明。
  - 灯光遍历仅收集可见节点树下的 `ambient`（type 1）、`directional`（type 2）、`point`（type 3）与 `spot`（type 4）；聚光灯基于节点姿态构建 `spotVP` 投影矩阵供 `TexLight` 使用。
- **动画与时钟（`library_animations`）**：
  - 通道同时按 `targetId`（`/` 之前）与 `samplerTargetName`（`.` 之前）匹配节点及相机，支持关键帧曲线插值。
  - 动画进度由任务有效帧时钟 `effectiveFrame - pausedFrames` 驱动，与暂停帧数解耦。
- **着色器名称优先级**：解析网格着色器时严格按 `node.shaderOverride → node.shaderName → material.shaderOverride → material.shaderName → 'Common'` 顺序回退。

## 4. `.shd` 着色器容器与双通道 WebGL2 管线

### 4.1 `.shd` 二进制解析与 `TYPE` 组选择（`src/view3d/shd.mjs`）

`.shd` 文件以魔数 `SHD\0` 与 `u32 sectionCount` 开头，随后为每项 24 字节的段表（16 字节 ASCII 段名 + `u32 lineCount` + `u32 dataOffset`），每段内容由 NUL 分隔的 ASCII 行组成。解析器同时支持：

- **多组模式（`SHADER` 段含 `GROUP=`）**：按组关联各自的 `INPUT`、`VS`、`EFFECT` 段与 32 位 `TYPE` 位掩码；
- **传统单组模式**：直接读取 `INPUT`、`EFFECT`、`SOURCE_V`/`SOURCE` 段并合成兼容掩码；
- **缺失回退**：`shd.int` 缺失目标文件时回退至内建 `DEFAULT_COMMON_SHADER`（覆盖无光/平行光与有/无主贴图 4 组配置）。

`buildShaderTypeKey()` 按以下位布局构造 32 位选择键：

- Bit `0`：`XYZ` 顶点位置（`0x01`）
- Bit `1`：`NORMAL` 法线（`0x02`）
- Bits `4..7`：有效纹理数 `min(meshTex, texCount)`
- Bits `16..19`：平行光数量
- Bits `20..23`：聚光灯数量
- Bits `24..27`：点光源数量

`selectShaderGroup()` 先精确匹配 `typeMask === key`，未命中时保留顶点与纹理位（低 8 位）忽略光源位回退，仍未命中时使用第 0 组。

### 4.2 统一 WebGL2 GLSL 300 es 渲染与双通道提交（`src/view3d/renderer.mjs`）

`analyzeVertexSource()` 静态分析 `INPUT` 常量绑定、真实引用的寄存器 `cN`、`EFFECT` 渲染状态与顶点指令，映射为 `View3DRendererGL` 统一 GLSL 300 es 着色器的组合参数：

- **公告板模式（`billboardMode`）**：支持 `none`（常规 `VP * World`）、`Y` 轴公告板（`buildBillboardY`）与 `XYZ` 全向公告板（`buildBillboardXYZ`）。
- **光照模式（`uLightingMode 0..5`）**：覆盖 `ambient * diffuse`、直出 `diffuse`、单平行光 `N·(-L)` 漫反射，以及 Blinn-Phong 高光（`specFactor = pow(ndh, clamp(32.0 - 32.0 * reflectivity, -128.0, 128.0))`）。
- **投影纹理光（`TexLight` / `tlts`）**：当启用 `useTexLight` 且存在聚光灯与全局槽位 0 贴图时，顶点着色器经 `uSpotMvp` 计算投影 UV（`vUV1 = sClip.xy / sClip.w * 0.5 + 0.5`），片元着色器从纹理单元 1（`CLAMP_TO_EDGE`）采样调制 RGB（以及配置允许时的 Alpha）。
- **雾效（`uFogMode`）**：支持无雾（`0`）、顶点黑雾乘法衰减（`1`，对应 `FogB`/`TexLightFogB`）与硬件着色线性雾混合（`2`，对应 `FogEnable = true`）。
- **混合、Alpha 测试与双通道顺序**：
  - 渲染帧按节点或材质的 `isAlphaPass` 分为 **Pass 0（不透明）** 与 **Pass 1（透明）** 顺序提交；
  - 支持 Alpha 测试（`cur.a < uAlphaRef` 丢弃）、常规 Alpha 混合（`SRC_ALPHA / ONE_MINUS_SRC_ALPHA`）与加色混合（`SRC_ALPHA / ONE`）。

## 5. 与共享 `StageRenderer` 集成及上下文恢复

1. **Priority Z 序合成**：`View3DTask.initialize()` 通过 `world.graphics.customGraph(record, { width, height, drawGPU, queryDraw })` 注册绘制回调；`#syncPlanePriority()` 将场景 `priority` 写入关联图的 `MOTION_ABI.base` Z 分量，使 3D 场景严格按 CatSystem2 priority 夹在任意 2D 背景、立绘、消息窗与屏幕特效之间合成。
2. **Top-down FBO 坐标与绕序对齐**：
   - `StageRenderer` 目标 FBO 为 top-down（Y 轴向下），顶点着色器将 `gl_Position.y` 取反并施加半像素修正，同时将 D3D9 深度 `[0, w]` 重映射为 WebGL NDC `[-w, w]`（`2.0 * proj.z - proj.w`）；
   - 因 Y 翻转镜像了三角形屏幕绕序，面剔除映射为：`CullMode = CW → gl.FRONT`、`CCW → gl.BACK`、`None → disable(CULL_FACE)`（`gl.frontFace(gl.CCW)`）。
3. **深度缓冲与 GL 绑定隔离**：
   - 绘制前调用 `gpu.captureBindings`（或在无封装环境下使用回退状态守卫）记录并最终在 `finally` 中完整恢复程序、VAO、缓冲、纹理单元、FBO、视口、深度/裁剪/混合与解包状态；
   - 仅清理 `DEPTH_BUFFER_BIT`（不清除已绘制的低优先级 2D 颜色缓冲）：Pass 0 之前清深度确保 3D 自身深度测试正确，Pass 1 之后再次清深度以免残留深度值影响更高优先级的 2D 图层。
4. **WebGL 上下文丢失与重建**：
   - `View3DTask.beforeDrawChildren()` 监控 `world.graphics.device` 的 `status` 与 `generation`：在 `not-reset`/`lost`/`rebuilding` 期间暂停绘制并置位 `pendingReset`，待设备回到 `ready` 或代际号递增后重新置 `dirtyFlag = 1`；
   - `View3DRendererGL.#ensureContext(gpu)` 在检测到上下文或代际变化时直接丢弃旧上下文句柄（不对已失活上下文调用 `gl.delete*`），并重建着色器程序、1×1 白色回退纹理及按需缓存的网格 VAO 与纹理对象。

## 6. 状态序列化与便携 Checkpoint

### 6.1 `0x824` 字节原生状态块（`Main 575` / `Main 576`）

`View3DScene.saveOverridesBlock()` 与 `parseOverridesBlock()` 实现固定 `0x824`（2,084）字节小端二进制记录，通过 `global-file` 句柄存取：

| 偏移    |      长度 | 字段            | 说明                                                            |
| :------ | --------: | :-------------- | :-------------------------------------------------------------- |
| `0x000` |       `4` | `size`          | 固定为 `0x00000824`（校验失败时 `LOAD_STATE` 返回 `0`）         |
| `0x004` |      `32` | `tltsTexName`   | 定长 NUL 结尾 ASCII，全局槽位 0 `TexLight` 纹理名               |
| `0x024` | `32 × 64` | `overrides[32]` | 最多 32 条 `(target[32], shader[32])` 定长 ASCII 着色器覆盖记录 |

加载状态块时先清空既有全局纹理与着色器覆盖，再按序重新异步加载纹理与 `.shd` 资产并应用覆盖。

### 6.2 便携 World Checkpoint（`snapshot` / `restore`）

- `View3DTask.snapshot()` 仅序列化纯数据结构：任务字段（`priority`、`active`、`dirtyFlag`、`lastDrawnTime`、`texDir`、`shdDir`、`pendingReset`）、`View3DScene.snapshot()`（基础与附加模型路径、删除/重挂载历史、活动相机、修改过的节点可见性/偏移/着色器/动画进度与相机参数、材质漫反射色与着色器覆盖、全局 `tlts` 名与雾参数）以及关联 `plane` 状态；**不保存任何 WebGL 句柄、VBO/VAO 或解压后的大网格缓存**。
- `View3DTask.restore(saved)` 重新加载基础模型、附加子模型、全局纹理与覆盖着色器后，调用 `scene.restoreState(saved.scene)` 与 `scene.update(lastDrawnTime, true)` 还原完整场景状态，并同步 `plane` 优先级注册。

## 7. 当前实现边界

- **点光源着色**：`#collectLights()` 已收集 COLLADA `point` 光源并将其数量计入 `buildShaderTypeKey`（用于 `.shd` 组选择），但当前统一 WebGL2 着色器仅实现了环境光、首盏平行光（`uDirLight0`）、高光与首盏聚光投影（`uSpotMvp` / `tlts`），尚未实现点光源距离衰减着色。
- **二进制原型 `KXS\0` 容器**：仅支持 zlib 压缩 COLLADA（`kxs\0`）与明文 XML；二进制 `KXS\0` 头部会快速失败并抛出 `UnsupportedKXSFormatError`。
- **传统未实现偏移**：`LEGACY_MODE`（`Main 546`）、`LEGACY_OFFSET`（`Main 561`）与 `UNUSED_21` 保持 `nativeUnhandled` 边界。

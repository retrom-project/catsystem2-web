# Native 契约与行为参考库

本目录收录 CatSystem2 Web 对原生引擎 ABI、消息签名、各领域行为与平台边界的详细契约说明（共 94 篇）。返回文档总索引请见 [docs/README.md](../README.md)。

## 1. ABI、签名、准入与 Oracle 边界

- [Native 契约与证据总览](native-compatibility.md)
- [Native 语义目录与引擎注册数据](native-abi-data.md)
- [Native 签名声明规范](native-signatures.md)
- [Native 构建准入规则](native-abi-acceptance.md)
- [未登记构建的 ABI 执行观察](native-abi-observation.md)
- [离线 ABI 勘测](native-abi-survey.md)
- [普通产品运行时与显式 Oracle 边界](native-oracle-boundary.md)
- [Domain 4 ABI 审阅](native-domain4-review.md)
- [Domain 5 实现审阅](native-domain5-review.md)
- [SDK 标准槽位审阅与随机流](native-standard-review.md)

## 2. 启动、配置、时钟与平台服务

- [启动资源校验](native-startup-resources.md)
- [启动 Blowfish 加密原语](native-startup-blowfish.md)
- [配置查询接口](native-configuration-queries.md)
- [偏好设置 XML](native-preferences.md)
- [XML 文本所有权](native-xml.md)
- [默认 Settings 字体字节](native-default-font.md)
- [系统时钟](native-clock.md)
- [帧节奏控制（Frame Pacing）](native-frame-pacing.md)
- [星期辅助计算](native-calendar.md)
- [注册表接口](native-registry.md)
- [Windows 平台边界](native-windows-platform.md)
- [Steam 状态接口](native-steam.md)
- [窗口命令](native-window-commands.md)

## 3. 脚本、任务、内存与基础数学

- [脚本任务与调试](native-script-tasks.md)
- [任务命令](native-task-commands.md)
- [任务引擎消息](native-engine-messages.md)
- [任务树转储](native-task-dump.md)
- [VM 扩展段内存](native-guest-memory.md)
- [参数解码器](native-arguments.md)
- [标量数学](native-scalar-math.md)
- [向量与矩阵计算](native-vector-matrix.md)
- [矩形（RECT）接口](native-rectangles.md)
- [视图几何（JS 持有）](native-view-geometry.md)
- [SDK JavaScript 接口](native-javascript.md)
- [内置麻将规则（Tile Game）](native-tile-game.md)

## 4. 文本、字符集、字符串与输入

- [JavaScript 文本执行](native-text.md)
- [字符串处理](native-strings.md)
- [系统语言与全局字符串表](native-global-strings.md)
- [UTF-8 剪贴板与诊断输出](native-unicode-output.md)
- [Windows 多字节输入转换](native-multibyte.md)
- [Windows 宽字符输出转换](native-widechar.md)
- [角色名与声调表](native-character-names.md)
- [输入契约](native-input.md)
- [Plane 注册、输入归属与滚轮复位](native-input-commands.md)
- [Plane 与 Input SDK 命令](native-plane-sdk.md)

## 5. FES 任务、界面对象与控件

- [FES 任务协议](native-fes-task.md)
- [FES 对象模型](native-fes-objects.md)
- [FES 源码边界](native-fes-source.md)
- [FES 滚动条与滑块控件](native-fes-controls.md)
- [FES 数据对象](native-fes-data.md)
- [FES 转场效果模型](native-fes-effects.md)
- [FES 图像与 CPU 保留绘制](native-fes-images.md)
- [FES 历史日志视口](native-fes-log.md)
- [FES Plane 与区域转场](native-fes-planes.md)
- [FES 背景色调表](native-fes-tone-table.md)
- [FES 系统语音选择](native-fes-system-voice.md)
- [FES Steam 命令](native-fes-steam.md)

## 6. 图形、位图、渲染源与特效

- [图形与 VRAM 页面](native-graphics.md)
- [保留绘制命令](native-draw-commands.md)
- [任务绘制前导阶段](native-draw-phase.md)
- [SDK 2.6.1.23 保留绘制契约](native-sdk23-draw.md)
- [持久化位图与原生操作](native-bitmap-memory.md)
- [位图生成器与脚本所有权](native-bitmap-factories.md)
- [图像所有权管理](native-image-owners.md)
- [图像数据缓冲资源](native-data-buffers.md)
- [图像传输与滤镜命令](native-image-commands.md)
- [选择器图像合成](native-image-composite.md)
- [ANM 文件存在性查询](native-image-file.md)
- [渲染源数组](native-render-sources.md)
- [平铺 SimplePlane（Tile Plane）](native-tile-plane.md)
- [D3D9 线段绘制](native-d3d-lines.md)
- [屏幕特效](native-screen-effects.md)
- [KCS 屏幕特效命令](native-effect-commands.md)
- [区域特效控制](native-area-effects.md)
- [截屏与帧录制](native-screen-capture.md)

## 7. 音视频、E-mote 动作与粒子任务

- [声音时序与 Bank 命令](native-sound-clock.md)
- [影片播放与控制](native-movies.md)
- [M2 / E-mote Native 命令族](native-emote.md)
- [动作管理器 Checkpoint](native-motion-checkpoints.md)
- [Particle 粒子任务](native-particle-tasks.md)
- [JavaScript PPI 宿主](native-ppi.md)

## 8. 资源搜索、存档、鉴赏与数据结构

- [资源搜索规则](native-resource-search.md)
- [资源命名与逗号字段选择](native-resource-selection.md)
- [资源预加载缓存](native-resource-cache.md)
- [名称表与文件名规则](native-name-tables.md)
- [原生存档槽](native-save-slots.md)
- [场景局部 Checkpoint](native-scene-checkpoints.md)
- [场景历史游标窗口](native-history-cursors.md)
- [二进制鉴赏表（Gallery）](native-gallery-tables.md)
- [已编译数据库资源与标志](native-databases.md)
- [已编译内容数据库对象](native-content-databases.md)
- [分节键值文本表](native-section-tables.md)
- [脚本可见状态记录](native-state-records.md)
- [固定记录 FIFO 队列](native-record-queues.md)
- [共享有序映射表（Ordered Map）](native-ordered-map.md)

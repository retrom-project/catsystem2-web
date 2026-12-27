# CatSystem2 Web 文档导航

本目录集中存放 CatSystem2 Web 的架构设计、当前状态、测试运维、子系统规范与原生契约文档。顶层 [README.md](../README.md) 仅保留项目概览与快速启动。

## 推荐阅读路径

- **首次了解项目 / 评估兼容性**：[当前现状与设计取舍](status-and-design.md) → [架构与嵌入接口](architecture.md)
- **将引擎嵌入宿主（如 `retrom-runtime`）**：[架构与嵌入接口](architecture.md#嵌入接口) → [构建与发布](releasing.md)
- **本地开发、跑测试与排查故障**：[测试与验收指南](testing.md) → [问题定位与差分](debugging.md)
- **修改特定引擎子系统或补齐 Native 行为**：[子系统设计](subsystems/README.md) → [Native 契约库](native/README.md) → [通用实现标准](completion.md)

## 目录结构

```text
docs/
├── README.md                 # 本导航页
├── status-and-design.md      # 当前版本现状、能力范围、性能优化与设计取舍
├── architecture.md           # 架构边界、普通运行时实现与宿主嵌入 API
├── testing.md                # Node 分组测试、Playwright 配置矩阵与回归方法
├── debugging.md              # 现场诊断、分层排查、原生差分与帧预算观测
├── releasing.md              # 可复现 standalone 发布包与跨仓发布流程
├── completion.md             # 通用模拟器的长期工程约束与验收标准
├── subsystems/               # 核心子系统专题（VM、FES/CST、图形、3DView、E-mote、PPI、Effekseer）
├── native/                   # Native ABI 注册、签名规范与各领域行为契约
└── archive/                  # 历史阶段记录与 v0.1.0 发布前交接快照
```

## 顶层文档说明

| 文档                                         | 适用场景                                                                                                 |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------- |
| [status-and-design.md](status-and-design.md) | 了解 `v0.16.x` 当前真实进展、已验证范围、已完成的关键优化，以及哪些历史余项明确不做与原因                |
| [architecture.md](architecture.md)           | 理解运行时 / oracle 严格隔离、模块职责、`RangeFile`/`GameFiles`/`CatSystem2` 宿主接口与 checkpoint 语义  |
| [testing.md](testing.md)                     | 运行 `npm run check`、`test:js`、`test:oracle`、`test:differential`、Playwright 专项配置与私有游戏回归   |
| [debugging.md](debugging.md)                 | 复现与定位崩溃、画面异常、脚本/FES 时序差异、x86 差分与帧耗时采样                                        |
| [releasing.md](releasing.md)                 | 构建确定性 `catsystem2-web.tar.gz` 候选包、执行双构建一致性校验以及与 `retrom-runtime` / Retrom 联动发版 |
| [completion.md](completion.md)               | 查看通用模拟器的长期完整性口径、禁令清单及完整 UI/性能门禁定义                                           |

## 子目录索引

- [subsystems/README.md](subsystems/README.md)：KCS VM、FES/CST、外部 TextHook（`RTXTTHK1`）、共享图形设备、3DView（`kcTask3DView`）、E-mote、PPI/PTCL 与 Effekseer 专题文档（19 篇）。
- [native/README.md](native/README.md)：按领域分组的 Native ABI 与行为契约参考（86 篇）。
- [archive/README.md](archive/README.md)：早期分阶段实施总结（Phase 5–9）及 2026-11-28 `v0.1.0` 发布前 PFB 交接归档。

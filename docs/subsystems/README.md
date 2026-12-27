# 子系统设计文档

本目录汇总 CatSystem2 Web 核心引擎子系统的架构设计、脚本语义、渲染管线与原生 oracle 边界。返回总索引请见 [docs/README.md](../README.md)。

## 脚本与虚拟机（KCS / FES / CST）

- [KCS 执行契约与原生对照](kcs-vm.md)
- [CST 执行契约](cst-compatibility.md)
- [FES / CST 契约覆盖矩阵](fes-cst-compatibility.md)（由 `scripts/fes-audit.mjs` 生成与校验）
- [FES 配置](fes-configuration.md)
- [普通 FES 平台前端](fes-platform-frontends.md)
- [外部 TextHook（`RTXTTHK1`）与 CST `byId` 溯源](text-hook.md)

## 图形与特效

- [共享图形设备](graphics-device.md)
- [3D 场景引擎（kcTask3DView）](view3d.md)
- [Effekseer 传统资源](effekseer.md)
- [Effekseer GPU 提交管线](effekseer-gpu.md)
- [Effekseer Level0 纹理转换](effekseer-texture-level0.md)

## E-mote / M2 动画

- [M2 / E-mote 兼容性总览](emote-compatibility.md)
- [E-mote JavaScript 实现](emote-js.md)
- [原生 M2 / E-mote Oracle](emote-oracle.md)

## 音频

- [可选 Open JTalk 合成后端](openjtalk.md)

## 粒子插件（PTCL / PPI）

- [粒子与插件兼容性总览](ppi-compatibility.md)
- [JavaScript 粒子插件实现](ppi-js.md)
- [PPI 支持边界](ppi-support.md)
- [原生 PPI Oracle](ppi-oracle.md)
- [PPI 覆盖率机器清单](ppi-coverage.json)

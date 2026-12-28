---
name: dsh-tavern-development
description: 在 DSH Tavern 开发或审查中，判断公开接口与提示词装配的职责、目标 DSH 版本兼容性，或核实开发、部署和发布状态。
---

# DSH Tavern 开发

[项目约定](../../../AGENTS.md)规定架构和授权边界。以下资料按需选用，没有固定阅读顺序。

## 接口与装配

- [公开接口](../../../docs/API_SURFACES.md)中，v1 管当前资源与配置，v2 管 RP 操作，v3 管历史装配记录与官方引用。查询历史时，区分来源字段原文、运行时装配结果和当次留存的记录，不能用当前配置推断历史正文。
- [标准 Assembler](../../../docs/ASSEMBLER_INTEGRATION.md)独立安装并启用，负责策略和请求排列。Tavern 负责来源内容、解析和权限。说明[提示词处理](../../../docs/PROMPT_PIPELINE.md)时统一用“装配”（assemble / assembly），保留代码原名。
- 涉及 DSH 服务、客户端生命周期或迁移时，参考 [DSH 兼容性](references/dsh-compatibility.md)。其他常用入口有[架构](../../../docs/ARCHITECTURE.md)、[安全边界](../../../SECURITY.md)和[开发验证](../../../docs/TESTING.md)。

## 判断项目状态

开发计划表达意图，当前实现看任务分支的代码和测试。资料冲突时，指出影响结论的版本和行为差异。

集成基线看远端 `dev` 的具体提交，部署状态看实际运行的构建。已发布版本以发布产物或项目明确指定且有对应标签和文档的版本为准。仅有标签不足以认定发布。无法核实远端时，注明所用本地引用及其局限。

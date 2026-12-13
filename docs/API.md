# HTTP API

[English](API_en.md) · [v3 详细合同](PROMPT_API_V3.md) · [前端接入](FRONTEND_INTEGRATION_zh-CN.md)

[MVU 状态来源](MVU.md)

当前装配来源使用共享 `dshPromptSources` 协议 1；旧 `tavernRequestSources` 为同一 registry 的兼容别名。第三方入口、全部扩展路由与稳定边界见[完整接口索引](API_SURFACES.md)。

装配规则的 CRUD、应用、预览、实际请求引用与可选进阶核心扩展见[请求装配器](REQUEST_ASSEMBLY.md)。

源码兼容范围为 `>=0.2.2-rc.1 <0.2.3-0 || 0.2.3-alpha.3 || 0.3.0-rc.1`。使用标准 Assembler 1.2.2 分别验证 DSH 0.2.2-rc.1、0.2.3-alpha.3 和 0.3.0-rc.1，对应 Cordis 4.1.0、4.2.0-alpha.2 和 4.2.0。
根路径 `/pmp-dsh-tavern/api`。API 版本与 DSH 日志格式 V4 无关。

各版本路由目录统一采用 v2 的 **方法 / 路径 / 作用 / 状态** 格式。路径相对于该节声明的
版本前缀，标识符须 URL 编码；查询参数和请求正文按各接口约定。沿用本机 TCP peer、
Host、Origin 和媒体类型检查。除导出附件原文外，成功 JSON 带 `ok:true`；失败带 `ok:false` 和 `error`。
v1 的 error 形状和方法拒绝状态码因资源而异，文档排版统一不改变线上合同。

[DSH V4 坐标迁移合同](DSH_0.1.7_MIGRATION.md) 定义消息坐标、branch 输入和未迁移
timeline 的拒绝行为。

<a id="240-对第三方调用方的影响"></a>
## 当前版本对第三方调用方的影响

当前合同面向 DSH `0.2.2-rc.1` / `0.2.3-alpha.3` / `0.3.0-rc.1`，包含下文的可选 Host 服务与会话开场世界书路由。HTTP 返回的消息仍是原文，第三方客户端自行决定如何渲染。持久操作日志、桌面请求令牌、头像与显示设置沿用原有合同。

与 `v2.3.2` 相比，API 根路径、v1/v2/v3 版本前缀和既有路由保持；这不代表所有输入、
历史引用或宿主接入行为完全不变。运行环境范围为 `>=0.2.2-rc.1 <0.2.3-0 || 0.2.3-alpha.3 || 0.3.0-rc.1`。

| 调用方式 | 影响与调用方要求 |
| --- | --- |
| 常规资源与绑定读写 | 既有合法请求继续使用原路由；用户/模板导入导出及显式模板创建是新增能力，不要求旧客户端主动使用 |
| 模板创建与更新 | 原 `{ name, sourceSessionId }` 创建方式保留；POST/PATCH 现在拒绝未知顶层字段，不能直接回传含 `id`、时间戳等字段的完整响应。`selection` 与 `sourceSessionId` 互斥；显式 `selection` 替换整个配置，不作局部合并 |
| 历史消息、timeline 与 branch | 当前 `sessionFormatVersion` 为 4；读取、保存和提交坐标时携带同一来源的版本。V4 缺少或不匹配的版本返回 `409 PLAY_COORDINATES_MIGRATION_REQUIRED`。旧整数坐标不能只改版本号，也不能假定统一偏移 |
| 第三方保存的历史引用 | Tavern 升级工具只处理升级指南列出的文件，不扫描第三方数据库或缓存。调用方需失效旧缓存、重新读取已升级数据；必须保留的外部引用需按官方日志证据另行迁移 |
| 预设参数 | `reasoningEffort` 可能包含新增或 provider 自定义值，不能硬编码旧枚举；PATCH 省略此字段保留原值，传 null 清除保存值。该字段仅用于往返兼容，实际推理强度始终取自 DSH 模型选择。明确不支持的 Tavern 采样覆盖可能回退，保存的预设值不保证就是实际请求值 |
| Trace 消费 | v3 可新增可选 `parameters`（requested/effective/fallbacks/attempt），v1 审计可新增 `sessionFormatVersion`；旧记录可能缺省。消费者应容忍新增字段，使用实际参数诊断并处理迁移后历史正文/失败引用不可用状态 |
| 嵌入 DSH 的第三方前端 | Tavern `pmpDshTavernChrome` 服务合同保持；直接使用 DSH 的插件需将 `sessions.open` 改为 `uiWorkspace.openSession` 并注入对应服务，适配会话目录与按 session 隔离的生命周期。纯 Tavern HTTP 调用不受这些 UI 服务签名变化影响 |

详见本页各接口、[历史坐标升级](DSH_0.1.7_MIGRATION.md)、
[参数诊断](PROMPT_API_V3.md#preset-参数诊断)与[前端接入](FRONTEND_INTEGRATION_zh-CN.md)。

<a id="api-scope"></a>
## 版本职责与重叠核对

以下是 v1、v2 与 v3 的当前职责边界。v3 不提供当前配置聚合。

| 能力 | v1 当前覆盖 | v3 当前覆盖 | 范围结论 |
| --- | --- | --- | --- |
| 当前资源完整字段 | `/presets/:id`、`/characters/:id`、`/users/:id`、`/world-books/:id` | 不提供当前资源聚合 | 完整资源读取归 v1 |
| 当前绑定与开场选项 | 各 selection、资源 world-books 子接口、configuration preview；`/active` 含当前汇总 | 仅保留历史记录内的当时绑定 | 当前配置归 v1；有效开场正文与关系去重由调用者派生 |
| 当前字段计数、整体 revision、采样建议 | 资源字段可计数；`/active.callConfig` 含采样映射，但无相同的全量快照 revision | 不提供当前字段计数或聚合 revision；保留历史段落与来源 metadata 的计数/hash | 调用者自行组合；不能宣称 v1 响应逐字段等价 |
| 历史绑定、资源摘要、世界书决策 | 旧 `/traces?sessionId=` 兼容读取；新 v1 审计与 v3 共享 schema 4 record | `/assemblies` 详情内的 selection/audit，及 legacy 适配 | 有意的历史审计重叠；旧路由保留，新采集只写 canonical record |
| 当时的具名段落、来源 metadata、顺序、实际系统消息核对 | 无；`/active` 只能按当前配置重新装配 | `/assemblies` 索引与详情；详情从官方历史验证恢复正文 | v3 独立职责；新记录不保存来源正文，当前配置不能冒充历史 |

职责边界：**v1 管当前资源与配置，v2 管扮演会话/工作区元操作，v3 管逐次装配 metadata、官方历史引用与来源追踪。**
`/sessions/:id/sources` 不属于 v3 合同；GET 返回 404，不提供别名或 v1 重定向。
历史 `sections[].sources` 继续保留段落级关系与 hash/counts，但新记录不返回 `source.text`，
其 `textStatus` 为 `not-stored`；这不是当前 `/sources` 聚合端点。

历史审计重叠不表示 ID 或响应字段可以互换。新 v1 audit 与 v3 assembly metadata 使用
canonical schema 4 record 内的同一份 audit；legacy schema 3 详情可能早于旧 v1 metadata 的
最终状态。旧消费者继续使用兼容视图，新来源视图使用 v3 记录。

v1 `/active` 调用 loader 装配和世界书匹配；它不保存新的历史 Trace，也不能作为无装配成本的
配置 GET。只要当前配置时，可以先调用 `POST /session-configurations/preview`
（`source: { mode: "current", sessionId }`），再按 ID 读取资源和独立世界书关系。
preview 包含模板范围内的已保存 RP 字段；实时 RP/pending 状态另读 `/rp-mode`。
这条路径不运行提示词装配，但多个 HTTP 响应不构成跨资源原子快照。

DSH 历史以及 v2 `/sessions/:id/messages` 提供权威消息读取；v3 详情另外通过只读 inspect 和
官方引用恢复经验证的段落/context 正文。它们不保证保留装配前来源原文、未启用字段或完整
资源文档；当前 v1 资源也不能代替历史 `source.text`。
官方 `system-prompt/assemble` 是运行期观察/调整/贡献段落的选择，不依赖 HTTP v3。
失败不是一条额外的 assistant 消息；v2 不添加失败占位。v3 可按官方失败事件引用读取
`failure {code,message}`，缺失和验证失败时明确标记不可用，详见 [失败详情](PROMPT_API_V3.md#失败详情)。

核对依据：[Trace API 路由](../packages/tavern-loader/src/prompt-trace-api.js)、
[配置预览](../packages/session-template/src/service.js)、[v1 预设/active 路由](../packages/preset/src/server.js)、
[历史记录器](../packages/tavern-trace/src/assembly-recorder.js)、[Trace 客户端](../packages/tavern-trace/src/client.js)。

公开合同与读取时机的速查见 [v3 消费方读取路径与兼容边界](PROMPT_API_V3.md#消费方读取路径与兼容边界)。
官方装配段的正文不等于某个来源字段的原文；当前资源、历史段落和运行期装配不能互相替代。

## 当前会话绑定资源

会话资源目录可调用可选 Host 方法 `tavernMemorySources.listBound({scope:{sessionId,authority:'local'},signal?})`，返回深层不可变的 `{items,revision,checkCurrent}`。每项仅含 `{id,adapterId,name,type,revision,managementMode,binding}` 及可选 `enabled/sourceError`，不含正文或变量。`binding` 说明真实 session、当前角色、预设/Persona 绑定来源或既有 MVU 实例身份。目录覆盖当前角色内嵌书、当前有效选择中的独立书与会话开场书、实际绑定到该 session 的模板，以及当前角色对应的既有 MVU 状态实例。内联预设 prompt 不会伪装成持久资源。

查询只检查选中的书，不扫描其他卡或全局资源，不做激活，不自动创建 MVU 实例，不授权写入或 prompt 使用。全局 `list/read` 合同继续用于全局资源管理。会话列表应以该目录的真实 ID 过滤配置与历史 trace，不能让未绑定的配置或旧 trace 补出其他卡资源；手动跨卡绑定界面不属于本接口。调用方在最后一次 await 后检查 Host-only `checkCurrent()`；当前选择代际、来源版本、会话实例/身份与服务卸载变化会撤销结果。MVU 未装载则无 MVU 项，旧 MVU 缺此元数据能力则明确拒绝，不能退回正文 catalog 猜测绑定。世界书/模板 adapter 与 `tavernMvu` 同时提供同形 `listBound`，manager 可直接转接来源方法；没有新增 HTTP 路由。

## 会话开场世界书

Host 可选服务 `tavernOpeningWorldBooks` 提供 `prepare` 与 `commit`，类型见包入口 `pmp-dsh-tavern/opening-worldbook`。HTTP 为 `POST /pmp-dsh-tavern/api/v1/sessions/:sessionId/opening-worldbook/prepare` 与 `/commit`，沿用本机、Host、Origin/桌面 token、JSON 与官方 DSH admission 检查。

`prepare({sourceIdentity,openingId,identitySource,source?})` 只读取数据，返回 `{ok:true,proposalId,expectedRevision,entriesHash,entries,openingId,entryCount,expiresAt,sourceIdentity,resourceId}`。`sourceIdentity` 为 `{version:1,owner:'pmp-dsh-tavern',sessionId,characterId,greetingIndex,greetingSha256,identitySha256}`：index 为零基，0 对应 first_mes；greetingSha256 是 regex/macros 展开前原文哈希。Host 验证官方会话、当前选择、原卡与选择代际。`identitySource` 和 `source:{url,sha256,content}` 只接受 `opening-worldbook/manifest` 的固定公开快照，不执行其脚本。单个 sibling 同时含两组完整数据；default/alisa_party 是空跳过，police_done/hospital_done/pool 分别为 7/8/15 条。Host 从有限字面量与固定数据映射读取完整内容，缺失、不支持的表达式或 hash 不符即拒绝。

可信父界面显示提案并单独取得世界书写入确认后，调用 `commit({proposalId,expectedRevision,operationId,sourceIdentity,reviewed:true,write:true})`。这不复用 MVU 变量授权；guest VM 只能请求受控 opening ID 和等待回执，不能获得确认动作、来源文本读取、fetch 或任意 Host 调用。提案最多 64 项、10 分钟有效，来源/选择 ABA/会话实例/卸载变化撤销。变更经 CAS 后原子保存，会话资源的 operationId 重试返回原回执，冲突重用拒绝；空跳过不创建资源，空回执仅在本次 Host 生命周期内可重试。

回执为 `{ok:true,inserted,existing,updated,targetWorldbook,method:'session-local',receiptId,resourceId,revision}`，空选择另有 `skipped:true` 与 `resourceId:null`。书仅写入插件的会话专属存储，原卡、全局书和全局绑定保持原值。资源 ID 为 `world-book:session-opening-<digest>`，在 `tavernMemorySources` 世界书 adapter 下仅对该 session scope 可读/列出。当前选择匹配时由原生世界书激活链处理关键词、启用、概率、预算和位置；实际管理方由当前可信 manager 注册决定；注册期间使用来源默认和显式 retrieve 覆盖，缺决策或 deny 拒绝装配，卸载恢复来源默认，不因写入回执自动授权 prompt 使用。回执证明本地提交，不证明模型发送或 provider 接收。

## 可选 Host scope 目录

loader 提供 `tavernScopeCatalog`（`protocolVersion:1`、`authority:'local'`），公开模块为 `pmp-dsh-tavern/scope-catalog`。消费者可通过可选 `ctx.inject` 使用它；缺少服务或版本不符时明确报告不可用，不调用完整资源列表替代目录。此服务只公开当前资源身份，不运行提示词装配，也不授权提示词使用或资源写入。

`searchScopes({field,query?,cursor?,limit?,scope?:{sessionId?},signal?})` 返回 `{items:[{id,name}],nextCursor:string|null}`。field 固定为 `characterId`、`presetId`、`userId`；limit 是 1–50（默认 50），query 最多 200 字符，按 ID/名称包含匹配。全局搜索不传 sessionId。结果按真实 ID 排序；cursor 由来源签发，绑定字段、规范化查询、会话界域、来源目录代次和可见性版本。修改查询或来源后从首页重新读。每页重验来源可见性和生命周期，不暴露正文、头像或文件路径。

三个资源库维护只含 ID、名称与文件指纹的 metadata index。初始化或重启时仅重建新增/变更资源的索引；后续 source-owned 创建、修改和删除同步索引。分页与 scope 解析只读索引和文件 metadata，不调用资源 `list/get` 或读取正文。外部直接改文件导致索引过期时返回 `SCOPE_CATALOG_STALE`，重载来源后重建；索引不可用不使原生资源库失效。

`resolveScopeContext({sessionId,signal?})` 返回 `{scope:{sessionId,characterId,presetId,userId},revision,checkCurrent}`。characterId 映射当前 `selection.characterCardId`；presetId 是 ST prompt preset；userId 是 Tavern RP persona。缺失或不可见资源返回 null，不伪造身份。session 必须在官方 `sessions` 服务中存在。`checkCurrent` 是 Host-only 同步租约，绑定 session 实例、选择代次、目录与来源可见性；卸载或任一改变使租约失效。条件使用方必须在最终使用前复验，不能用浏览器提交的 ID 代替这些事实。

权限范围沿用本地可信 Host 与本机 HTTP 防护，以及来源自身可见性。它不新增 principal ACL，也不把 manager 名单或目录读取解释为提示词使用许可。可选目录消费者的 HTTP 路由仍需实施其已有本机防护。

## 桌面请求令牌

`GET /pmp-dsh-tavern/api/request-token` 要求 `X-Tavern-Client: embedded`，返回 `{ok:true,token}`，令牌是进程内的 64 位十六进制字符串，响应禁止缓存。沿用 TCP/Host 检查，拒绝异源/null Origin 与 cross-site 请求，不启用 CORS。官方 `dsh-app://app` 代理移除 Origin，因此嵌入桌面客户端在变更请求中携带 `X-Tavern-Request-Token`。仅缺省 Origin 可使用此令牌；显式异源/null Origin 仍被拒绝。HTTP 浏览器变更继续要求同源。Host 重启使令牌失效，内置客户端在 Origin 拒绝后重试一次。这是 CSRF 防护，不是鉴权。

<a id="v2-稳定面"></a>
## v2 Tavern 自有接口

“自有”表示由 Tavern 维护接口语义，不表示 DSH 集成无版本限制。日志的稳定面、升级影响与事件版本见 [操作日志合同](OPERATION_LOGS.md)。

前缀 `/pmp-dsh-tavern/api/v2`。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/operation-logs` | 有界操作日志的筛选、分页和单页 JSONL 导出；见下文持久日志合同 | 已实现 |
| GET | `/chrome` | 返回 `{ mode: "native" \| "play", revision }`；`revision` 是服务端权威不透明版本串 | 已实现 |
| GET | `/chrome/events` | Tavern 自有 SSE；连接后发送当前快照，mode 实际变化时发送 `chrome/change` | 已实现 |
| PUT | `/chrome` | 写入全局 chrome。不改 RP 锁、不改 DSH 当前 session；成功响应附带新的 `revision`（同 mode 不产生变更） | 已实现 |
| POST | `/chrome` | 不提供 | 405 |
| GET | `/workspace` | 根路径、是否已选、合同版本、警告 | 已实现 |
| PUT | `/workspace` | 绑定**一棵**已存在的扮演工作区根。首次选择带 `SWIPE_DISK` / 可能的 `SYSTEM_DISK` 警告。不 mkdir 根 | 已实现 |
| POST | `/workspace/dirs` | `{ path }` 相对路径，由 `PlayWorkspaceStore` 在已绑定根目录内的路径监狱中直接创建。兼容 native/browse Host；不调用全局目录选择器，也不新注册 DSH 工作区。未绑根 → 409；拒绝绝对路径、`..`、symlink 逃逸和文件冲突 | 已实现 |
| GET | `/workspace/files?path=` | 读根内 UTF-8 文件。`catalog.json` / `timeline.json` 读出后执行对应 schema/path 校验；第三方 `ext` 原样保留；受管文档响应增加精确 UTF-8 字节的 SHA-256 `revision`（64 位小写 hex） | 已实现 |
| PUT | `/workspace/files?path=` | 普通文件仍使用 `{ content, expectedWorkspaceScope? }`；`catalog.json` / `timeline.json` 必须显式带 `expectedRevision`：`null` 仅创建缺失目标，64 位小写 SHA-256 仅在当前字节 hash 相等时替换。校验、CAS、临时写和 rename 在同一目标 guard 内 | 已实现 |
| GET | `/workspace/files?list=` | 列一层前缀 | 已实现 |
| POST | `/sessions` | 新开扮演 session。有角色卡时标题=角色名+时间；无角色卡时走 DSH `session.create` 默认标题，不 409。仅当 body 带 `selectionFromSessionId` 才复制 Tavern 绑定。首轮 reply swipe 可另带 `stateSource:{sessionId,beforeReplyEventId}`（sessionId 必须等于 selection 来源），由 Host 冻结原请求前 MVU 状态并在首次请求前安装独立实例；普通新周目不带此字段。插入扮演工作区。**不写 timeline** 已取消且没有助手正文的请求改用 `stateSource:{sessionId,beforeUserEventId}`；两个坐标字段互斥。来源核对已持久保存的 aborted 回合，并冻结其请求前 checkpoint。 | 已实现 |
| POST | `/sessions/:id/branch` | `{ atEventId, sessionFormatVersion?, stateSource?:{sessionId,beforeReplyEventId} }`：显式 reply swipe 的 stateSource 必须绑定当前来源 session 和更晚的目标回复；历史仍按 atEventId fork，MVU 使用目标请求前 checkpoint。日志 seq 与其格式版本；迁移检查见下文。fork 后通过公开 `sessionController.resolveAgent()` / `agent.inbox.clear()` 清空子会话的 queued/steering 输入，再复制公开 selection；若来源 import claim 已在更早 terminal 结束，则复制不含正文的 pending lineage；不写 timeline、不代发。队列清理或校验失败返回 502 `PLAY_BRANCH_INPUT_RESET_FAILED`，不继续复制上下文；复制失败显式返回 502 `PLAY_BRANCH_COPY_FAILED`；开放 turn → 409。保留前缀后的已取消请求重试同样支持互斥的 `beforeUserEventId` 坐标。 | 已实现 |
| POST | `/sessions/:id/user-message` | `{ text }` 作为下一条用户正文，`session.prompt` `queue` | 已实现 |
| GET | `/sessions/:id/messages` | `deriveMessages()` + `seq` + `incompleteTurn` + 每条消息的 `origin`；顶层可附带 `sessionFormatVersion` / `migratedFromV2`。持续读取到 `hasMore: false`，不设插件页数上限；Host 游标空页、非法 seq 或不前进时返回 502 `PLAY_HISTORY_CURSOR_STALLED` | 已实现 |
| GET | `/sessions/:id/coordinates` | 只读查询当前逻辑会话的格式版本与迁移标记；无消息正文。[字段与调用示例](#session-coordinates) | 已实现 |
| GET | `/sessions/:id/import-context` | 返回 `{ binding }`；未绑定为 `null`，绑定含 path/hash/state/数量摘要及（已 claim 时）不含正文的 claim identity/event seq 摘要，不返回记录正文 | 已实现 |
| PUT | `/sessions/:id/import-context` | `{ reference: { path, expectedHash? } }`；为空 session 绑定或换绑已写入工作区的 import-context | 已实现 |
| DELETE | `/sessions/:id/import-context` | 为空 session 解绑；幂等返回 `{ binding: null }` | 已实现 |
| GET | `/playthroughs/:id/focus` | 经 catalog 解析周目，返回 `{ playthroughId, sessionId, nodeId, variantId }`；空周目使用 `rootSessionId` | 已实现 |
| GET | `/playthroughs/:id/availability` | 检查指定周目的全部已保存会话引用，返回状态、原因、sessionIds 与 workspaceScope；只读 | 已实现 |
| POST | `/playthroughs/:id/relink-character` | `{ characterId }`；只把指定周目及其 root/swipe/branch 后代 session 重新绑定到一张现存角色卡。显式用户选择不受自动归类规则限制 | 已实现 |
| POST | `/playthroughs/:id/detach-session` | `{ sessionId }`；把目标 session 对应 timeline variant 及其后代从该周目移除，保留兄弟分支、DSH session/历史和空 catalog 周目。服务端校验树并以受管文件 revision/CAS 提交 | 已实现 |
| GET | `/focus?path=` | 低层兼容路由：按显式 timeline path 派生 `{ sessionId }`；内置前端使用 playthrough id 路由 | 兼容面 |
| GET | `/focus`（无 path） | 不提供默认目标；“最近写入 timeline”不是用户 focus | 400 PLAY_FOCUS_PATH_REQUIRED |
| POST | `/focus`、`/playthroughs/:id/focus` | 不提供 | 405 |

会话 messages 响应中的 `stoppedRequest` 为 null，或为最后一个已持久停止且没有助手正文的人类请求的 `{userEventId,turnStartEventId,turnEndEventId}`。运行中的回合、已完成回复和来源上下文不符合条件。它提供重试证据，不代表已保存的回复变体。

路径存在、方法不对 → `405 PLAY_METHOD_NOT_ALLOWED`（例如 `POST /chrome`、`POST /focus`、`GET /sessions`）。稳定 focus 中周目 id 不存在返回 404 PLAY_PLAYTHROUGH_NOT_FOUND；catalog 缺失返回 409 PLAY_CATALOG_UNAVAILABLE，catalog 损坏保留 400 PLAY_CATALOG_INVALID；timeline 缺失或损坏统一返回 409 PLAY_FOCUS_UNAVAILABLE。稳定入口不接受客户端 path，不读取 DSH history，也不写文件。旧 /focus?path= 仅保留迁移兼容。

### 周目归档状态

周目 `ext.pmpDshTavern.archivedAt` 为可选 UTC ISO 时间字符串，格式为 `YYYY-MM-DDTHH:mm:ss.sssZ`；缺失表示未归档。服务端和 bundled client 均校验该字段。归档与恢复复用 `PUT /workspace/files?path=catalog.json` 及现有 revision/CAS：归档为指定条目增加字段，恢复移除字段，其他条目、扩展字段、名称、编号、路径和会话引用保持不变。内置客户端在冲突时重新读取并重放本地意图；重复归档保留原归档时间。一键归档复用同一 catalog 写入接口；不提供专门的归档或 HTTP 删除接口。

归档是列表可见性状态，不是解绑、会话生命周期或磁盘清理操作。timeline 和 selection 不变；focus、历史读取及当前回合继续可用。侧边栏保持归档成员的归属，包括 root、variant、head 和保存的 branch head；这些成员不会变成游离会话，也不会压制其他未归档周目的共享成员。归档箱可查看或恢复，日常诊断排除归档周目，新建周目跳过已归档空周目的复用但仍计入编号。缺失该字段的旧 catalog 保持原行为；旧版客户端会忽略该显示约定。

### 一键归档与清理检查

`availability` 返回 `{ ok:true, id, status, reason?, sessionIds, workspaceScope }`。`status` 为 `invalid`、`available`、`empty`、`protected` 或 `unavailable`。`invalid` 要求至少一个引用，且 catalog root、timeline head、全部 variant 与保存的 branch head 都经公开 `sessionQuery.observeSession()` 确认不存在。原生归档、移出工作区、读取失败和损坏均不是缺失证据。草稿、空引用和无法完整检查的记录保留；已归档记录返回 `protected`。

一键归档按当前工作区诊断结果处理所有无法正常打开的周目，包括 timeline 缺失、损坏、会话读取失败或没有可用会话。客户端先重新检查，再把诊断中指定的周目 ID 与路径通过现有 catalog revision/CAS 一次写入归档标记；其他条目保持不变。健康周目与没有问题的未开始草稿保留。会话与工作区镜像尚未就绪，或工作区级读取失败时，不执行归档。归档箱随时可恢复，不移动文件或改变 DSH 会话。

文件写入可选传入 `expectedWorkspaceScope`，值为工作区 `[workspaceId, rootPath]` 的 JSON 字符串。Host 核对当前绑定；类型不是字符串时返回 `400 PLAY_WORKSPACE_SCOPE_INVALID`，不匹配时返回 `409 PLAY_WORKSPACE_CHANGED`。catalog 内容相同也不能跨工作区重放该批归档。

上面的 `availability` 是清理工具采用的严格缺失检查，不是一键归档的筛选条件。归档可收纳损坏或暂时不可用的周目；实际清理仍要求全部引用被确认缺失。

### 可选 agent 清理工具

在 Tavern 插件配置中设置 `maintenanceTools: true`，Host 才注册 `tavern_cleanup_invalid_playthroughs`。默认关闭，不增加必需的 DSH 服务。启用后通过公开 `tools` 注册，随插件卸载释放。工具不开放给卡片脚本。

| 输入 | 行为 |
| --- | --- |
| `{}` 或 `{ "action":"preview" }` | 只读检查当前工作区，包含已归档记录；返回 `workspaceScope`、周目 `items` 和回收记录 `backups` |
| `{ "action":"clean", "ids":["playthrough-example"], "workspaceScope":"<preview value>" }` | 重新检查所选周目；移除合格 catalog 条目，将专属周目目录移到当前工作区的 `.tavern-trash/<backupId>/files` |
| `{ "action":"restore", "ids":["<backupId>"], "workspaceScope":"<preview value>" }` | 恢复原目录，并将原条目合并回当前 catalog；不覆盖已存在的目录或不同的同 ID 条目 |

执行动作必须指定预览的工作区和 1 至 100 个目标 ID，不接受隐含的“全部清理”。工具按目标返回结果；`cleaned` 和 `restored` 表示完成，其他状态表示保留、恢复待处理或失败。`PLAY_CLEANUP_CONFLICT` 表示工作区、目录归属或恢复位置不再安全，需要重新预览或处理冲突。

清理只接受全部会话缺失、且 timeline 位于同名 `playthrough-*` 专属目录的周目。共享目录、大小写别名、符号链接、其他周目或导入绑定仍引用的文件均保留。备份记录 `record.json` 先于 catalog 移除持久化；操作中断时保留原目录或回收副本，使用返回或预览中的 backupId 恢复。恢复保留原名称、编号、扩展字段和归档状态。备份不自动过期，也不释放磁盘空间。DSH 会话、历史、selection 与全局资源均不删除。

<a id="session-coordinates"></a>
### 会话坐标版本查询与使用

公开只读接口 `GET /sessions/:id/coordinates` 用于检查**指定会话当前事件序号采用的格式版本**。不需要请求正文或查询参数；`:id` 是 DSH Session ID，客户端须 URL 编码。接口不返回消息正文、日志路径、存储 schema 或旧→新序号映射，也不执行 Tavern 数据迁移。它适合外部前端在使用已保存的事件引用前查询格式。

#### 请求与字段

在已通过 DSH Web 访问认证的同源页面中调用；沿用该 Host 的访问控制，不另设 Tavern API key：

```js
async function queryCoordinates(sessionId) {
  const response = await fetch(
    `/pmp-dsh-tavern/api/v2/sessions/${encodeURIComponent(sessionId)}/coordinates`,
    { credentials: 'same-origin', headers: { Accept: 'application/json' } },
  )
  const data = await response.json()
  if (!response.ok || data.ok !== true) {
    throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), {
      status: response.status, code: data.code,
    })
  }
  return data
}
```

成功示例（HTTP 200）：

```json
{
  "ok": true,
  "sessionFormatVersion": 4,
  "migratedFromV2": true
}
```

| 字段 | 类型 | 定义及使用边界 |
| --- | --- | --- |
| `ok` | boolean | 成功时为 `true`。 |
| `sessionFormatVersion` | integer 或 null | **DSH 上游定义**的会话格式版本，由公共 `session.inspect()` 的 `meta.version` 读取；不是 DSH 软件版本、Tavern 版本或 HTTP `/v2` 的版本。`0` 是有效版本，不能用真假值检查。`null` 表示当前 Host 未提供可用版本，不能当作 `0` 或“兼容”。 |
| `migratedFromV2` | boolean | **Tavern 推断**的标记：在当前事件中检测到符合上游命名规则的 V2→V3 合成 system message ID 时为 `true`。V0/V1 经完整迁移链到 V3 也可为 `true`；`false` 仅表示未检测到，不能证明从未迁移，也不是迁移是否完成的权威状态。 |

返回的是 Host 当前读取到的**逻辑会话格式**，不保证磁盘上原始文件也已改写成该版本。调用者必须使用接口返回值，不能从软件版本字符串猜测，也不能把 `>= 3` 当作未来格式兼容承诺。字段名由 Tavern 定义，格式含义和转换规则由 DSH 上游定义。

若本来就需要消息，直接读取 `GET /sessions/:id/messages` 的顶层 `sessionFormatVersion`、`migratedFromV2` 即可，不必再查此接口。消息响应中这两个字段可缺省，旧插件可能没有独立接口；缺失或 `null` 应视为未知。独立接口减少返回正文的需要，但实现仍会 inspect 会话，不能假定查询成本与历史长度无关。

#### 保存、比较和分支

1. 从消息响应获取新的 QA 范围时，把**同一响应**的 `sessionFormatVersion` 与范围一起保存到 `variant.ext.pmpDshTavern.sessionFormatVersion`。例如 `startEventId: 9`、`endEventId: 16`、版本 `4`。不要在升级后查询一次版本，再用它补标来源不明的旧整数。
2. 复用已存范围前，按该 variant 的 `sessionId` 查询当前版本，并与所保存的版本做**相等比较**。版本不同、未知，或当前 V4 会话收到无版本引用时，应停止使用旧范围并进入恢复/迁移流程。即使没有标记，也不能据此确认来源不明的旧范围有效。
3. 验证后，分支请求发送所保存范围的版本。下面是一个保守的外部前端示例：只接受已标记且版本相符的引用；未标记旧数据需要先核对来源。

```js
async function branchSavedVariant(variant) {
  const savedVersion = variant.ext?.pmpDshTavern?.sessionFormatVersion
  const current = await queryCoordinates(variant.sessionId)
  if (!Number.isSafeInteger(savedVersion) || savedVersion < 0
    || savedVersion !== current.sessionFormatVersion) {
    throw new Error('Verify or migrate the saved event range before branching')
  }
  const response = await fetch(
    `/pmp-dsh-tavern/api/v2/sessions/${encodeURIComponent(variant.sessionId)}/branch`,
    {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        atEventId: variant.endEventId,
        sessionFormatVersion: savedVersion,
      }),
    },
  )
  const data = await response.json()
  if (!response.ok || data.ok !== true) {
    throw Object.assign(new Error(data.error ?? `HTTP ${response.status}`), {
      status: response.status, code: data.code,
    })
  }
  return data // HTTP 201: { ok: true, sessionId: 子会话 ID }
}
```

版本相同只通过格式检查，不证明任意序号一定存在或属于目标回复。查询不是锁或 CAS 凭证；服务端仍在 fork 前重新校验，并检查 DSH 是否允许该分支。不要永久缓存版本，尤其在 Host 升级或重连后。

#### 错误与恢复

查询本身不接收旧坐标，因此检测到迁移标记仍返回 200。旧引用的拒绝发生在 timeline GET/PUT、branch 或导入上下文使用阶段。

| 请求/状态 | `code` | 调用方处理 |
| --- | --- | --- |
| 查询，400 | `PLAY_SESSION_INVALID` | 修正 Session ID。 |
| 查询，404 | `PLAY_SESSION_NOT_FOUND` | 目标会话不存在；刷新选择，不解释为格式未知。 |
| 查询，405 | `PLAY_METHOD_NOT_ALLOWED` | 使用 GET。 |
| branch，400 | `PLAY_COORDINATES_INVALID` | 传入非负安全整数版本；不能发送 `null`。 |
| timeline/branch，409 | `PLAY_COORDINATES_MIGRATION_REQUIRED` | 停止复用旧引用，按迁移指南处理；不能只修改版本标记后重试。 |

v2 错误示例；`code` 在**响应顶层**，`error` 是字符串：

```json
{
  "ok": false,
  "error": "Session event references need migration. Back up the playthrough and run scripts/migrate-session-coordinates.mjs with the retained source and V4 logs.",
  "code": "PLAY_COORDINATES_MIGRATION_REQUIRED"
}
```

恢复时保留原引用与备份，按 [离线迁移指南](DSH_0.1.7_MIGRATION.md) 验证 source/target 日志、预览并应用映射，然后重新读取 timeline 和消息。当前迁移工具验证 V0/V1/V2/V3→V4（含子会话证据及 Trace 引用）；未知未来格式需要新的适配与测试，查询接口不会自动提供转换规则。

### 消息来源与显示语义

`GET /sessions/:id/messages` 中每条消息同时保留两种互不替代的分类：

- `role` 是送给模型的消息角色，包括 `user`、`assistant`、`system`、`developer`、`tool`；DSH 的运行时上下文注入在模型侧仍可能是 `role: "user"`。
- `origin.kind` 是前端来源/显示语义，取值为 `user`、`context`、`steering`、`assistant`、`system`。第三方前端必须用它区分真实用户输入与上下文注入，不得仅凭 `role` 画用户气泡；具体选择隐藏还是单独呈现由前端决定。
- `tool` 与 `developer` 消息保留官方角色，作为上下文参与读取；内置 RP 不将其显示为用户气泡或单独创建 QA。客户端接受这些既有角色，未为此新增 HTTP 响应字段。
- `origin.kind: "context"` 可附带 `producer`、`form`、`summary`。三者是有界的可选显示元数据；消息正文仍在原有 `text` / `content` 字段，不复制进 `origin`。
- 为兼容旧客户端，新增字段是 additive；`role`、`seq`、`text`、`content` 与 `incompleteTurn` 的既有含义不变。旧服务端没有 `origin` 时，客户端只能按 `role` 做保守回退，无法可靠识别上下文注入。

内置魔丸视图完全不渲染 reasoning 与 `origin.kind: "context"`，也不提供展开入口；需要检查运行细节时使用 DSH 原生“对话”视图。回复 swipe 是客户端对 branch/user-message/timeline CAS 的组合，不存在 `/swipe` 动词。点击由 `context` 触发的父输出时，控制器向活动分支前方寻找最近的真实 `user` / `steering`，从其前方重跑整轮，绝不会把 context 报告重新作为人类输入发送；若活动分支没有真实用户消息则显式失败。durable QA 提供复制、左右 swipe、分支新周目、同周目回退和显示层编辑；不再提供屏蔽。显示正则逐段决定 assistant 正文是否可见，但动作归属于 QA：多段输出只出现一组动作，全部正文被清空时仍保留该组动作以及非可视 provenance 与 timeline 指针。

import-context 修改由 session 权威状态锁定：只要存在 DSH user/assistant message、开放 turn，或该绑定已经被 claim，`PUT` / `DELETE` 都返回 `409 PLAY_IMPORT_CONTEXT_LOCKED`；前端隐藏按钮不能替代此检查。`PUT` 会重新读取工作区文件、执行 JSON/schema/hash 校验，然后把绑定置为 `pending`。`GET` 可在任意状态读取摘要；正文仍通过已有 `/workspace/files?path=` 按明确路径读取。首次实际 assembly 必须携带公开 `agent/inbox/spliced` 投影的非负 `claimEventSeqs`；loader 才把绑定持久转为 `claimed`，并在同一 claim identity 的重复 assembly 中重放相同的转义、untrusted、只读上下文。没有 claim 的 view/assembly 不注入，也不会消费 pending；已 claim 的 `turn/end` 才转为 `consumed`，并保存安全整数结束 event seq、turn 与 `reason.kind` 的非正文终态元数据，不写成 DSH 历史。DSH provider 在同一 turn/end 前的 request retry 复用同一 claim；`agent/request-error` 不消费或重置。Tavern swipe 通过公开 branch endpoint，在分叉点早于来源终态时复制 selection 和不含正文的 import lineage；子 session 必须出现新的 public claim 才注入，旧 claim 不直接复用。中断后原 session 的新用户 claim 不再注入。

当前 `GET` 和 `PUT` 命中 `timeline.json` / `catalog.json` 时都会执行同一 schema/path 校验；PUT 在同一目标 guard 内先比较 `expectedRevision`、再校验内容，GET 在 guard 内读后校验并返回精确 UTF-8 字节的 SHA-256 `revision`。缺字段返回 400 `PLAY_FILE_REVISION_REQUIRED`，格式错误返回 400 `PLAY_FILE_REVISION_INVALID`，目标存在/缺失/hash 不一致统一返回 409 `PLAY_FILE_REVISION_CONFLICT`；冲突不改文件。schema 失败仍返回明确的 `PLAY_TIMELINE_INVALID` 或 `PLAY_CATALOG_INVALID`，不会改写 DSH 事件。catalog 的 id 使用客户端同源安全段规则、id/path 唯一，path 为安全 POSIX 相对路径且严格以 `/timeline.json` 结尾；已知 `ext.pmpDshTavern` 字段校验但未知第三方字段原样保留。

timeline 只允许真实 `qa` 节点，greeting 从角色卡与 session selection 派生，不进入 timeline。QA 节点的产品字段为 `id`、`kind`、`displayOverride`、可选 `parentVariantId`、`adoptedVariantId`、`variants` 和可选 `ext`；未声明的顶层字段会以 `PLAY_TIMELINE_INVALID` 拒绝，第三方元数据应放在 `ext`。v2 不提供隐藏或屏蔽 QA 的字段。树状字段为 additive：节点可带 `parentVariantId: string | null`，指向较早 QA 的 variant；timeline 可带 `head: { sessionId, nodeId, variantId }`。`nodeId/variantId` 必须指向同一 QA，但 `head.sessionId` 可是刚由 DSH branch 创建、尚未产生下一轮 QA 的 continuation session。活动显示路径从 `head.variantId` 沿 `parentVariantId` 反向求祖先；未带树字段的平面文档仍按原节点顺序读取，下一次完成 QA 对账会写入明确 head/parent。树文档的 variant id 必须全局唯一、parent 只能指向较早节点且不得成环。focus 不另存第二份状态；稳定 focus 从 timeline head 派生，空 timeline 才回退 catalog 的 rootSessionId。

bundled live client 只发送 URL 编码后的 playthrough id，并拒绝服务端返回的 id 不匹配或缺失/非法字段。稳定 focus 的 activeTimelinePath 字段仅作为旧 binding 兼容数据保留，已 deprecated/ignored；普通 timeline PUT 不再更新它。路径 mutation 已在进程内目标锁中逐段 `lstat` 拒绝 symlink/junction，逐层创建并 realpath 复核；临时文件使用排他 `wx`，写入和 rename 前复验父目录。服务端 CAS 已实现；内置 live client 已实现受管 revision 缓存、`null` create-only、409 作废陈旧缓存和有限冲突重放（默认最多重试 3 次，可配置 1–5）。内置周目生命周期 caller（rename、create catalog append、node metadata/adopt、swipe/回退 timeline head、turn reconcile）使用 `updateCatalog` / `updateTimeline`；mutator 每次只基于 fresh document 重算本地意图，外部 session/branch/user-message/目录/timeline create-only 副作用不会在 CAS 重放中重复。旧自定义 client 若只有 get/put 会走一次兼容 fallback，不提供并发重放保证。

### 周目生命周期组合语义

v2 没有把角色卡、周目和 greeting 做成一个不可替换的后端大接口；第三方前端可以用公开
session/workspace/timeline/catalog 积木组合同样的流程。当前 bundled 前端的组合顺序是：

1. 读取角色目录并检查该角色最后一个周目是否仍为空；若为空则复用它，否则调用
   `POST /sessions` 创建真实 blank DSH session；
2. 对已有来源 session，使用 v2 的 `selectionFromSessionId` 复制 Tavern selection；无来源
   session 再通过 v1 绑定角色卡；
3. 在已绑定工作区根内创建角色/周目目录，写入空 `timeline.json`，再写入 catalog，最后重新
   读取并校验；自动显示名随当前语言使用 `{number}周目` / `Playthrough {number}`，主动重命名则按原文显示并可通过 catalog 重新读取确认。

角色解绑或换绑是例外：`POST /v1/character-selection` 在写 selection 前检查 session 是否属于角色不一致的周目。若存在冲突，返回 409 `CHARACTER_PLAYTHROUGH_DETACH_REQUIRED`，`error.details.conflicts[]` 含 `playthroughId`、`playthroughTitle`、`sessionId`、`expectedCharacterId`、`requestedCharacterId` 与 `descendantSessionCount`，且本次 selection 不写入。前端取得用户确认后，应逐项调用 `POST /v2/playthroughs/:id/detach-session`，全部成功后重试原 v1 请求。detach 由服务端根据 timeline 树计算，客户端不得自行猜测或重写后代关系。

detach 删除目标 session 的所有 variant 以及以其为父节点的全部后代 variant，不重挂幸存节点；同一节点的兄弟 swipe 和其他分支保留。若 root 被移除，catalog 清除 `rootSessionId` 与旧 import-context 引用，但保留周目行、名称和编号。下次新建同角色周目时，bundled client 为该空周目创建新的 DSH root session 并以 catalog CAS 重新挂入，不创建新目录或新编号。操作不会删除、归档或改名任何 DSH session。

这里的“周目事务”是前端对公开原子操作的组合，不等同于服务端跨文件事务。单个客户端的
controller 会串行同角色创建；内置 caller 使用服务端 CAS 的有限重放保护跨标签页并发写入，但跨文件的 session/目录/timeline/catalog 组合仍不是事务。创建中途失败不由跨文件事务包裹：workspace bind、目录创建、普通文件与 catalog/timeline 写入、周目 detach，以及 session create/branch/user-message 和 import-context PUT/DELETE 都各自在单次变更请求内使用一个 `operationId` 写 `ctx.logger`；客户端依据已完成阶段、回读结果和稳定错误码恢复。不同 API 请求不共享 operationId，chrome、GET 和浏览器前端操作仍保持安静；不得把组合流程宣传为原子提交。

### 外部记录导入上下文

空周目的 opening dock 使用当前 root session 绑定外部记录，不另建 session，也不写 greeting
或 timeline 节点。绑定、换绑和解绑分别通过 `PUT` / `DELETE /sessions/:id/import-context`
完成；客户端在同一 footer 中显示操作，绑定后预览最近三轮 QA。绑定状态为 `pending` 时，首次
实际请求才注入完整内容；loader 使用同一 profile snapshot 的 user/character 名称展开 greeting 与 QA 中的 Tavern 宏，再将其转义并标记为 `untrusted`、只读上下文，避免 ST 占位符进入 DSH prompt variable 解析。它不伪造 user/assistant QA，也不把导入内容写入 Tavern timeline；实际请求中的 system 提示词仍由 DSH 官方历史持久化。首次 assembly 必须按原用户 turn/event 的公开 `claimEventSeqs` 建立持久 claim；同一 claim identity 可重复 assembly，未 claim 的 pending 不会因 view 或无关 turn/end 被消费。retry/swipe lineage 与取消/中断终态已实现：终态只保存 event seq、turn、reason.kind 等非正文元数据；同一请求在 terminal 前可重复 assembly，terminal 后新 claim 不再注入；Tavern swipe 仅通过公开 branch 接缝复制 selection/lineage，不宣称拦截所有第三方原生 fork。

请求体为 `{ reference: { path, expectedHash? } }`。文件必须位于已绑定工作区根内，文档为
`schemaVersion: 1` 且含 `qa` 数组。import parser 不做 256 KiB 或 QA 数量的人为上下文截断，也不做 summary/切片；模型上下文是否超限交给 DSH/provider。通用 `/workspace/files` 仍有 1 MiB 文件层读写上限。普通 SillyTavern JSON/JSONL 可由客户端解析后写入该上下文文件。公开导入/导出面不定义 portable bundle；ST JSONL 只表达当前活动线性历史，不能保存完整周目树拓扑。greeting 仍是展示投影，不伪造 assistant 历史。

### v2 持久化、并发与审计保证

- history 一直分页至 `hasMore: false`；Host 空页、非法 oldest `seq` 或 cursor 重复/不前进时返回 502 `PLAY_HISTORY_CURSOR_STALLED`，不摘要或切片。
- import-context 由公开 `claimEventSeqs` 驱动 pending → claimed；terminal 前同一 identity 可重放，`turn/end` 保存 event seq、turn、reason.kind 等非正文元数据并转 consumed；terminal 后新 claim 不注入。Tavern swipe 通过公开 branch 复制 selection 与不含正文的 pending lineage，旧 claim 不直接复用；第三方原生 fork 不在插件拦截范围。
- catalog/timeline GET 返回精确 UTF-8 字节 SHA-256 `revision`，PUT 使用显式 `expectedRevision`；缺失/格式错误分别为 400，目标状态或 hash 不一致为 409，冲突不改文件。内置 live client 缓存 revision，并只对纯文档意图做有限 CAS 重放。
- catalog/timeline 在 GET 读后与 PUT 写前执行同一 schema/path 校验；未知第三方 `ext` 原样保留。revision/CAS 位于同一目标 guard，路径锁执行逐段 no-follow 检查，临时文件使用排他 `wx`，rename 前复验父目录。
- 路径逐段拒绝 symlink/junction（Node 暴露的链接类型），逐层非 recursive 创建并 realpath 复核。纯 Node 仍无法抵抗外部进程制造的极窄竞态，合同不引入 native addon。
- 后端 `ctx.logger` operation log 覆盖 `PUT /workspace`、`POST /workspace/dirs`、`PUT /workspace/files?path=`、playthrough detach/relink、session create/branch/user-message 和 import-context PUT/DELETE。每次变更请求使用一个 `operationId` 记录阶段与终态，不记录资源或聊天正文。user-message 只记录 Host prompt accepted 阶段，不记录正文、长度或摘要。只读 GET/list、session/messages/focus/import-context 与 chrome 不产生日志；持久 journal 的查询和导出见下文；浏览器日志上报不在合同内。

`npm run verify:2.0` 验证 history、schema/CAS/focus/路径防护、claim/lineage、无正文
operation log、chrome service/slot、工作区准入、本地化与发布包边界。设置
`DSH_TAVERN_PLAY_LIVE=1` 与 `DSH_TAVERN_PLAY_LIVE_URL` 后，还会从运行中的 DSH Host
只读检查 chrome/workspace 权威状态；真实写入和浏览器双标签通知仍需对应的交互验收。

`chrome` 是整个前端的蓝/红球，存在插件 data `chrome.json`，默认 `native`。非法 `mode` → 400。GET 不要求 JSON Content-Type。
`GET /chrome/events` 是 Tavern 自有的 SSE 变更面，不是 DSH Host API。连接后立即发送 `event: chrome/change` 当前快照；成功的 `PUT /chrome` 在实际 mode 变化后广播一次同名事件，事件 data 只含 `{ mode, revision }`。SSE 使用 `text/event-stream`、禁止缓存并在连接关闭时清理订阅；非 GET → 405。旧客户端只读取 `mode` 仍兼容，无法使用 SSE 的客户端应回退 GET/focus 刷新或短轮询。直接编辑 `chrome.json`、其他进程写入以及 DSH 私有 transport 不在该事件合同内。

客户端入口始终显示 `DT`。左键立即展开/收起菜单，快速重复点击重复同一默认行为，双击没有特殊效果；右键单击切换前端显示模式。菜单按钮使用“切换到自定义前端模式 / 切换到 DSH 原生模式”，当前状态可显示“当前：魔丸 / 当前：DSH 原生”；悬浮提示固定为“切换前端显示模式”。菜单始终挂载，容器展开完成（220ms）后内容再淡入。

`PUT /workspace` 的目录必须事先存在（DSH `workspaceController.create` 也不 mkdir）。`POST /workspace/dirs` 由 `PlayWorkspaceStore` 在已绑定根目录内直接创建角色卡 / 周目子目录，不调用全局目录选择器，因此 native/browse Host 都兼容。路径监狱拒绝 `..`、绝对路径、指向根外的符号链接和文件冲突。未选根时 files/dirs 返回 409。不要用 archive 收纳会话。`user-message` 的 body 不是完整 prompt。session 元 API 由 loader 的 Play Host adapter 显式调用 `sessionController.create()`、`rename()`、`fork()`、`prompt()` 与 `page()`，读取使用 `sessionQuery.observeSession()`；一次 history 读取固定首个 inclusive `throughSeq`，并在全部页复用。`PUT /workspace` 调用 `workspaceController.create()`；开放 turn 的 fork 映射为 HTTP 409。

## v1 bundled UI 合同

前缀 `/pmp-dsh-tavern/api/v1`。`/dsh-tavern/api` 不属于当前合同。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/presets?sessionId=` | 预设目录及当前 selectedId | 已实现 |
| POST | `/presets` | 创建预设；返回 preset | 已实现 |
| GET | `/presets/:id` | 完整当前预设；返回 preset | 已实现 |
| PUT | `/presets/:id` | 更新预设；返回 preset | 已实现 |
| DELETE | `/presets/:id` | 删除预设并清理绑定 | 已实现 |
| POST | `/import` | 导入 ST 预设；请求含 content JSON 字符串及可选 name | 已实现 |
| POST | `/select` | { id, sessionId? }，选择或清空预设；省略 sessionId 作用于全局选择 | 已实现 |
| GET | `/active?sessionId=` | 当前装配预览摘要：sessionSelection、worldBookSelection、resources、callConfig、audit；会运行装配，不是历史记录 | 已实现 |
| GET | `/presets/:id/export` | 按当前编辑状态导出 ST JSON 附件 | 已实现 |
| GET | `/presets/:id/regex-scripts` | 读取预设原生正则数组 | 已实现 |
| PUT | `/presets/:id/regex-scripts` | 完整替换预设原生正则数组 | 已实现 |
| GET | `/presets/:id/world-books` | 读取预设关联独立世界书的有序 ID | 已实现 |
| PUT | `/presets/:id/world-books` | 完整替换预设关联独立世界书的有序 ID | 已实现 |
| GET | `/characters/:id/regex-scripts` | 读取角色卡原生正则数组 | 已实现 |
| PUT | `/characters/:id/regex-scripts` | 完整替换角色卡原生正则数组 | 已实现 |
| GET | `/characters/:id/world-books` | 读取角色卡关联独立世界书的有序 ID | 已实现 |
| PUT | `/characters/:id/world-books` | 完整替换角色卡关联独立世界书的有序 ID | 已实现 |
| GET | `/characters` | 角色卡目录、排序状态及缺失卡摘要 | 已实现 |
| POST | `/characters` | 创建角色卡 | 已实现 |
| POST | `/characters/import` | 导入 JSON/PNG 角色卡；文件上限 32 MiB，PNG 每个角色数据块解码后上限 16 MiB（导出相同） | 已实现 |
| GET | `/characters/:id` | 完整当前角色卡；返回 character | 已实现 |
| PATCH | `/characters/:id` | 更新角色卡字段 | 已实现 |
| DELETE | `/characters/:id` | 删除角色卡并清理绑定，保留缺失卡摘要 | 已实现 |
| GET | `/characters/:id/json` | 导出角色卡 JSON 附件 | 已实现 |
| GET | `/characters/:id/png` | 导出角色卡 PNG 附件 | 已实现 |
| PATCH | `/characters/:id/world-book` | { characterBook }，更新内嵌世界书；单数路径不表示独立书绑定 | 已实现 |
| PUT | `/characters/order` | { mode, characterIds? }，设置排序 | 已实现 |
| POST | `/characters/relink` | { previousCharacterId, characterId }，恢复缺失卡关联 | 已实现 |
| GET | `/character-selection?sessionId=` | 当前绑卡与角色选项（含开场序号）、卡片摘要 | 已实现 |
| POST | `/character-selection` | { sessionId, characterCardId, character? }，绑定或解绑 | 已实现 |
| GET | `/world-books` | 独立世界书目录 | 已实现 |
| POST | `/world-books` | 创建独立世界书 | 已实现 |
| GET | `/world-books/:id` | 完整当前独立世界书；返回 worldBook | 已实现 |
| PATCH | `/world-books/:id` | 更新独立世界书 | 已实现 |
| DELETE | `/world-books/:id` | 删除独立世界书并清理相关绑定 | 已实现 |
| GET | `/users` | 用户目录 | 已实现 |
| POST | `/users` | 创建用户 | 已实现 |
| POST | `/users/import` | 导入 Tavern 用户 JSON，分配新 ID，不绑定会话 | 已实现 |
| GET | `/users/:id/export` | 导出已保存的名称、描述与可选头像为 Tavern JSON 附件 | 已实现 |
| GET | `/users/:id` | 完整当前用户；返回 user | 已实现 |
| PATCH | `/users/:id` | 更新用户 | 已实现 |
| DELETE | `/users/:id` | 删除用户并清理相关绑定 | 已实现 |
| POST | `/world-books/import` | 导入世界书 JSON | 已实现 |
| GET | `/world-books/:id/json` | 导出世界书 JSON 附件 | 已实现 |
| GET | `/world-book-selection?sessionId=` | 会话显式世界书绑定与资源摘要 | 已实现 |
| POST | `/world-book-selection` | 设置会话显式 worldBookIds | 已实现 |
| GET | `/user-selection?sessionId=` | 当前用户绑定与用户文档 | 已实现 |
| POST | `/user-selection` | 设置或清空会话用户绑定 | 已实现 |
| GET | `/users/:id/world-books` | 读取用户关联的独立世界书 ID | 已实现 |
| PUT | `/users/:id/world-books` | 完整替换用户的 worldBookIds | 已实现 |
| GET | `/ui-settings` | 读取语言、缩放和绑卡跟随 RP | 已实现 |
| PUT | `/ui-settings` | 保存语言、缩放和绑卡跟随 RP | 已实现 |
| DELETE | `/ui-settings` | 恢复默认语言、缩放和绑卡跟随 RP | 已实现 |
| GET | `/conversation-settings` | 读取魔丸正文与动作按钮缩放 | 已实现 |
| PUT | `/conversation-settings` | 保存魔丸正文与动作按钮缩放 | 已实现 |
| DELETE | `/conversation-settings` | 恢复默认魔丸正文与动作按钮缩放 | 已实现 |
| GET | `/rp-policy` | 读取RP policy 正文 | 已实现 |
| PUT | `/rp-policy` | 保存RP policy 正文 | 已实现 |
| DELETE | `/rp-policy` | 恢复默认RP policy 正文 | 已实现 |
| GET | `/rp-mode?sessionId=` | 读取 RP、pending 和 followCharacter | 已实现 |
| PUT | `/rp-mode` | { sessionId, active }，申请切换 RP | 已实现 |
| GET | `/rp-alert?sessionId=` | 读取尚未消费的 RP 风险提示 | 已实现 |
| DELETE | `/rp-alert?sessionId=&id=` | 消费对应提示；id 可省略 | 已实现 |
| GET | `/traces?sessionId=` | 旧版历史元数据审计；返回 records/storage/authority，无完整提示词正文 | 已实现；兼容保留 |
| GET | `/session-templates` | 模板目录、当前选择、内容摘要与缺失诊断 | 已实现 |
| POST | `/session-templates` | `{ name, sourceSessionId }` 获取会话配置，或 `{ name, selection? }` 显式创建；省略 selection 创建空白模板 | 已实现 |
| POST | `/session-templates/import` | 导入 Tavern 模板 JSON，分配新 ID，保留当前模板选择 | 已实现 |
| GET | `/session-templates/:id/export` | 导出已保存的模板设置和资源引用为 Tavern JSON 附件 | 已实现 |
| GET | `/session-templates/:id` | 模板详情及资源诊断 | 已实现 |
| PATCH | `/session-templates/:id` | 更新 name、显式 selection，或通过 sourceSessionId 获取会话配置 | 已实现 |
| DELETE | `/session-templates/:id` | 删除模板 | 已实现 |
| POST | `/session-templates/select` | { id }，选择或清空模板 | 已实现 |
| POST | `/session-configurations/preview` | { source }，只读预览 current/template 配置；不运行提示词装配 | 已实现 |
| POST | `/session-configurations/apply` | { targetSessionId, source }，校验后应用绑定 | 已实现 |

资源与子资源的细节见下文。除明确说明外，不应假定 v1 未支持方法一律返回 v2 风格的 405。

### 用户与模板的可移植 JSON

这两类资源沿用 v1 当前资源边界，不新增配置聚合或资源打包接口。预设继续使用
SillyTavern preset JSON，角色卡继续使用 JSON/PNG，独立世界书继续使用世界书 JSON。
用户和会话模板使用版本化 Tavern JSON；请求正文直接发送该文档，媒体类型为
`application/json`，不是 `{ content: "..." }` 包装：

```json
{
  "format": "pmp-dsh-tavern",
  "version": 1,
  "resourceType": "user",
  "data": { "name": "Reader", "description": "A curious traveler." }
}
```

用户 envelope 与 SillyTavern 的整个人设列表备份（`personas`、`persona_descriptions`、
`default_persona`）不兼容。`POST /users/import` 不接受该 ST 备份格式，
`GET /users/:id/export` 的输出也不能直接用于 ST 的 Restore。参见
[用户资源格式说明](USAGE_zh-CN.md#5-用户)。

模板使用同样的 envelope，`resourceType` 为 `"session-template"`，`data` 为
`{ "name": "Example", "selection": { "presetId": null, "characterCardId": null,
"userId": null, "worldBookIds": [], "character": {}, "rp": { "active": false,
"source": null, "followSuppressed": false, "sandboxBefore": null } } }`。

- 每次导入创建新 ID，不接受导入数据中的 `id`，不覆盖同名资源，不自动绑定会话。
  模板导入也不改变当前选中的默认模板；普通模板创建仍会选中新模板。
- 用户只导出已保存的名称与描述，不包含用户—世界书关系或会话绑定。模板只导出名称和
  selection，包括有序资源 ID、角色选项与已保存 RP 字段；不包含资源正文、历史、Trace、
  Inbox 或旧运行态。分别通过现有资源/关系 API 搬运其他内容，不按名称自动重映射 ID。
- 导出返回 JSON 附件原文（不包在 `ok:true` 内）。用户导入返回 HTTP 201
  `{ ok:true, user }`；模板导入返回 HTTP 201 `{ ok:true, template, contents, diagnostics }`。
  模板引用缺失资源时允许保存/导入，诊断会标记缺失，配置 apply 仍会拒绝应用。
- 未支持的版本、类型、字段或无效字段值返回 400；过大正文返回 413。用户导入上限
  1 MiB，名称最多 200 字符，描述最多 100,000 字符；用户其他 JSON 写入上限仍为
  256 KiB。模板导入上限 256 KiB，其他模板 JSON 写入上限仍为 64 KiB；更大的导入
  上限允许合法文本在 JSON 转义后往返。模板数量限制为 409，存储字节限制为 413。

### 显式模板编辑与采样覆盖

`POST /session-templates` 不必依赖当前会话：`{ "name": "Blank" }` 创建空白模板；
传入 `selection` 则保存显式配置。`PATCH /session-templates/:id` 可以更新名称、selection
或从 `sourceSessionId` 获取配置；同一请求中的 `selection` 与 `sourceSessionId` 互斥。
显式 selection 替换整个模板配置，省略的 selection 字段使用空白默认值，不与旧配置合并。
创建/编辑模板不改变既有会话绑定。更新仅名称时保持 selection。

selection 的字段为 `presetId`、`characterCardId`、`userId`（null 或非空、最多 200 字符的 ID），
`worldBookIds`（有序、不重复，最多 100 个 ID），`character` 与 `rp`。`character` 可含
非负安全整数 `greetingIndex`，以及布尔值 `preferCharacterSystemPrompt`、
`preferCharacterPostHistory`。`rp` 可含布尔值 `active`、`followSuppressed`，
`source` 为 null / `command` / `character-follow`，`sandboxBefore` 为 null /
`read-only` / `workspace-write` / `danger-full-access`。模板名称最多 120 字符且不超过
480 UTF-8 字节。显式编辑和导入拒绝无效字段，而不是静默丢弃；资源可用性另由现有诊断检查。

推理强度由 DSH 原生模型选择控制；预设编辑器不再允许修改。旧预设的 `reasoningEffort` 仅为导入／导出兼容保留，不覆盖模型选择。Trace 保留 requested/effective，并以 `stage: "selection"`、`reason: "native-model-selection"`、`code: "DSH_MODEL_SELECTION_OWNS_EFFORT"` 标记未应用的预设值。`temperature`、`maxTokens` 与 `stop` 继续通过现有 `agent/request` 接口应用；明确参数拒绝时仅对 Tavern 自己的覆盖执行有限回退，输出开始、取消或无关错误均不重试。
导入/保存/导出还会保留最多 100 字符、非空白且不含控制字符的其他 provider effort ID；
编辑器可显示并保留该值，不会仅因不在菜单常用值中而清除。更新时省略此字段保留原值，
显式传入 null（UI 的继承选项）清除 Tavern 覆盖。资源保存成功不表示目标 provider 支持
该 effort；实际请求以目标模型/provider 的能力与默认值为准。

### 世界书历史审计

`GET /traces?sessionId=` 的 `records[].worldBooks[]` 是保留兼容的公开面，每本书含
`resource`、`budget` 和 `decisions[]`。决策包含条目身份/名称、included/rejected、原因、
主次关键词及匹配结果、分组、概率、tokenCost 和请求/实际位置等审计字段。
`decisions[].entryId` 是字符串化的书内 UID；`resourceId` 标识所属书，`entryName`
取自条目的 comment/name，允许为空。该摘要最多保留 16 本书、合计 128 条决策；entryId
超过 120 个 UTF-16 单位、resourceId 超过 200 个单位会带省略号截断，不是完整资源清单。
新 v3 来源的对应身份及旧候选兼容规则见 [世界书条目标识](PROMPT_API_V3.md#世界书条目标识)。

### 当前配置与资源读取示例

只读绑定且不运行装配时，先预览 current 配置，再按需获取资源详情。调用方明确提供
sessionId。v1 的 error 可能是字符串或结构化对象，不能按 v2 统一错误形状假定。

```js
const base = '/pmp-dsh-tavern/api/v1';
async function readJson(path, options = {}) {
  const response = await fetch(base + path, { credentials: 'same-origin', ...options });
  const data = await response.json();
  if (!response.ok || !data.ok) {
    const message = typeof data.error === 'string' ? data.error : data.error?.message;
    throw new Error(message ?? `HTTP ${response.status}`);
  }
  return data;
}
const preview = await readJson('/session-configurations/preview', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ source: { mode: 'current', sessionId } }),
});
const characterId = preview.selection.characterCardId;
const character = characterId === null ? null
  : (await readJson(`/characters/${encodeURIComponent(characterId)}`)).character;
```

preview 返回 `{ok,selection,contents,diagnostics,available}`；`contents` 是资源引用与摘要，
不是完整文档。`available:false` 表示存在缺失或无效资源，详情读取也可能单独失败。
预览不会创建会话或应用绑定。预设/角色/用户关联的独立世界书要通过各自子资源读取，
内嵌世界书就在角色文档中。这些读取不承诺跨请求快照一致性。

### 角色卡侧边栏顺序

角色卡列表明确区分三种排序模式：`updated` 按 `updatedAt` 降序（同一时间再按名称、ID），`name` 按名称 A→Z（中文使用 `zh-CN` 排序），`custom` 按用户拖拽顺序。拖拽只写资源库状态，不修改角色卡原文或 `updatedAt`；切换到其他模式也不会清除已保存的自定义顺序。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| PUT | `/characters/order` | 请求：`{ mode, characterIds? }`；返回：`{ ok: true, characters: [...], sorting: { mode } }` | 已实现 |

`mode` 必须是 `updated`、`name`、`custom` 之一。`custom` 不带 `characterIds` 表示切回并恢复已保存的自定义顺序；若尚无保存序列，则以当前资源顺序初始化，并把切出期间新增的卡追加到末尾。只有真正重排时才传 `characterIds`，它必须恰好包含当前存储中的全部角色卡 ID，每个 ID 只出现一次，最多 4096 项；未知、重复或遗漏均返回 400，失败时原状态不变。其它模式拒绝 `characterIds`。成功模式和自定义顺序分别保存在 `character-state.json` 的 `characterSortMode`、`characterOrder`。自定义模式中新建或导入的角色卡追加到末尾，删除角色卡同步清理其顺序项。`GET /characters` 同时返回 `sorting: { mode }`。

### 缺失角色卡与重新关联

删除角色卡时，资源正文和封面仍会删除，session 的失效选择仍会清理；角色卡库另外保留一条有界 tombstone（原 ID、显示名称、可用时的源文件 SHA-256），使 catalog 中仍引用该卡的周目可以显示在人类可读的“缺失角色卡”区域。新建周目同时在 `ext.pmpDshTavern` 快照 `characterId`、`characterName`、可用时的 `characterSha256`，不会把角色卡正文复制到 timeline。

重新导入角色卡后，先用唯一 SHA-256 匹配 tombstone；没有散列匹配时，仅在缺失名称和现存名称双方都唯一时使用规范化同名匹配。唯一匹配会自动重关联；多个同名候选不自动猜测，由侧边栏选择目标卡。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| POST | `/characters/relink` | 请求：`{ previousCharacterId, characterId }`；返回：`{ ok: true, relinkedPlaythroughCount, relinkedSessionCount }` | 已实现 |

v1 `/characters/relink` 是缺失资源恢复面：它以 catalog revision 作 CAS，把所有引用旧 ID 的周目归属改为目标卡，并在同一批 session selection 写入中更新 root、swipe、branch 后代会话。v2 `/playthroughs/:id/relink-character` 是周目生命周期面：只迁移指定周目和它的全部后代 session。内置前端会按“唯一 SHA-256，其次双方唯一同名”的自动归类规则评估目标；不匹配时显示警告，但用户仍可明确确认，后端不会用启发式规则否决显式选择。

两种重新关联都会拒绝覆盖与待迁移周目原归属无关的第三张角色卡绑定。session 批量写入失败时会以刚写入的 revision 尝试回滚 catalog。v1 恢复成功后才清除 tombstone；工作区未绑定时自动恢复会延后而不会静默丢弃 tombstone。关键开始、成功与延后原因写入 `ctx.logger`。

### Conversation 显示设置

`/conversation-settings` 是 v1 bundled UI 合同，与 `/ui-settings` 分离。它只持久化魔丸 RP conversation 的显示偏好，不进入 profile、提示词、timeline、DSH history 或导出正文。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/conversation-settings` | 请求：无；返回：`{ ok: true, settings: { schemaVersion: 1, textScale, actionScale, bubbleStyle?, interactiveCards?, scriptEnablement?, renderingAdapters? } }` | 已实现 |
| PUT | `/conversation-settings` | 请求：`{ textScale, actionScale, bubbleStyle?, interactiveCards?, scriptEnablement?, renderingAdapters? }`；返回：同 GET | 已实现 |
| DELETE | `/conversation-settings` | 请求：无；返回：恢复两个字段为 `1` | 已实现 |

`scriptEnablement` 保存普通本地选择，格式为 `{ schemaVersion: 1, entries: [{ owner, key, enabled }] }`，最多 128 条。owner 使用角色/预设资源 ID；全局依赖使用规范 RP 工作区的 SHA-256 身份。Helper 优先使用原条目唯一 ID，否则按源码 SHA-256 标识唯一内容；重复源码只有名称唯一时才使用源码与名称摘要组合，排序不参与身份。无 ID 源码或用于区分的名称变化后继承来源默认；仍无法区分的重复条目不支持逐条保存覆盖，保持各自来源默认，需先在原卡添加唯一 ID。新资源 ID 与原卡导出不携带本地选择。省略或 DELETE 清除覆盖；外观页的恢复默认操作保留脚本选择及总开关。此设置仅持久化开关选择；来源或选择变化须更新选定依赖。已下载且开启的脚本可读写当前绑定变量，内部执行绑定不持久化。

`renderingAdapters` 保存普通兼容模式覆盖，格式为 `{ schemaVersion: 1, entries: [{ owner, source, mode }] }`，最多 128 条；`source` 为 HTTPS 来源，`mode` 为 `builtin` 或 `original`。省略条目默认按精确导入入口与支持的调用语义选择本地能力合同，`builtin` 明确要求内置能力、不支持时停止，`original` 选择原代码图。此偏好不含审批、摘要、源码或写许可；内置 MVU 不下载或执行上游模块，原版代码仍需下载并核验缓存内容摘要。owner 隔离、复制不继承，外观恢复保留此偏好，省略或 DELETE 清除覆盖。

可选 `bubbleStyle` 与布尔值 `interactiveCards` 遵循[显示协议](CONVERSATION_PRESENTATION.md)，请求体上限 384 KiB；省略或 DELETE 恢复默认。用户创建/PATCH/导入/导出支持可选栅格 data URI `avatar`，上限 128 KiB；null 清除，PATCH 省略则保留。timeline 的 `ext.pmpDshTavern.appearance` 遵循同一文档，通过现有 revision/CAS 写入，非法元数据返回 `PLAY_APPEARANCE_INVALID`。

两个 scale 均为 `0.75`–`1.5` 的有限数值，步进 `0.05`；PUT 是完整替换并拒绝未知字段。`textScale` 作用于魔丸用户/助手正文与 greeting（含空周目 opening dock），`actionScale` 只作用于 durable QA 末尾的复制、swipe、分支、回退和编辑操作行。

### 预设导出

`GET /presets/:id/export` 返回 `application/json` 附件。服务端以保存的 ST 原文为底稿，保留未知顶层字段、prompt 字段、其它 `prompt_order` 和扩展；同时用 Tavern 当前规范化状态覆盖名称、采样参数、prompt 内容/顺序/开关以及当前 Chat Completion order。因此导出反映当前编辑结果，不等同于直接下载导入时的 `source.raw`。

导出的正文是可重新传给 `POST /import` 或导入 SillyTavern 的 Chat Completion preset JSON。Tavern 专属的 `systemPromptMode` 没有对应 ST 字段，不写入导出文件；资源携带的原生正则仍位于其原有 ST 路径。该 GET 不改变选择、session、资源或 operation log。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/presets/:id/export` | 请求：无；返回：ST JSON 附件；`Content-Disposition: attachment` | 已实现 |

### 资源携带的原生 ST 正则

预设与角色卡使用一致的子资源合同：

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/presets/:id/regex-scripts` | 请求：无；返回：`{ ok: true, regexScripts: [...] }` | 已实现 |
| PUT | `/presets/:id/regex-scripts` | 请求：`{ regexScripts: [...] }`；返回：`{ ok: true, regexScripts: [...] }` | 已实现 |
| GET | `/characters/:id/regex-scripts` | 请求：无；返回：`{ ok: true, regexScripts: [...] }` | 已实现 |
| PUT | `/characters/:id/regex-scripts` | 请求：`{ regexScripts: [...] }`；返回：`{ ok: true, regexScripts: [...] }` | 已实现 |

`PUT` 是有序数组的完整替换，不是逐字段 merge；数组顺序就是同一资源内的执行顺序。数组元素必须是对象；服务端不改写原生 ST 字段，也不丢弃规则内未知扩展字段。适配器优先写回资源已有的 `regex_scripts` 路径；没有现有数组时，预设写入 `extensions.regex_scripts`，V2/V3 角色卡写入 `data.extensions.regex_scripts`，V1 角色卡写入 `extensions.regex_scripts`。资源中的其他字段保持不变，写入仍经过对应 store 的原子保存和总文档体积限制。

这个 v1 子资源只编辑预设或角色卡原文。它不组合全局正则，不计算当前 session 最终生效集合，不修改历史、timeline 或 AI 请求；魔丸显示管线只把保存后的资源数据作为渲染投影读取。失败响应沿用所属资源 API 的既有格式与状态码。

魔丸正则页的“预设绑定/角色卡绑定”新增、导入、编辑和删除均使用上述原生子资源，而不是把规则保存在工作区全局 `ui/regex.json` 后仅附加 resource scope。旧版本已经这样保存的本地 scoped rule 会在对应资源再次成为当前绑定时进入待迁移状态；用户点击保存后，规则写入资源原文并从全局文档移除。迁移按 rule id 与已有原生规则去重，不会仅因打开面板就改写资源。

### 预设/角色卡关联独立世界书

预设与角色卡可以关联零本或多本已经存在的独立世界书：

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/presets/:id/world-books` | 请求：无；返回：`{ ok: true, binding: { presetId, worldBookIds } }` | 已实现 |
| PUT | `/presets/:id/world-books` | 请求：`{ worldBookIds: [...] }`；返回：同 GET | 已实现 |
| GET | `/characters/:id/world-books` | 请求：无；返回：`{ ok: true, binding: { characterCardId, worldBookIds } }` | 已实现 |
| PUT | `/characters/:id/world-books` | 请求：`{ worldBookIds: [...] }`；返回：同 GET | 已实现 |

`PUT` 完整替换该资源的有序关系，重复 ID 稳定去重；资源或世界书不存在时拒绝写入。每个预设或角色卡最多关联 100 本。关系由 loader-owned 的 `resource-world-book-bindings.json` 原子保存，不向 ST 预设或角色卡原文写入 Tavern 私有字段。因此：

- 预设导出、角色卡 JSON/PNG 导出不会夹带这些 Tavern 本地关联；卸载插件后原资源仍可按 ST 原生语义使用；
- `DELETE /presets/:id` 或 `DELETE /characters/:id` 清理该资源拥有的关系；删除独立世界书会从会话、用户、预设和角色卡关系中清理对应 ID；
- 角色卡复数路径 `/world-books` 表示关联独立资源；单数路径 `/world-book` 仍表示编辑角色卡自身的 `character_book`。两者可以同时存在。

loader 的独立书合成顺序固定为：会话显式绑定、用户关系、预设关系、角色卡关系；相同 ID 只执行一次，但 audit/resource summary 保留全部 `bindingSources`。角色卡内嵌 `character_book` 在上述独立书之后进入同一个 matcher。`GET /active` 的 `worldBookSelection` 公开 `explicitIds`、`userBoundIds`、`presetBoundIds`、`characterBoundIds`、`effectiveIds`、`duplicateIds` 和 `order`。

世界书面板直接陈列这些来源。当前角色卡没有 `character_book` 时，前端可以先建立 `{ name, entries: [] }` 草稿，再由现有 `PATCH /characters/:id/world-book` 保存；这是创建可随卡导出的内嵌书，不等同于绑定独立书。

### 无会话开场草稿

在 v2 Play 基地址下，`POST /drafts` 保存 `{ characterId, source?, selection?, assemblyPresetId? }`，不创建 DSH 会话。`GET /drafts/:id` 返回 `{ draft, playthrough }`。`PUT /drafts/:id` 要求 `expectedRevision`，接受 selection、assemblyPresetId、variables、importContextRef、resetVariables、modelSelection 或 permissionPreset，不允许更换角色身份。 `POST /drafts/:id/preview` 接受 `{ expectedRevision, preset? }`，只读预览此开场草稿的当前资源、变量和调用者的装配规则；省略 preset 时使用草稿快照。返回 `{ ok, preview }`，其中 `scope:'opening-draft'`、`draftId`、`draftRevision`、`pendingInputsIncluded:false`。不创建原生会话、不写历史、不调用模型；配置变化或开始首次发送后返回 409。

`modelSelection` 为 `{ provider, model, reasoningEffort? }` 或 null（DSH 默认）；`permissionPreset` 为 DSH 权限标识或 `tavern-rp`，null/缺省表示 RP 安全模式。选择只保存草稿，materialize 时通过公开 DSH API 应用；不受理失效模型或权限。`PUT /rp-mode` 还接受 `{ sessionId, active:false, permissionPreset }`，在关闭 RP 的同一执行边界应用原生权限；响应中的 `pendingPermissionPreset` 表示待应用选项。

`POST /drafts/:id/materialize` 接受 `{ expectedRevision, operationId, text }`，准备唯一、持久预留的会话并返回 `{ sessionId, requestId, accepted }`，自身不发送模型请求。若尚未受理，调用既有 `/sessions/:id/user-message`，传同一 text 与 requestId。`POST /drafts/:id/cancel` 在未受理时清理绑定、释放无绑定空会话并恢复草稿，`draft.lastInput` 保留该次输入用于重新打开开场；已受理时停止真实会话并保留历史。MVU 草稿 scope 为 `{ mode:"draft", playthroughId, characterId, greetingIndex, selectionToken? }`，不含 sessionId。卡片写授权仍要求当前精确 selection token 和已就绪来源的执行证明。

### Tavern 周目分支组合

内置 RP 视图不覆盖 DSH 原生 fork。它在目标 adopted assistant 的 `endEventId` 调用公开 `POST /sessions/:id/branch`，先用 `/messages` 验证子 session 继承了该 durable user/assistant 区间，再创建新周目目录和截至该 QA 的 timeline 副本。副本只把目标 adopted variant 的 `sessionId` 重定向到子 session，随后用 catalog CAS 追加新周目并通过按 id 的 focus 校验。这样新周目保留 DSH 权威上下文，再次从侧边栏进入时也会打开可继续对话的 branch session；源 timeline、源 variant 和 DSH 原始消息不变。

这仍是现有原子 API 的客户端组合，不是跨 session、目录、timeline、catalog 的大事务。branch 已成功而后续文件写入失败时可能留下未归档的 DSH 子 session 或工作区孤儿文件；每一步由现有 `ctx.logger` operation 记录，客户端不通过删除原始历史来伪造回滚。

“在本周目从这里继续”复用相同的 DSH branch 与 inherited durable range 校验，但不创建目录、timeline 副本或 catalog 条目。客户端仅以 timeline CAS 把 `head` 移到 `{ continuationSessionId, targetNodeId, targetVariantId }`；旧后续节点仍保存在树中，但不属于当前活动路径。下一条真实消息完成后以目标 variant 为 parent 追加新 QA。它不是删除/改写 DSH 历史，也不伪造用户或 assistant 消息。

### 后端 operation log utility

生产代码通过 Tavern 自有事件合同接入；底层 `createOperationContext` 仍保留给既有调用方。阶段名不再承担公开事件语义，详见 [操作日志合同](OPERATION_LOGS.md)。

### 持久 operation 日志与前端合同

`GET /pmp-dsh-tavern/api/v2/operation-logs` 提供筛选、分页和单页 JSONL 导出。查询字段、记录格式、稳定事件、容量与升级规则统一见 [操作日志合同](OPERATION_LOGS.md)。

<a id="personality-cards"></a>

## 人格卡

路径相对 `/pmp-dsh-tavern/api/v1`，沿用 Tavern 的 HTTP 准入与 mutation 保护。人格库与 RP 角色库各自分配资源 ID，按会话单独绑定。一张人格卡的多个绑定共享成长历史。导入、编辑与导出沿用现有角色卡文档和格式限制。JSON/PNG 附件包含当前可编辑卡面；修订历史、经历和证据引用只保存在本地；已保存的心情可随卡导出。

| 方法 | 路径 | 输入与响应 |
| --- | --- | --- |
| GET / POST | `/personalities` | GET 返回 `{ok,personalities}` 摘要数组；POST 接收 `{name}`，201 返回 `{ok,personality}` 完整资源。 |
| POST | `/personalities/import?filename=…` | 请求体为 JSON 或 PNG 文件字节；201 返回 `{ok,personality,compatibility}`。 |
| GET / PATCH / DELETE | `/personalities/:id` | 读取完整资源；PATCH 接受角色卡已有的可编辑字段，返回 `{ok,personality}`；DELETE 删除卡并清理其会话绑定。 |
| GET | `/personalities/:id/json`、`/personalities/:id/png` | 当前卡面附件。 |
| GET / POST | `/personality-selection` | GET 用 `?sessionId=…`。POST 用 `{sessionId,personalityId}`，传 null 显式解绑。新建会话可加 `defaultIfUnbound:true` 设置或刷新继承值，保留显式选卡、解绑以及旧数据中的已有绑定。返回 `{ok,personalityId,personality,notice}`，POST 另含 `applied`。运行中切换返回 409 `PERSONALITY_AGENT_RUNNING`。 |
| GET / PUT | `/personalities/:id/evolution` | GET 返回 `{ok,evolution:{revision,config,current,history,availableSources,pendingCount,deferredCount,deferredReasons}}`。PUT 用 `{enabled,referenceSource?,assessmentInterval?,refreshMode?,assessmentModel?,assessmentInstructions?,expectedRevision,operationId}` 修改配置，返回同形状。 |
| POST | `/personalities/:id/evolution/rollback` | `{targetRevision,expectedRevision,operationId}`；0 恢复卡面基线，其它值须对应已有历史条目。回滚本身是新修订。 |
| GET | `/personalities/:id/evolution/:revision/evidence` | 按记录的 DSH 身份/事件或外部固定版本取证；检查 `evidence.available` 后使用 `evidence.text`。无法核对时显示不可用。 |
| GET | `/personalities/experiences` | 指定 `sessionId` 或 `personalityId` 其中之一。按记录时间倒序返回 `items,nextCursor`。用 `beforeId=nextCursor` 继续，`limit` 为 1–200，默认 100。 |
| POST | `/personalities/experiences/source` | `{id,index}` 从已存引用按零基下标核验原文，返回 `sessionId,text` 和可用的 `turn`。原文缺失或版本不符返回 404。 |
| POST | `/personalities/experiences/preview` | `{id}` 返回撤回或恢复方向、前后值、关联影响、共享卡名、可能的阻止原因和确认用 `token`。 |
| POST | `/personalities/experiences/apply` | `{id,token}` 重新检查版本后执行。重复提交同一次已完成的确认不重复写入。冲突返回 409。 |
| GET / POST | `/personality-mood` | GET 用 `?sessionId=…`。返回绑定的 `resourceId/resourceName`、可绑定的 `resources`、`revision`、`automatic`、`assessmentModel` 和已衰减的 `moods[]`。旧字段 `mood` 为第一项或 null。已打开的原生会话另返回 `reply`。 |

写入提供 `sessionId`、当前 `personalityId` 和最近读取的 `expectedRevision`。用 `moods:[{family,variant,intensity,reason?}]` 提交整组感受，空数组清除。六类为 `anger/fear/joy/sad/interest/surprise`，强度为 1–3，默认性质为 `graded`，愤怒还支持 `unfair/blocked`。旧的单项 `mood:{feeling,intensity,reason}`（强度 1–5）和 `automatic` 仍有效。`assessmentModel` 设为 `null` 时跟随发起该轮的会话模型，也可以传 `{provider,model}`；该设置随绑定的心情资源保存和导出。提交整组时，对改动项传 `edited:true` 重新计时；其他项原样带回 `updatedAt` 并传 `edited:false`，即可保留它们各自的衰减时间。绑定或内容有变化时，旧修订写入返回 409。

用 `{action:"bind",resourceId}` 换绑到现有资源。用 GET `?sessionId=…&personalityId=…&export=1` 下载带原时间戳的情绪 JSON。可附 `resourceId` 和 `expectedRevision` 防止下载到刚被换绑或改动的状态。再用 `{action:"import",resource,name?}` 导入为独立副本并绑定。情绪单独导出包含当前共享状态、原因与设置。人格卡 JSON/PNG 通过可选的 `extensions.dsh_tavern_mood` 携带同样的数据，不含迁移备份和经历。

用单独的 POST `{sessionId,personalityId,expectedReplyRevision,skipNextReply}` 预约（true）或取消（false）下一次回复暂停心情。`expectedReplyRevision` 取自最新的 `reply.revision`。生命周期为 `idle → pending → active → idle`。人工输入开始该轮时生效，工具步骤和重试共用一个决定。冲突返回 409，应重新读取状态。暂停仅影响本次表达，心情强度和后台判断继续使用已有设置。

成长默认开启，`referenceSource` 默认为 `original`。合格的非 RP 普通用户回合完成后，由 Host 异步调用该回合的模型，判断是否修订人格对自身的认识。无实质变化时不生成历史条目。有效修订包含 `before/after/behavior/boundary/reason` 和证据引用。

`assessmentInterval` 为同一人格、同一会话凑齐后评估的合格回合数（1–8，新记录默认 4，旧记录保留其间隔）。明确要求记住教训或重新认识自身职责可提前触发判断。单个回合参与评估的用户与助手正文合计上限为 24,000 UTF-16 码元，超过时跳过。待评估批次仅保留事件引用与内容哈希；禁用学习、切换依据或回滚会清理待评估批次。

原生 `/grow` 将当前人格在本会话有据可查的未处理回合送入同一个后台评估队列，也可在关闭自动成长时使用。Host 核对会话、人格绑定、原始回合和证据版本。DSH 保留命令执行审计，命令自身不作为学习依据。`/grow status` 仅查询当前 Host 最近的手动评估结果；已保存的修订可在成长历史中长期查看。旧会话若没有能核验人格绑定的待评估回合，先使用当前人格完成一轮新对话。

`assessmentModel` 为 null 时跟随已完成回合的 provider 和模型，也可保存 `{provider,model}` 作为本卡的成长判断模型。选择的路由失败时会延后评估。`assessmentInstructions` 为最多 6,000 个 UTF-16 码元的判断准则；空字符串恢复默认。最终判断提示词还包括固定的证据和 JSON 输出协议。

`pendingCount` 是该人格所有会话尚待评估的回合总数，含暂时无法取证的 `deferredCount` 个回合。`deferredReasons` 按原因计数。后续同会话的合格回合按 1、2、4、8、最多 16 回合的间隔重试，重启保留进度。每次最多核查 16 个引用、发起 2 次模型评估。有足够可核对的引用时先处理这些回合；外部来源不可用时保留原引用。

后台评估有依据的自我修订时，需说明适用边界和反例，并引用可核对的用户原话、实际工具结果或外部条目。工具证据来自同一回合、可和调用对应的追加结果，最多取 4 段，各最多 1,200 个码元，计入 24,000 个码元的总预算。持久记录只含所引工具事件的位置、名称和哈希。格式无效的评估按 4、8、16、最多 32 个后续回合退避。相同外部条目的重复摘要不会增加独立支持。

`refreshMode` 默认 `immediate`，下次请求读当前版本。选 `session-compaction` 时，活动 DSH Session 首次正式装配固定当时的自我认识，直到收到成功的 `compaction/end`。已打开的会话可能显示库里有新版，而实际发送的是旧版。预览只读；会话对象重新建立、卡面被编辑或重新绑定、用户改配置或回滚时会重新取版。冻结仅作用于自我修订，不冻结人物卡文本、心情或 provider 缓存。成长写入使用人格自己的 revision 与 operationId，同操作同参数可重放，过期 revision 或异参复用返回 409。心情有独立 revision，冲突后先重新读取当前值。

可信 Host 插件可以注册 `ctx.get('tavernPersonalityEvidence')`（协议 1）。`list()` 返回可选来源 ID；`register({id,resolve,read?})` 返回注销函数。`resolve({personalityId,origin,signal})` 返回固定条目的 `{id,version,text,checkCurrent}` 或空结果。`checkCurrent()` 同步复核此条目版本与访问范围仍然有效。可选 `read({personalityId,id,version,origin,signal})` 供历史证据回读使用。外部来源的历史引用包含来源 ID、条目 ID、版本与 DSH 事件坐标；正文保留在提供方。来源未注册、原始版本或内容哈希无法核对时，历史回读报告不可用。

要使用 Hindsight，在 Tavern Host 配置中设置以下选项，重载后在「成长」选择 `hindsight`。填写已经授权读取的人格 ID 和 DSH 会话 ID，可省略不需要鉴权的 `apiKeyEnv`。

```json
{
  "personalityHindsight": {
    "baseUrl": "http://127.0.0.1:8888",
    "bankId": "example-bank",
    "apiKeyEnv": "HINDSIGHT_API_KEY",
    "bindings": [{ "personalityId": "example-personality", "sessionIds": ["example-session"] }]
  }
}
```

该适配器只读已入库的记忆。它按 `conversation:<sessionId>` 查找最多 16 条候选，再核对最多 8 条的正文与来源块。有效的 `world` 或 `experience` 条目必须带 `harness:dsh` 和 `source:chat`，来源块须能对应到一次完整 DSH 交互。历史读取会重新核对版本。纯摘要、混合多回合的块及失效条目无法用作本轮依据。适配器不会代用户写入记忆；接入方需先配置 Hindsight 的 DSH 会话采集。[官方采集实现](https://github.com/vectorize-io/hindsight/blob/0bd55015393d224deec1073d63b24bcc0faad164/hindsight-integrations/coding-agents/src/core/chat.ts)

手动心情跟随人格；新心情资源默认开启自动更新，既有资源保留已保存的开关。启用时，一轮原生对话正常完成后可异步调用模型判断；无需出现特定情绪词，判断可以返回不变。每份资源在滚动一小时内最多发起四次判断。手动与自动心情都由绑定资源跨会话共享。读取按距上次设置的时间计算强度，当前试行半衰期为 4 小时；降至零的状态不装配。装配详情和证据边界见 [Prompt Trace](PROMPT_API_V3.md)。

## v3 提示词装配审计

前缀 `/pmp-dsh-tavern/api/v3`。提供只读提示词装配记录与来源追踪。

| 方法 | 路径 | 作用 | 状态 |
| --- | --- | --- | --- |
| GET | `/capabilities` | 合同能力、来源映射与容量限制 | 已实现 |
| GET | `/sessions/:id/assemblies` | 不含段落/context/系统消息正文的历史索引 | 已实现 |
| GET | `/sessions/:id/assemblies/:recordId` | 冷读取官方历史并验证恢复段落/context 正文；schema 4 来源只返回 metadata/hash/counts，旧 schema 3 详情仍可能含存量 `source.text` | 已实现 |

字段、示例、错误码与持久化见 [v3 详细合同](PROMPT_API_V3.md)。
`/sessions/:id/sources` 不属于 v3 合同并返回 404；当前配置及完整资源请读 v1。

## 浏览器端 Chrome 模式服务

Tavern client 通过 DSH `0.2.2-rc.1` 公开 Cordis `ctx.provide` 注册稳定服务名 `pmpDshTavernChrome`。这是 Tavern v2 自有合同，不是 DSH Host API；它只提供 `native|play` 生命周期，不拥有或仲裁任何 slot、view 或第三方插件 UI。

公开 face：

- `getMode()`、`getSnapshot()`：同步返回冻结的 `{ mode, revision }`；旧服务端的 revision 可为 `null`。
- `subscribe(listener)`：注册后立即同步通知当前快照，返回幂等 disposer。
- `refresh()`：通过 `GET /v2/chrome` 回读并提交权威快照。
- `setMode(mode)`、`switchMode()`：串行写入；只有 `PUT /v2/chrome` 成功返回后才更新本地状态。
- `when(mode, setup)`：进入目标模式时 setup，离开、取消注册或服务卸载时 dispose；异步 setup 迟到也会立即清理。

必需依赖的插件可声明 `inject: ['pmpDshTavernChrome']` 后读取 `ctx.pmpDshTavernChrome`；兼容性可选插件应使用 `ctx.get('pmpDshTavernChrome')` 并在缺失时保持自己的 native/fallback 行为。第三方不得重新 provide 同名服务，也不得依赖 Tavern 内部的 React state、`playSlots`、EventSource 或 timer。

内部 transport 默认通过初始 `GET /v2/chrome`、window focus 回读和1秒轮询同步快照，不额外占用每个页面的常驻 SSE 连接。尚未完成的回读由轮询和 focus 共享，避免网络堵塞时反复排队。`GET /v2/chrome/events` 仍可供显式 SSE 消费方使用；向内部 adapter 显式传入 EventSource 实现时，连接失败或断线会启用轮询，SSE恢复后停止轮询。BroadcastChannel 不属于合同。服务卸载会停止transport并清理所有 `when` effect；多个第三方插件的注册互相独立，各自只清理自己拥有的slot/UI。

第三方 DSH 插件、独立 Web 客户端、surface 所有权、原子动作组合与卸载降级的完整说明见 [FRONTEND_INTEGRATION_zh-CN.md](FRONTEND_INTEGRATION_zh-CN.md)。当前没有配置文件一键替换魔丸、frontend provider registry 或动态 bundle loader。

## 渲染执行绑定

这些内部路由把可用且已开启的卡片执行绑定到准确源码和 scope，不建立用户层面的批准状态。历史字段 `downloaded:true` 表示执行来源已就绪，包含本地 MVU 初始化代码；执行包摘要不代表下载或核验了上游 bundle。

| 方法 | 路径（v1 下） | 输入／结果 | 状态 |
| --- | --- | --- | --- |
| POST | `/rendering-write-grants` | 可信渲染器提交 `{source,sourceIdentity,executionId,downloaded:true,enabled:true}`；source 为完整执行包 JSON，identity 为 `{version:1,sha256,scope}`。Host 重算 SHA-256，返回 `{ok:true,grantId,sourceIdentity}` | 200；格式／身份不符 400；超限 413 |
| DELETE | `/rendering-write-grants/:grantId` | 停止内部绑定；重复删除幂等 | 200 |

沿用本机 peer、Host、Origin／桌面 token、JSON 媒体类型与 DSH admission 检查。`tavernRenderingAuthority.resolve({grantId,sourceIdentity})` 返回 null 或 `{valid:true,write:true,scope}`；同步 `isCurrent` 在 MVU 最终提交前复核。内存最多保留 64 个活动绑定，不保存源码正文；没有批准到期期限，卸载全部清除。脚本开关与运行时清理撤销旧绑定，刷新时从本地能力或持久下载缓存自动建立当前新绑定。scope、来源 schema、CAS 与幂等仍保留。原生卡片变量发出事实供 manager 观察；manager 的模型/store/retrieve 策略保持独立。详见 [MVU](MVU.md)。

标准版与可选 core 的能力、迁移及证据范围见[装配策略](REQUEST_ASSEMBLY.md)。对所选后端检查 capabilities() 与 requireAvailable(preset)。


## 渲染缓存存储

v1 前缀 `/pmp-dsh-tavern/api/v1/rendering-cache` 提供资源与执行 API 尚未覆盖的惰性缓存存储原语。接口不下载 URL、不执行源码、不授予执行或写权限。所有路由沿用本机 peer、Host、Origin／桌面 token、JSON 变更媒体类型与 DSH admission 检查。

| 方法 | 路径 | 结果／输入 |
| --- | --- | --- |
| GET | `/graphs` | `{ok:true,value:{graphs,sources}}`；图元数据与去重源码，每份源码只返回一次 |
| GET | `/graphs?metadata=1` | 仅已存图元数据 `{ok:true,value:{graphs}}`，不含源码字节 |
| GET | `/graphs?owner=` | `{ok:true,value:{generation,pending?,graph?}}`；含原文的 owner 图；缺失时 generation 为 0 |
| POST | `/graphs?owner=` | `{}`；递增代次、置 pending、保留旧引用；返回代次 |
| PUT | `/graphs?owner=` | `{generation,graph}`；仅当前且 pending 的代次可发布；返回布尔值 |
| DELETE | `/graphs?owner=` | 释放引用并保留更新的无源码代次墓碑；返回代次 |
| POST | `/graphs/import?owner=` | 旧缓存 `{generation,pending?,graph?}`；仅 Host 没有该记录时导入；返回布尔值 |
| GET | `/sources?url=` | 精确 URL 最新已引用版本：`{content,contentDigest,downloadedAt}` 或 null |
| GET | `/opening` | 固定惰性文本 `{generation,content}`；缺失 content 为 null |
| PUT | `/opening` | `{content,onlyMissing?}`；核对登记 URL／摘要／大小，可要求只导入缺失的旧记录；返回布尔值 |
| DELETE | `/opening` | 释放固定文本并保留代次墓碑 |

源码以 UTF-8 文件保存于 `<storageDir>/rendering-cache/sources/`，由精确 URL 与 SHA-256 标识；`index.json` 保存代次与引用。发布检查整个环境的 512 份源码／64 MiB 物理预算（包含固定开场数据）、每份 8 MiB、4096 个 owner 记录、每图 2 MiB 元数据和整个索引 16 MiB 元数据。先原子写入新源码，再发布索引，最后回收失去引用的旧文件；读取核对文件大小与摘要。同一 Host 的并发请求通过代次 CAS 防止陈旧发布；快照是读取结果，不是执行租约。浏览器下载仍使用 CORS、无凭据与禁重定向。旧浏览器缓存迁移保留原件，失败可重试，不覆盖 Host 记录或墓碑。卡片不能访问这些存储接口；执行绑定与脚本选择仍独立管理。

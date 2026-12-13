# Prompt assembly Trace and primitive API v3

Contract version: Tavern **3.2.0**, targeting DSH **0.2.2-rc.1 / 0.2.3-alpha.3 / 0.3.0-rc.1**.

[中文](PROMPT_API_V3.md) · [API index and scope audit](API_en.md#api-scope) · [Verification](TESTING_en.md)

On alpha.3, DSH records named system sections as separate text blocks. Trace checks names, block positions and hashes against the delivered message. UTF-16 offsets address concatenated block text before provider formatting. Context references use the admitted snapshot inside the Host reminder wrapper.

Request layout CRUD, application, preview, recorded request references and the optional advanced core extension are documented in [Request assembly](REQUEST_ASSEMBLY_en.md).

DSH 0.2.2-rc.1 refreshes registered runtime facts during request admission. Trace contexts use the official durable snapshot observed in the actual request, preserving literal text and context clearing. Earlier assembly text and current resources do not fill historical gaps.

## Purpose and compatibility

v3 exposes per-request assembly records and provenance. Tavern Trace uses the same HTTP
surface. Third parties can also observe, alter, and contribute sections through official
DSH `system-prompt/assemble`, and inspect complete requests through `llm/stream`. There is
no composer registry, exclusive owner, remote callback, or current-resource aggregate.

`/sessions/:id/sources` is not part of the v3 contract and returns 404. Current
resources, bindings, and configuration remain in v1. Historical `sections[].sources`
describes section-level relationships at capture time. Released v1/v2 routes remain
compatible. API v3, the Tavern package version, and DSH log format V4 are separate version numbers.

## Consumer read paths and compatibility boundaries

| Required content | Timing and interface | Boundary |
| --- | --- | --- |
| Current card, preset, user, lore source fields and bindings | v1 configuration preview and resource reads before assembly | Current data, not a snapshot of an earlier request |
| Named sections assembled for this request | The result of `await next()` in the official `system-prompt/assemble` waterfall | Inspect and return reordered sections from that result; do not prefetch historical v3 bodies as input for this request |
| Section/context bodies from a recorded request | v3 `/sessions/:id/assemblies/:recordId` | Returned after official-history reference verification; not a runtime composition-input API |
| A source field's original pre-assembly body | v1 for current fields; no new historical source-body archive | Schema 4 omits `source.text` and sets its `textStatus` to `not-stored`; neither assembled sections nor current resources are historical source originals |

Official sections may contain expanded macros, character overrides, or several mixed inputs. Reading an
associated official section returns its assembled result, not necessarily one original field. In particular,
`{{original}}` mixtures cannot be split back into source fields using names or counts. Not storing original
source bodies is the schema 4 design, not an unfinished placeholder.

Preset, RP character and world-book section names follow `pmp-dsh-tavern:part:<ordinal>:<kind>:<field>` as documented here.
The ordinal is padded to at least four digits and follows the current section order; kind/field name the
first source, not all contributors. Names can identify Tavern sections in this version, but are not
resource identities across requests or versions and do not guarantee one field per section. A plugin
reordering fields should identify the target version/contract and check its matches. Report zero matches
or ambiguity rather than silently contributing empty text or reusing a previous request's cache. Use the
recorded `sources[]` for provenance.

Return this request's assembly through the official waterfall to adjust its order. Synchronous section
providers do not imply that historical HTTP records must be prefetched. Waterfall execution order and
later plugins still affect the result; this API does not guarantee that one plugin always contributes the
last section. Check final system text at `llm/stream`; see the [official observer](examples/official-prompt-observer.mjs).
A read-only HTTP consumer cannot modify this request's assembly through v3 itself.

Documented released v1/v2 routes and response semantics remain public contracts, including the v1
world-book decision audit. Internal storage layouts, DOM, and undocumented services are not HTTP
contracts. v3 consumers should use the documentation for their version and check
`capabilities.contract === "prompt-trace-primitives"`. `apiVersion: 3` alone does not establish compatibility
with the former composer candidate. Composer, owner/mode, `suggestedCallConfig`, and the `/sources`
aggregate are outside this contract. Released contracts are documented at their matching tags;
handle added fields, nullability, and explicit unavailable states as documented.

## Minimal read-only HTTP surface

Root: `/pmp-dsh-tavern/api/v3`. Existing TCP peer, Host, and Origin checks apply. All
responses use `Cache-Control: no-store`. URL-encode explicit session and record IDs.

| Method | Path | Behavior |
| --- | --- | --- |
| GET | `/capabilities` | `{ok,apiVersion,contract,...}` with capabilities and retention limits |
| GET | `/sessions/:sessionId/assemblies` | `{ok,sessionId,records,storage}` index without section/context/system-message bodies |
| GET | `/sessions/:sessionId/assemblies/:recordId` | one historical detail resolved by a cold read |

Record IDs are opaque. Missing or evicted records return 404; this does not prove the turn
had no Tavern contribution. Invalid input returns 400, non-GET returns 405, and internal
failures return sanitized 500 `TRACE_READ_FAILED`. Detail calls use read-only Session
inspection. They do not activate an Agent or rerun assembly. Capabilities omit
`currentSources` and `maxSourceBytes`.

```js
const base = '/pmp-dsh-tavern/api/v3';
async function read(path) {
  const response = await fetch(base + path, { credentials: 'same-origin', cache: 'no-store' });
  const data = await response.json();
  if (!response.ok || !data.ok) throw new Error(data.error ?? `HTTP ${response.status}`);
  return data;
}
const sessionPath = `/sessions/${encodeURIComponent(sessionId)}`;
const { records } = await read(`${sessionPath}/assemblies`);
const latest = records.at(-1);
const detail = latest
  ? await read(`${sessionPath}/assemblies/${encodeURIComponent(latest.id)}`)
  : null;
```

Empty index response:

```json
{
  "ok": true,
  "sessionId": "example-session",
  "records": [],
  "storage": {
    "kind": "bounded-assembly-references",
    "maxRecords": 256,
    "maxRecordBytes": 2097152,
    "maxTotalBytes": 16777216
  }
}
```

An empty index means no retained record is available. A record may still be evicted between
the index and detail requests.

## Schema 4 records

New v1 audit and v3 assembly data share one schema 4 record in
`tavern-trace-records.json`. `captureId` / `legacyCaptureId` links one capture without
guessing from reusable turn/step/attempt or old v1 IDs. `sessionId/turn/step/attempt`
describes the request position. A turn can have multiple steps and a position can have
multiple observed requests. Attempt counts Tavern captures only; it is neither every network
retry nor the official `assistant/attempt` sequence. Request observation does not prove a
successful remote model response.

| Field | Meaning and boundary |
| --- | --- |
| `schemaVersion` | `4` for new records |
| `sections / contexts` | persisted name/index, character/UTF-16/UTF-8 counts, hash, provenance, source metadata, and official reference; no persisted `text` |
| `sources[]` | kind/resourceId/resourceRevision/field/identifier/role/relationship, hash and counts; `role` is the preset-requested role; `textStatus: "not-stored"`; no stored or recovered `source.text` |
| `selection / audit` | captured binding and v1-compatible resource/lore summary; later edits do not update it |
| `sessionRef` | Session identity, format version, creation time, and log cut used for cold-read validation |
| `systemMessageRefs` | official event references; no persisted `systemMessages` copy |
| `parameters` | Optional `{requested,effective,fallbacks,attempt}` metadata for preset parameter admission; older records may omit it |
| `delivery` | provider/model, tool names, system hashes, log version/cut, and verification result |
| `delivery.assemblyVerified` | true only when the candidate assembly uniquely matched one complete system message |
| `delivery.historyVerified` | true only when `assemblyVerified` is true and an official-history reference was established for the matched system message |
| `delivery.systemMessageIndex` | verified system-message index, not an index into all chat messages |
| `failureRef` | Optional official failure-event reference with its own session identity/cut and event seq/type/hash; it does not widen the prompt cut |
| `failureStatus` | `reference-only` in the index; detail reads return `available` or `reference-unavailable` after verification |
| `failure` | Detail-only `{code,message}` after verification; each field is a string or null, never persisted |
| `failureReferenceError` | Why a failure reference is unavailable; independently verified prompt bodies remain readable |

New records use `bodyStorage: "official-session"` and `sourceTextStored: false`. Statuses
include `assembled`, `request-observed`, `request-unconfirmed`,
`request-failed-before-observation`, `assembly-or-preparation-failed`,
`superseded-unconfirmed`, and `unloaded-unconfirmed`. Failure bodies are not persisted.
New records in the index normally retain persisted `contentStatus: "reference-only"`. After a
schema 4 detail read, body recovery reports `available`, `partially-available`, or
`reference-unavailable`. Detail reads do not replace `assembly-unavailable` or
`omitted-size-limit`.

### Preset parameter diagnostics

`parameters.requested` records the preset overrides proposed for the request. `parameters.effective` records values observed at the actual `llm/stream` boundary after DSH/adapter defaults; a request that fails before that boundary does not prove effective delivery. `parameters.attempt` identifies the parameter-policy attempt, separately from the Trace attempt and official stream identity.

Reasoning effort belongs to the native DSH model selection and is no longer editable in presets. Imported `reasoningEffort` values remain for round-trip compatibility and never override that selection. Trace retains requested/effective values and reports unapplied preset effort with `stage: "selection"`, `reason: "native-model-selection"`, and `code: "DSH_MODEL_SELECTION_OWNS_EFFORT"`. Existing `agent/request` integration still applies `temperature`, `maxTokens` and `stop`; only explicit rejection of Tavern-owned controls permits bounded fallback, never after output, cancellation or unrelated errors.

### Failure details

Failure reasons first reference `reason.failure` on the finish chunk of the current request's official `assistant/attempt`.
When assembly, preparation, or stream middleware errors have no such reason, the reference
uses official `turn/end.reason.error`. A detail request still performs one cold inspect,
validating prompt and failure references separately. Error bodies are read only for the
response, never copied into the Trace file or index. Missing, truncated, or altered history
produces an explicit unavailable state. Earlier records without references do not acquire
invented failure reasons.

`status: "request-observed"` may coexist with failureStatus: reaching the LLM boundary does
not establish success. A retry has its own record; a failed attempt is not attached to a
successful retry, nor a subsequent assembly failure to the preceding successful request.
Each record retains its most specific failure source, not a complete error cause chain or
the final outcome of the entire turn. Absence of failure does not prove success; cancellation
without an official error reason is not fabricated into an error.

The RP frontend and v2 `/messages` continue to project messages without failure placeholders.
Consumers that need failure details use v3. This does not change RP conversation display or
create assistant history.

## Official-history references and on-demand recovery

The recorder creates references only when they can be verified against the current public
model surface:

- log V4 system sections reference their `system/message` and a UTF-16 range;
- retained older-format references may identify `request/header.system`; new supported Host requests use V4;
- context sections reference the official `user/message` snapshot with `source.kind: "runtime-context"`, `form: "snapshot"`, and its named source section; historical V3 plugin wrappers remain recognizable;
- every reference binds event seq/type, text hash, and a fixed log cut; message references also
  bind message ID and content hash, while section references bind a range or named source section.

These are logical coordinates in the official DSH event view, not byte offsets into a
compressed log file. One schema 4 detail request performs one cold inspect of the target
Session and then validates references in the returned official event view. Long Sessions can
still be costly to read; this contract promises neither random log access nor O(1) detail reads.

Detail inspection cold-reads official Session history and verifies Session ID, format,
creation time, log cut, event type, message identity, hashes, ranges, and target hashes.
Only then does it return `sections[].text` or `contexts[].text`. Temporary
`systemMessages` appears only when a captured, non-empty `systemMessageRefs` list resolves
completely. If any captured reference fails, `requestContentStatus` is
`reference-unavailable`. Records without system-message references do not promise that field.

Source inputs in new schema 4 records have no official historical body reference, so their
`source.text` is never returned. Source hash, counts, and `textStatus: "not-stored"` remain
available. Old schema 3 details may still expose source bodies already stored before upgrade.
Consumers may inspect **current** resources through v1, but must not present current bodies as
historical source text.

Missing history, an unavailable cut, identity/format/hash/range mismatch, or read failure is
reported through `reference-unavailable`, `partially-available`, and a specific
`referenceError`. There is no reassembly, current-resource reconstruction, or plugin-owned
full-text fallback. `assembly-unavailable` and `omitted-size-limit` remain explicit. DSH
durable history is the body authority; Trace is an evictable index and explanation layer.

## One-way historical reference upgrade

The [offline upgrade](DSH_0.1.7_MIGRATION_en.md) verifies the official source/target migration before changing body/failure event coordinates, log cuts, delivery versions, and audit coordinates. V3→V4 references must resolve with the same body/error content on both sides. The tool also checks Session identity, hashes, and consistent record format markers. It retains `.pre-v4-coordinates` backups before replacing any plugin file and skips completed V4 records on rerun.

Pre-V3 `request-header-system` body references are explicitly unsupported by this upgrade and cause refusal before plugin publication. The reader does not guess a replacement system-message reference, rewrite on GET, or reconstruct historical text from current resources. Unconverted references may therefore remain explicitly unavailable after Host upgrade. Legacy snapshot bodies already stored in schema 3 remain historical copies, not newly reconstructed evidence. No rollback tool is provided.

## Assembly and provenance semantics

The loader expands preset markers, character overrides, macros, lore, and fallbacks in order,
then emits official `{name,text}` sections named
`pmp-dsh-tavern:part:<ordinal>:<kind>:<field>`. The ordinal is this assembly's position, not a
stable resource ID. Tavern adds no profile/preset name, ID, or `st-prompt` / character / user /
world-info identification wrapper to model-visible text. Identical tags authored in resource
content remain literal. Sections still join with two newlines.

Sources are captured during assembly rather than inferred from output. `sourceMapping:
section-contributors` promises section-level relationships, not character spans.
`{{original}}` may combine several sources; an override without original marks the replaced
preset source `placement-only`. A preset requested role stays in source metadata; every actual
contribution remains a system section.

Official assembly objects do not retain numeric registration order. `index` is the actual
array position. `offsetUtf16` includes two-newline separators and locates official content only
after assembly and reference verification. `characters` counts Unicode code points;
`utf16Units` and `utf8Bytes` are not token counts.

### Personality cards

With no policy or an older native-instructions rule, a selected personality uses `pmp-dsh-tavern:part:personality:<field>`. Slashes in a field path become colons in the section name. Each section records its card ID, source field and `resourceRevision`; `index` gives its actual order. For example, `mes_example` identifies the source field even when the assembled body has a style label and expanded macros. Effective self-revisions supply `evolution/after`, `evolution/behavior` and `evolution/boundary`; applicable temporary state supplies `mood`. These literal contributions carry the revision of their respective growth or mood store. When refresh waits for compaction, Trace records the pinned self-revision used in that request. The selection ID records the binding; consult the recorded fields and delivery evidence when a policy omits native instructions or a complete section overrides the result.

An explicit `tavern.personality` source provides `name`, `system_prompt`, `description`, `personality`, `scenario`, `mes_example`, `first_mes` and `post_history_instructions` field positions, plus independent `evolution` and `mood` positions. Alternate openings share the `first_mes` position; `source.field` retains the actual `alternate_greetings/<index>`. The older `card` position remains a master switch and shared placement for static fields. Fields placed separately or used as anchors retain their own `positionId`; remaining fields use `card` when shared placement applies. Positions describe assembly policy, without changing source fields or migrating historical records to the new granularity. See [personality usage](USAGE_en.md#use-a-personality-in-a-native-work-session) for controls and inheritance. Attribution follows observed sections and source fields, without assuming a fixed system message index. Native requests also record a full-request reference when no assembly policy is selected. An older record with only verified system sections can still show their message IDs and UTF-16 ranges in Trace; it cannot supply the full historical request or its message indices. Growth and automatic mood assessments are auxiliary model calls; their results enter subsequent ordinary requests. For independent access to revision evidence see the [personality API](API_en.md#personality-cards).

### World-book entry identity

New `kind: "worldbook"` sources carry these fields without a body copy:

| Field | Meaning |
| --- | --- |
| `resourceId` | World-book resource ID; embedded books use `character:<cardId>:embedded-world-book` |
| `entryId` | Normalized in-book UID as a string; null when absent, never inferred from a qualified ID |
| `qualifiedEntryId` | Complete Loader entry identity, normally `<resourceId>:<uid>`; null when absent |

For example, a v1 audit `entryId: "7"` corresponds to a new v3 source `entryId: "7"`, with
`qualifiedEntryId: "book-a:7"`. Join against the same record's `audit.worldBooks[].decisions[]`
using both resourceId and entryId; different books may reuse a UID. The v1 audit keeps its
existing count and string limits: UIDs over 120 UTF-16 units and resource IDs over 200 units
are clipped with an ellipsis. v3 sources retain complete identities. Missing, clipped, or
duplicate entries must not be treated as unique matches. `entryName` is a comment/name
display summary and may be empty; it is not an identity.

Earlier candidate sources lack `qualifiedEntryId`; their `entryId` may be a complete Loader
ID. Historical records remain unchanged. Detect the field's presence rather than relying
only on schemaVersion, and report unknown when identity cannot be established.
Loader fields such as `activeLoreEntries` continue to use complete IDs.

When expanding `{{char}}`, the Loader falls back from an empty or whitespace-only nickname
to the card name. A nonblank explicit macro context or nickname retains priority. The same
context is used to expand imported context text.

## Persistence, compatibility reads, and limits

`tavern-trace-records.json` is the canonical schema 4 store, atomically replaced through a
0600 temporary file. It stores metadata and official references only. New records contain no
section, context, system-message, or source-text copies.

Compatibility readers keep `tavern-traces.json` v1 metadata and `tavern-assemblies.json` schema 3
body snapshots read-only during normal Host use; they are not automatically reduced to
the new limits. The explicit offline coordinate upgrade may rewrite their verified audit coordinates after retaining pre-upgrade backups; existing snapshot bodies remain unchanged. The legacy v1 view retains its existing maximum of 128 records per Session;
actual retention for all new captures is controlled by the schema 4 store. Old v1 records
appear as `legacy-metadata-only`; old schema 3 details can still expose bodies that file already stored.
Compatibility reads do not make new records copy bodies and never provide a full-text fallback
for a new record.

All Sessions in one storage directory share the defaults: 256 records, 16 MiB total, and 2 MiB
per record. Per-record and total limits are configurable with hard ceilings of 4 MiB and 32 MiB;
record count is fixed. Oldest records are evicted first. Metadata/reference records that cannot
fit retain a minimal `omitted-size-limit` row rather than a deceptively partial detail. Corrupt
JSON fails visibly. Capture/write failures emit body-free diagnostics without blocking model
requests. Retention never deletes DSH history.

The schema 4 file has no prompt bodies, but reference metadata, resource IDs, model names, and
tool names may still be sensitive. The detail API can also return prompt bodies recovered from
DSH history. Protect the local data directory and API as DSH Session data.

## UI and third-party boundary

World-book `included` means an activation candidate, not confirmed final injection. Trace separately displays candidates and evidence from the same verified `requestAssembly`: observed requests with matching source nodes and version diagnostics can show inclusion; `WORLD_BOOK_POLICY_SKIPPED` shows the policy skip and its recorded reason. Older diagnostics without a reason remain explicitly unrecorded; ambiguous resource identities or missing request records do not establish final use. Reading does not rerun activation or write history or the manager journal.

Tavern Trace first shows captured configuration/resource summaries, then expands world-book decisions and **Assembler assembly**. Historical reads retain the same v3 assembly index and record-ID detail endpoints. Complete requests come from verified detail `requestAssembly` or `nativeRequest`, projected through Assembler’s public `actualAssemblyResult`; standard requests use detail `nativeProvenance` when assembly metadata is absent. Expanding Assembler assembly directly lists every system/user/assistant/tool message as a card in send-time order. System messages show recorded source modules, with personality summarized in one configuration row as loaded with its captured name, not loaded, or unverifiable. The name must match the verified personality source ID. Older records without a verifiable name are labeled explicitly, without substituting the current card name. Personality fields have no separate section, expandable field rows or repeated private bodies; complete system text remains available through the general original-message disclosure. Other module bodies expand separately. Associations use recorded message coordinates or system snapshot contributor IDs, without inferring sources from matching text; unavailable module breakdowns retain the complete text with an explicit notice. Open other message cards to read their bodies; sources with explicit message coordinates appear on those cards. Further disclosures show source nodes, recorded history filtering and diagnostics. Standard records may lack separate history-filter decisions; the UI marks these unrecorded while still showing verified complete messages. It never fills another historical record with the latest-only `/actual` endpoint, or reruns current `/preview` or `/active`. Current previews belong to current drafts/resources; frozen records belong to that request; historical attribution comes from recorded evidence and verified references. Current-name fallbacks are explicitly labeled and never change historical bodies. Loaded requires observed delivery and verified personality provenance. Not loaded requires an explicit captured no-card selection or verifiable exclusion by the frozen request policy; absent historical evidence stays unverifiable. This presentation does not change historical API fields, source revisions, ranges or request bodies.

“Assembly-stage system sections and contexts” retains original `sections`, `contexts` and observed system messages, identifying them as materials that later assembly or filtering may adjust. They cannot replace a complete request. Missing complete-request references remain explicitly unavailable; verified section/context bodies can still appear. Schema 4 sources show metadata/hash/counts without `source.text`; legacy schema 3 source bodies remain labeled historical snapshots. Unavailable bodies retain specific reasons.

This display change preserves v1/v2 routes and response semantics (including `records[].worldBooks[].decisions[]`) and v3 capabilities, index, detail, section-source relationships and history references. It does not change `requestAssembly` or the storage schema. Current `dsh-prompt-assembler` and legacy `pmp-dsh-tavern` request owners are both recognized. Full section-name parsing remains outside the cross-version field-extraction contract.

[HTTP reader](examples/trace-reader.mjs) imports no Tavern code.
[Official observer](examples/official-prompt-observer.mjs) needs no v3 request. Index/detail
reads never trigger assembly. Third parties may reorder or replace Tavern `:part:` sections in
the official waterfall. Import context and RP policy remain separate contributions. Sampling
still flows through `agent/request`; this API does not arbitrate third-party composition order.

Native `nativeRequestRef` contains version 1 and the frozen whole-message `messagesHash`, using `sessionRef.logCutSeq`. Detail reads replay that cut through public detached Session primitives and verify the digest. Success exposes `nativeRequest.messages` and `requestContentStatus:available`; failure exposes `nativeRequestError`, without current-history or preview fallback. Storage removes hydrated `nativeRequest` bodies. Older native records without this reference retain their existing section/context reads but cannot supply a complete actual request.

The actual request view follows actual message order and uses recorded provenance, without evaluating current presets. New native `nativeSourceRefs` retain version 1, item names, source field/resource identifiers, message hashes and UTF-16 ranges. They cover system contributions, context, pre-step PHI and uniquely verified nested references; bodies remain in DSH history. Older verified section references recover source identifiers. For preset items without recorded names, the recorded preset and item IDs resolve a current display name, explicitly labeled “Name from the current preset; body from the recorded request.” Current names never replace saved historical names or reconstruct bodies. Deleted items use readable ordinal labels, retaining source IDs in details. Unverified ranges show “Source not recorded”; a merged system body is not labeled as native base instructions. Detail `nativeProvenance` returns verified nodes and source status. The assembler actual API projects it into `request.metadata.assembly`, preserving `request.messages` and v3’s original `requestAssembly`. Storage removes hydrated `nativeProvenance` and node text/messages; list responses omit `nativeSourceRefs`.

When an earlier native system precedes a verified current system contribution, its unannotated spans are labeled “Historical system snapshot.” They remain effective in that frozen request and do not imply that the current native-system rule is enabled.

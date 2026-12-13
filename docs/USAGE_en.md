# dsh-tavern usage guide

[中文](USAGE_zh-CN.md)

This guide covers the current orb interaction, frontend display-mode switch, RP workspace admission, character-card create/edit, playthrough lifecycle, imported-record opening bind, external persistent storage, RP secure mode, and delegated child agents inheriting the parent's Tavern selection. Message flow, architecture, and security contracts are in `DSH_MESSAGE_FLOW_en.md`, `ARCHITECTURE_en.md`, and `LOADER_CONTRACT_en.md`. RP block/allow list: [RP_SECURE_MODE_en.md](RP_SECURE_MODE_en.md).

## When an error occurs in RP

On the target DSH `0.2.2-rc.1`, exposed Session errors or the latest turn's terminal failure show: “An error occurred. Switch to the Chat view for more information.” Select DSH's Chat tab for the detailed cause. RP does not switch views automatically or duplicate provider diagnostics. The notice follows Tavern's UI language. A new request in progress hides the previous turn's failure; later success or intentional cancellation supersedes old errors. Automatic retries in progress and recoverable tool errors alone are not terminal failures.

### Workspace and playthrough read problems

Open **DT → Diagnostics** for problems in the current RP workspace, in either native or Mowan mode. The sidebar shows one dismissible summary. The `⚠` beside an affected playthrough opens its details, even when the playthrough itself cannot be opened.

A readable timeline also receives a warning when none of its sessions are available in the current RP workspace, including archived, moved, or unavailable sessions. Empty playthroughs are checked too; a healthy new empty playthrough is not flagged just for having no messages. Checks wait for the DSH session and workspace lists to finish loading.

The panel shows the affected character/playthrough, cause, and recovery advice. Expand **Technical details** for the error code, file path, and any session ID in the error. **Copy diagnostics** copies the displayed list; **Copy this problem** copies one item. Reports include local paths and object IDs; review before sharing.

**Recheck** reads the current workspace again. Dismissing the summary does not remove problems. Rechecks, page reloads, and native/Mowan switches in the same browser tab do not re-alert dismissed identical problems. New problems are shown, and a successful check automatically removes resolved ones. Closing the browser tab ends this dismissal preference.

The current problem list reflects current reads. Expand **Operation logs** to explicitly load backend persistent logs, filter by operationId, page through older entries and export the displayed page as JSONL. There is no polling or browser telemetry. Storage is bounded to 4 MiB; rotated records are no longer available. Technical details show degraded status and drop counts. An older Host displays log access as unavailable without affecting current problems. Exports omit prompts, conversation/resource bodies and paths, but retain private identifiers; review before sharing. Logs replace neither Prompt Trace nor business history; model request failures remain available through Conversation as described above. See the [API contract](OPERATION_LOGS_en.md) for configuration, limits, correlation and errors.

## Quick Start: shortest RP path

Do one full turn in this order the first time. The screenshot version is in the Chinese [README](../README.md#quick-start从角色卡到第一轮-rp-对话). The [English README](../README_en.md) has no images.

1. Left-click the `DT` orb and import an ST JSON or PNG card on the **Character card** page.
2. Return to native DSH and create a workspace that will be used for RP.
3. Right-click `DT` to enter Mowan. On first entry, explicitly choose the RP workspace you just created.
4. In the RP sidebar, click `+` on the target card to create or reuse that character's latest empty playthrough.
5. Choose a greeting and adjust configuration in the independent opening draft; keep the current greeting if there is no alternate.
6. Send the first user message from the draft composer. Once admitted, the real DSH Session opens and subsequent messages use its native composer.

This path does not write greeting as history and does not copy a DSH session. Import other resources, display regex, swipe, branch, rollback, imported records, and export after the first turn works.

## Use a personality in a native work session

1. Left-click the `DT` orb and choose **Personality cards**. Create a card, import character-card JSON/PNG, or make an independent copy from the character library. Edit the name, traits, description and dialogue examples in **Card**, then save.
2. Select **Use in this session**. With no session open, choose a DSH workspace and select **Use in a new session**. Send work requests through the normal composer. Other sessions can select the same personality to use its current self-understanding. **Turn off for this session** ends new contributions; earlier DSH conversation records remain available.
   A new ordinary session inherits the personality of the previously focused session. After reopening DSH, creating a session from the welcome page uses the personality that was in focus when you left. An explicit unbind carries over as no personality. Opening an existing session uses its own binding.
3. Open **Growth** to choose an evidence source and inspect revisions. Automatic application of substantiated self-revisions defaults to on. Choose an interval of 1–8 eligible turns per session. New growth records default to four turns. Existing records retain their cadence. An explicit request to learn a lesson or reconsider the agent’s responsibilities can trigger an earlier assessment. Apply revisions on the next request, or hold a live session’s self-understanding until successful context compaction. Editing or rebinding the card, or explicitly rolling it back, refreshes the snapshot. Original evidence records DSH event coordinates. External evidence requires a registered provider and records its entry ID and version. Select `hindsight` if your Host has configured it and your session has been retained there. Select **View revision evidence** to reread the original turn or external entry, or see why the version is unavailable. A revision shows the prior and new understanding, behavioral effect, boundary and reason. Restore a recorded revision or the original personality. Personality JSON and PNG exports include the saved bound mood. Growth history stays in the local library.
   Type `/grow` in a native session to queue eligible, unreviewed evidence from a completed human turn with this card. You can do this when automatic growth is off. Type `/grow status` to see the current manual assessment or its outcome without invoking a model.
   Under **Growth**, follow the model used for the original turn or choose another model from DSH. The selected provider receives the evidence needed for assessment. You can edit or reset the **Growth judging criteria** and expand the full saved prompt. The Host validates the output and its evidence citations. Both settings belong to the card and apply to automatic and manual assessments.
4. In **Mood**, select a sector and an intensity on the wheel. Several feelings can coexist. After a theft, a personality might fear another encounter and feel indignant about the theft. The three rings increase in strength. Anger also offers indignation and frustration. Choose **Skip mood for the next reply** to use the usual card voice once. You can cancel before sending. Tool steps and retries inherit the same choice.

**IM sessions.** Mood and growth also accept DSH IM relays (`im/relay`). Plain text is assessed directly. For native DSH 0.3.0-rc.1 XML relays, assessment uses only the body of a single incoming message. It excludes quote and sender metadata and skips batches, self messages and unrecognized XML envelopes. For ExIM group envelopes, only the triggering message counts as current human input. Background messages, autonomous topic openings and runtime context alone do not trigger assessment. Evidence checks still verify the original envelope. Upgrading does not backfill old turns.

**Chat bots and agent presets.** In DSH 0.2.3-alpha.3, setting `complete: true` on `@deepseek-ai/dsh-persona` makes the Host keep only that preset’s complete system prompt after assembly. A selected personality can appear in the preview but never reach the model. To combine both, use `complete: false` and inspect the actual request for personality fields and other inherited system instructions. Configure runtime context and tool permissions separately. When moving a bot to a different session, select the same personality card there before the first message. Web focus inheritance is not a reliable way to bind a bot. This preserves growth on the card while each session keeps its own conversation history.

Mood intensity produces a short expression instruction. Concern can prompt the agent to state a supported uncertainty. Excitement can encourage it to suggest a next step. A task that asks for JSON still takes priority. Native defaults place mood and self-revisions at the end of the current system prompt, keeping the card and other stable instructions ahead of them. New built-in strategies adopt this order. Saved strategies keep their configured positions. DSH records system snapshots, and some models can see earlier ones. During a paused reply the current snapshot explicitly requests the card’s ordinary voice and tells the model to disregard earlier temporary moods. Trace shows the actual request order.

Auto-update mood, at the top of Mood, is on for new resources. Existing resources retain their saved setting. Assessment costs extra tokens and uses the current session model unless you choose another beneath the switch. Newly completed native turns can be assessed in the background without specific emotion words. The judge can leave the mood unchanged; earlier conversations are not backfilled. A clarification or repair can change a feeling when it addresses that feeling’s cause. An active manual mood takes precedence. Intensity fades during idle time. Design references include Yuuyuko-uu’s Feiyu Mood for distinguishing assessment from delivery, ChencLi819’s Fish Mood for intensity decay, and Patrick Gebhard’s ALMA for the different timescales of emotions, moods and personality. [Feiyu Mood](https://github.com/Yuuyuko-uu/dsh-feiyu-mood) · [Fish Mood](https://github.com/ChencLi819/dsh-fish-mood) · [ALMA](https://www.dfki.de/en/web/research/projects-and-publications/publication/1782/)

**Mood across sessions.** A bound wheel carries manual and automatic changes across sessions and working directories. Skipping one reply remains local to that session. Normal expression guidance omits reasons. The mood assessor receives feelings with causes from other or unknown sessions masked. Review reasons in the local timeline and exports before sharing. On first read, surviving legacy slots merge in revision order. The latest value per family keeps its original clock. Old slots remain in a local backup.

**Experience timeline.** Open **Experiences** beside Tavern Trace in the conversation tabs (under **…** in narrow windows). For history across sessions, open the personality card, then **Growth → Experience timeline**. Rebinding keeps earlier entries in the session view. Enable diagnostics for unchanged, skipped and failed assessments. Preview verified evidence and open its session. Use the displayed turn when the Host cannot scroll to a message. A verified request contains the matching revision’s prompt fragment. This does not measure its effect on the reply. Older growth revisions use available evidence. Older mood snapshots lack an event history.

The time axis follows the [official DeepSeek Timeline report view](https://github.com/deepseek-ai/deepseek-harness/tree/master/packages/experimental/timeline). Mood and personality share a ruler with earlier events below. Select a heading to focus its column and select again for equal widths. Zoom with Ctrl or ⌘ plus the wheel, or the plus and minus buttons. The top edge marks event time. Height accommodates the summary. Select a counted group to inspect nearby entries separately. Latest event jumps to the newest record and Now returns to the present.

Preview and confirm undo or restore. Chat, previous requests, external memory and unrelated changes remain intact. Restoring a feeling preserves elapsed decay. Later automatic changes to the same feeling can be suspended for review if their basis disappears. Conflicting personality edits block replacement. Manage bindings, settings and whole revisions in their own panels. Shared changes affect every currently bound card. Local experience summaries and references can outlive a deleted source session.

The design draws on cross-chat navigation in [SillyTavern Timelines](https://github.com/SillyTavern/SillyTavern-Timelines) and assessment diagnostics in [DSH Reflection](https://github.com/DWJZ/dsh-reflection).

Each new card starts with an independent mood. Switching personalities loads the selected card’s binding. Bind two cards to the same resource to keep changes in sync. To start from the same state and then diverge, export mood JSON, switch cards and import the file. Importing a whole personality JSON or PNG also creates an independent copy. Each feeling decays from its own timestamp with a four-hour half-life. For example, level 3 displays as 2 after four hours and 1 after eight hours. At a displayed level of zero it drops out of the expression guidance. Time spent offline or between export and import counts. Each resource allows up to four calls in a rolling hour. Identical input or repeated failures of the same tool with the same error are deduplicated across the shared resource for 15 minutes.

In a session with a personality bound, open **Prompt Assembler → Resource positions** to place and enable the personality name, behavior guidance, description, traits, scenario, dialogue examples, opening reference and additional guidance separately. Self-revisions and current mood have independent positions. Alternate openings share the opening-reference position while retaining their actual source field. Post-history instructions supply system guidance; greetings provide a first-turn style reference. Empty fields contribute no body.

**Card master and shared position** retains the older `card` position as a master switch for all static card fields. Enabling a field cannot override a disabled master switch. When the whole card is moved or used as an anchor, fields that have not been moved separately or used as anchors inherit its shared position. Turning one field off excludes only that field. A field moved separately or used as an anchor keeps its own position and no longer follows the whole card. Assembler and DSH still enforce native role and history boundaries. Set the whole card to **Follow source position** and remove manual anchors pointing to it to restore the default order for fields without separate placement. Compatibility handling does not automatically migrate existing policies or historical records.

The Tavern built-ins include the personality module. In an older policy, add the module to control those positions explicitly. The updated source-built shared editor’s **Inclusion** view separates the source master, card master and field switches. If the module is missing or disabled, enable the personality source, then choose **Card master and shared position** and the desired field. Other fields, self-revisions and mood follow their own switches. Pausing a source or card master retains field selections; editing a field does not reactivate its paused source. The published Assembler 1.2.0 attachment retains the earlier layout; control its modules under **Source, text and delivery settings**. Without an explicit personality module, the existing **Native instructions** rule continues to carry the personality. A session with no policy also supports personality cards. Apply an edited or saved policy to the session to affect subsequent requests; preview checks the current draft.

Tavern Trace keeps the personality in one configuration row. Verified loading shows the name captured for that request, such as **Loaded · Qiluo**. Older records without a verifiable name show **Loaded · Name unverifiable**. The row never substitutes the current card name or repeats private fields in a separate section. To inspect the complete recorded request, expand **Assembler assembly → Complete system message text**; **Prompt Assembler → View latest actual request** also shows the latest request order. If the optional **DSH Context** plugin is installed, open **Context → Context Browser**, select a completed step and expand **System Prompt**, then its message. Historical source fields and revisions remain available through the [v3 API](PROMPT_API_V3_en.md); see the [personality API](API_en.md#personality-cards).
## 1. Open and switch panels

After install and DSH Web restart, the page shows an orb always labeled `DT`: native (Lingzhu) is blue-white, play (Mowan) is red-black.

- Drag the orb to move it. Position is remembered in the browser. Ending a drag does not accidentally expand the menu.
- Left-click immediately expands or collapses the menu. Rapid repeated clicks repeat that default toggle; double-click has no special effect. Right-click switches frontend display mode. After the server confirms, the divider rotates once and the colors transition. Mode state does not wait for the animation. Rotation is skipped when the system prefers reduced motion.
- Menu buttons say **Switch to custom frontend mode** or **Switch to DSH native mode**, and may show **Current: Mowan** or **Current: DSH native**. The tooltip is **Switch frontend display mode**. No marketing copy.
- The menu stays mounted. Content fades in after the 220ms expand so the first-row switch button does not flash. After any sidebar opens, the orb remains so you can switch modules.
- A glowing green dot next to a resource means the current session has that resource enabled; red means it is not. A world-book green dot means an effective binding exists, not that keywords hit this turn.
- The title shows currently enabled content. The in-panel “browse/edit target” can differ from the session binding. Trust the binding state and **Not applied** hints.
- If a preset, character card, user, world book, session template, display regex, or imported record fails completely, the UI shows an **Import failed** dialog in addition to the existing inline error. If the resource imported successfully and only has compatibility diagnostics or warnings, only the panel diagnostics stay; no failure dialog.
- **UI settings** can switch Simplified Chinese/English, scale Tavern UI from 75%–150%, and choose a default RP workspace from existing DSH workspaces. It also edits optional `rp:policy` text. The default RP workspace is authoritative via `GET/PUT /v2/workspace` and is not copied into UI settings. Changes affect only the default location of new playthroughs and RP/ordinary session classification. They do not move existing sessions, directories, catalog, or timeline. Language/scale are global; RP secure mode is selected per session in the composer permission menu. Lock list: [RP secure mode](RP_SECURE_MODE_en.md).
- The first time you enter Mowan without an RP workspace, a workspace picker appears instead of an empty RP UI. The page lists only existing DSH workspaces. A single candidate is still not auto-selected. After you click a candidate, wait for write and read-back. If the previous binding is stale or read/write fails, use **Check again** or **Return to DSH mode**. System-disk candidates still require a second confirmation.

## 2. Presets

The preset panel can import SillyTavern Chat Completion preset JSON or create a blank preset. After saving edits, use **Export JSON** to download the current resource.

Reasoning effort offers inherit, off, low, medium, high, extra high, and maximum (`max`). Other valid provider effort IDs from imported files are preserved and displayed in the selector; editing unrelated fields does not clear them. Choosing inherit clears Tavern's explicit override. Available values still depend on the target model/provider; preserving a value does not mean every model supports it.

1. Choosing a preset from the list only opens it for browse/edit. It does not automatically affect the current session.
2. You can edit the name, append/replace system strategy, DSH-supported sampling parameters, and prompt-block enablement, role, content, and order.
3. Drag the handle left of a prompt to reorder. The dragged source shrinks to a bar; the drop target shows a placeholder.
4. After saving the resource body, click the blue bind/update button to apply it to the current session. Unbinding does not delete the resource.
5. An explicit preset switch is rejected while the agent is running. Retry after the current turn ends.

`append` keeps existing DSH system sections. `replace` keeps only the model-visible Tavern profile text. Code Mode, structured output, or tool-prompt reliability may drop, but file sandbox, approval, and tool execution stay on.

Open the standalone strategy editor from DSH Plugins → Installed plugins → dsh-prompt-assembler → Configure current session; there is no separate assembly button in the bottom-left footer. When only Tavern is installed, the standalone entry is on the pmp-dsh-tavern detail page under Plugins → Installed plugins. The DT assembly entry still targets the RP session or opening draft. Save rules updates the library only; Save and apply to this session saves edits (including history filtering) before applying them to future requests.

The prompt assembly rule list provides **DSH native runtime hints (master)**, **Sandbox policy hints**, and **Approval policy hints**, all enabled by default. The master switch filters only DSH’s `sandbox:policy`, `approval:policy`, and `subagent:delegation`; context from other plugins, world books, and memory, as well as native history, is preserved. Disabling the master retains the child switch selections. Save and apply the strategy to affect subsequent requests. DSH keeps its native context wrapper whenever context remains. These switches control model-visible prompt text only; actual sandbox and approval enforcement is unchanged.

## 3. Character cards

The character panel supports SillyTavern V1/V2/V3 JSON and PNG files that contain `chara`/`ccv3` data.
Imports read `tags: null` as no tags and report a compatibility warning while preserving the original field. Other invalid types and arrays containing non-string tags still fail validation.

1. After import or create, you can edit name, description, personality, scenario, greeting (including alternates), example dialogue, and similar fields. Saving fields and binding to a session are two steps. The plugin stores one current card document. PNG import also keeps a cover image with card data stripped. PNG export uses a placeholder when there is no cover. There is no “export original file”.
2. Choose a greeting and whether the card system prompt and post-history instructions take priority. If the current card is already bound, changing greeting or policy without binding again shows **not applied**.
3. Click bind/update to apply to the current session. Another session can bind a different character. A delegated subagent freezes the parent session's Tavern selection at that moment (same as **New chat with current settings**). Whether the spawn prompt narrows the task is up to the parent agent / preset author.
4. Unbind only removes the session selection. Delete removes the card document and cover from the plugin library and clears stale session selections. Playthroughs that still reference the card appear under **Missing character cards** in the Mowan sidebar, using the pre-delete name. Re-importing the same file (unique SHA-256 match) or a uniquely same-named card automatically restores the playthrough and all descendant session bindings. If uniqueness cannot be decided, use **Relink** next to the missing card; the UI will not guess from a shared name. Each playthrough's ⋯ menu also has **Relink character card**, which migrates only that playthrough and its branch sessions. If the target is outside the automatic classification rule, a warning appears, but you can still confirm your choice.
5. The Mowan sidebar top can sort cards by **Recently updated**, **Name A–Z**, or **Custom**. **Recently updated** uses DSH session summaries and orders by the newest conversation activity under that card; cards with no session fall back to resource `updatedAt`. Drag is allowed only in Custom. Switching modes does not clear a saved custom order.

description, personality, scenario, example dialogue, and similar fields enter the unified Tavern profile through preset markers or a stable fallback. Loader metadata and diagnostics describe greeting placement and provenance; greeting is never forged as an assistant history message that already happened.

Greetings expand name macros, then apply assistant display rules in global → current preset → current character order, including variable folds and static status panels. Depth counts the user/assistant messages after the greeting. If the rules clear it entirely, the name-expanded source remains visible so a model-output protocol filter cannot erase the opening. RP, the native opening dock, and static HTML exports share this behavior; JSONL keeps name-expanded greeting sources and alternates without baking in display templates. Static rendering does not write DSH history. Supported variable reads and writes use the separate scoped MVU/card runtime described in [MVU](MVU_en.md), not arbitrary Tavern Helper execution.

### Display regex

The display-regex page lists rules from global, current preset, and current character card. Drag the handle left of a rule title to reorder within the same source. The interaction matches preset prompt sorting: the dragged item shrinks to a line and the drop target shows a dashed placeholder. After **Save changes**, global order is written to the workspace regex document; preset/card order is written back to each native `regex_scripts` array. Sources cannot be dragged across each other. Combined order is always global → preset → character. Rules run top to bottom, so interdependent rules such as conditional clears and tag extraction must stay in the intended order.

### Markdown, HTML, and template styles

RP messages and greetings support LaTeX math by default: use `$x^2$` or `\(x^2\)` inline, and `$$…$$` or `\[…\]` for display math. Put opening and closing delimiters on separate lines for multiline expressions. Fractions, roots, integrals, matrices and `aligned` use KaTeX syntax. Native MathML requires no downloaded fonts or scripts and survives static HTML export; use a modern browser with MathML support. This is not a full LaTeX document compiler. Unknown commands, invalid or over-limit expressions fall back to source. Each formula is limited to 4096 characters and 200 macro expansions; macro definitions are not shared between formulas. External-resource and HTML-injection commands are not trusted.

No extra toggle is required. Single-dollar delimiters cannot have whitespace immediately inside them, and a closing dollar cannot be followed by a digit, preserving common prices such as `$5 and $10` and `$5-$10`. Literal `$x$` is inherently indistinguishable from math syntax: escape it as `\$x\$` or use code to show it literally. Math composes with headings, emphasis, lists, link labels, tables and `<details>` bodies/summaries. Inline HTML text follows Markdown math rules; HTML attributes, comments, `<code>`/`<pre>`, raw HTML blocks, complete HTML templates and interactive-card interiors are not automatically parsed for math, preserving their existing HTML/code semantics. Pipes inside Markdown tables still require Markdown escaping. Streaming expressions render only after their delimiters close; changing one message does not rebuild unchanged historical formulas. Typesetting only affects Tavern views and static HTML exports, without rewriting DSH messages, prompts or JSONL exports.

Markdown inside `<details><summary>Title</summary>` is parsed without requiring extra blank lines after summary. Nested details, lists, emphasis, and fenced code are supported. A closed unlabeled or `html` fence containing a complete `<html>…</html>` document or `<head>…</head><body>…</body>` pair renders as a static HTML template, with HTML comments and a document declaration allowed. Ordinary HTML fragments, other languages, indented code, and unclosed fences remain literal code. Use a `text` fence to display a complete document's source. Ordinary raw HTML containers retain HTML semantics.

Templates can use `<style>`, Flex/Grid, and CSS `@keyframes` for horizontal bars, blinking, and transitions, with native `<details>` for expansion. Stylesheets are isolated per message and inherit the current font, color, and CSS variables; template selectors cannot style other messages or DSH chrome. Recognized complete documents are isolated separately. Standalone `:root`, `html`, and `body` style rules, including rules inside media groups, map to the template root to retain theme variables and base typography. Compound selectors and document-root selectors in ordinary raw HTML fragments should still use a template root class. Content is clipped to its message boundary. Static templates block JavaScript, event handlers and iframes. Optional [restricted interactive cards](CONVERSATION_PRESENTATION_en.md) support a documented subset of DOM operations, with bounded MVU compatibility, without arbitrary browser libraries. Automatic external resources are blocked. Static HTML exports retain the same isolated styles and require a modern browser with declarative Shadow DOM support.

Display regex `trimStrings` removes every occurrence of each listed literal string from captures. To preserve inner HTML, do not include `<`, `>`, spaces, or backticks. Remove only intended wrapper markers, such as `<!-- begin_of_Subtext_think -->` and `<!-- end_of_Subtext_think -->`. The renderer cannot reconstruct tags already deleted by a rule. Edit or replace the imported rule and **Save changes**; avoid running old and new copies on the same content. Original DSH messages stay unchanged; redisplaying them applies the updated rules.

## 4. World books

The world-book panel lists five sources:

- standalone books explicitly selected for the current session;
- standalone books bound to the current user;
- standalone books bound to the current preset;
- standalone books bound to the current character card;
- the current card's embedded `character_book`.

Standalone books can be imported, created, edited, exported, and deleted. Checking a session world book shows a not-applied state until you click the blue apply button. User, preset, and character bindings and the embedded book stay as separate sources and are not mixed into one resource document. A standalone book can be opened from any source entry in the same editor.

Entry editing supports primary/secondary keys (English or Chinese commas), secondary logic, constant, enabled, case, whole-word, position, order, probability, entry role, and body. At-depth entries also expose an editable non-negative integer depth and show depth/role in their collapsed title. Depth is not an index among worldbook entries. Ordinary keys scan bounded durable history plus this step's claimed input, so the first message of an empty session can activate in the same turn. JavaScript regex keys are blocked by default.

Standard slots first follows World Info slots for character positions, dialogueExamples for example positions, and authorNote/authorsNote for author-note positions, adapting system/user roles to placement. Missing example or author-note anchors produce a fallback warning. Depth 0 currently maps after native history and 1 before it; larger values are preserved and approximated with a warning. Roles first preserves worldbook entry roles; within each delivery region, preset slots take precedence over within-module entry order, then module order. See [assembler backend rules](https://github.com/Player-MINEPIG/dsh-prompt-assembler/blob/main/docs/BACKENDS_en.md).

Composition order is session explicit → user-bound → preset-bound → character-bound → embedded book. Standalone books are first de-duplicated by ID with earlier sources winning. The embedded book then joins the same matcher as its own resource. Matcher input is at most 10,000 entries per request. A later resource that cannot fit as a whole is skipped and diagnosed.

## 5. Users

A user resource contains name, description and an optional avatar. It does not override DSH Agent identity. Upload the default image here; click an avatar inside a conversation to edit only that message or playthrough. Bubble styles and optional restricted card scripts are in conversation settings. See [presentation guide](CONVERSATION_PRESENTATION_en.md).

**SillyTavern format compatibility:** This panel imports and exports one user in Tavern JSON; these files and ST persona backups cannot be imported into each other directly. ST Persona Management provides Backup / Restore for the entire persona list, including names, descriptions, related settings, and the default persona, but excluding avatar images and chat bindings. Restore merges data and skips existing internal identifiers. The official documentation states that these backups contain internal links and are not designed for sharing individual personas. See the [ST persona documentation](https://docs.sillytavern.app/usage/core-concepts/personas/#pro-tips).

1. Use **New user**, select an existing user, or **Import JSON** from a Tavern user file. Fill the name the model should use and the user description. Creating and editing do not require a session binding.
2. **Export JSON** downloads the saved name, description and optional avatar. Import creates a new user without replacing same-name resources, binding a session, or carrying user–world-book relations. Select and save those relations separately after import.
3. The name can be used as `{{user}}`. The description is placed once via the `personaDescription` marker, `{{persona}}`, or a stable fallback.
4. A user can bind zero or more standalone world books. User body and world-book relations are two separate saves. The panel shows unsaved changes.
5. Save, then bind/update to the current session. Unbinding a user removes the user description and that world-book source. It does not delete world books the session selected explicitly.

User–world-book relations are global. Changing them affects later requests on every session bound to that user. They do not rewrite a frozen `request/header` or existing history.

## 6. New session and configuration templates

Switching resources in the same session does not delete assistant replies already influenced by the old resources. To avoid leftover context, use **New session**:

- In DSH mode, **New chat with current settings** copies the current preset, character/greeting options, user, standalone world books, and RP state onto a real blank DSH session.
- In Mowan, the same entry and **From selected template** read the configured character card and create or reopen an unstarted opening draft with matching configuration; the real DSH Session is created only on first send. A configuration with no character card cannot create a playthrough; switch back to DSH mode for an ordinary session.
- Templates store the same bounded selection projection and can be previewed before create.
- **Create blank template** works without a current session. Select a template, edit its name, preset, character card, user, ordered world books, opening number, character-prompt preferences, and saved RP settings, then **Save changes**. This does not alter current session bindings.
- **Create from current settings** and **Update from current settings** still capture the current session's actual configuration. Save and apply resource-panel changes before using these actions.
- **Export JSON** downloads the saved template name, settings, and resource ID references without bundling those resources. Import creates a new template and preserves the previous default-template selection. Explicitly select the imported template and review its references and diagnostics; IDs are not automatically remapped by name between libraries.
- New sessions do not copy durable history, Inbox, Trace, resource bodies, or old runtime state.
- Missing template resources show diagnostics and block apply.

The target DSH outer **New session** control belongs to the native sidebar shell. The public extension contract does not let Tavern intercept or replace its click. Mowan keeps the native button and does not recommend it in RP mode. The `+` next to **Ordinary / non-RP sessions** only shows an explanation; it can be dismissed or used to return to native DSH. It does not silently create, move, or rename sessions. Create playthroughs with the `+` on a character card.

Use a non-RP workspace for ordinary conversations. Native **New session** may reuse an RP workspace's blank session that has resource bindings but has not started a turn. Selections and playthrough records survive removal, and reinstalling can restore the old bindings and grouping. If you still use this workspace, unbind the session's character, preset, user persona and explicitly selected world books before uninstalling, turn RP off, and check the assembler's applied sources; rename an old title separately. The initial RP workspace picker, UI settings and ordinary-session explanation show a dismissible yellow notice. Reopening the page or panel shows it again. See [uninstall instructions](INSTALLATION_en.md#uninstall) for cleanup steps.

The normal UI applies templates only to a newly created blank session. The underlying apply API still has no global transaction lock against an arbitrary already-running target. See the running-agent risk notes in `LOADER_CONTRACT_en.md`.

## 7. Playthroughs and imported opening records

Creating a playthrough under a character first saves a Tavern opening draft and a new numbered run. It creates no DSH Session and writes no greeting or synthetic message. Repeated creation reopens the latest unstarted, unclaimed draft for that character, preserving its configuration, variables and edits. An explicitly different configuration creates another draft. Preparing, started, archived and legacy Session-backed runs are not reused. Concurrent clicks submit once. Generated titles follow the UI locale; manual titles remain unchanged.

The draft composer follows the native DSH input layout and reuses its model, reasoning and permission menus. Choices persist with the draft and apply before first send; the default permission is **RP secure mode**. The DT launcher displays and edits this draft’s preset, user, world books, character opening options and registered assembly strategy, independently of the underlying native Session. Character identity stays fixed; start another playthrough to change it. Previous/next greeting buttons are centered below the greeting body. Opening configuration on the page selects a greeting, edits initial `stat_data`, explicitly reload character initial variables, or import JSONL context. MVU comes from the character's `[initvar]` and supported complete schema. Editing changes this draft; edit source definitions in the character resource. Interactive-card variable grants are scoped to this draft. Saved drafts retain resource IDs and an assembly policy snapshot, without copying resource bodies. A changed character requires explicit initial-variable reload before sending. Reopen a saved draft from the sidebar after refresh. Resource edits refresh the opening display while preserving unsent input. The draft assembly panel saves rules, applies snapshots, and previews the logical order of its selected opening resources and draft variables before first send. With no native history yet, previews exclude pending input and neither create a Session nor call a model. Actual requests require the real Session created on first send.

Send the first message to start the conversation. If DSH has not admitted it, the opening returns automatically with resource choices, variables, imports and input retained for editing and resending. If DSH has admitted it, including when its response was lost, the existing conversation opens without a duplicate send. Cancellation stops generation and preserves admitted messages. Card dependencies are checked when the opening appears; failures are shown outside the card in a dismissible yellow notice. Pausing scripts during sending does not report available dependencies as unavailable.

Existing playthroughs retain their `rootSessionId` and native history without automatic migration. Draft preparation requires public `workspaceController.archiveSession/unarchiveSession` and assembler `AssemblyPresetStore.applySnapshot`; unavailable capabilities reject preparation explicitly. Draft-capable `createCharacterPlaythrough` clients compose existing catalog/draft reads to reopen the latest eligible draft; `reuseEmpty:false` explicitly creates another one. Legacy clients retain their existing implementation. Opening a draft calls public `layout.selectPanel(null)` to return to the Conversation area, including when creating or selecting it from the Plugins page.

If a session already assigned to a playthrough is unbound in the character panel, or rebound to a different card, a confirmation appears first. After confirm, the target session and all descendant branches detach from the original timeline and become unassigned under the new binding. Sibling branches, original DSH history, and the empty playthrough remain. Cancel changes neither selection nor timeline. The card sidebar creates a new run; composable callers that choose reuse can still attach a new blank DSH session to the retained empty playthrough and reuse its name and number.

Legacy playthroughs that already have a real blank Session retain the opening dock under the native composer. Left/right buttons switch alternate greetings, skipping blank alternatives while preserving original card indices. Each direction is disabled at its boundary, without wrapping. An already selected blank opening retains navigation back to a valid greeting. A card with no greeting still keeps the empty area and the same footer. The center import button binds an ST JSON/JSONL record; once bound it becomes rebind and unbind. After bind, the dock previews the last three QA turns as local render only.

Imported records can bind only to a still-empty root session. On the first real request, the loader establishes a durable claim only after the same profile snapshot provides at least one public `claimEventSeqs`, then gives the model escaped, `untrusted`, read-only system context. It does not forge DSH user/assistant QA and is not written to Tavern `timeline.json`. This system context is part of the actual model request, so official DSH session/request history may retain its body. A view/assembly without a claim does not inject or consume pending. The same claim identity may reassemble before terminal; `turn/end` only consumes an already-claimed binding and stores non-body terminal metadata (event seq, turn, `reason.kind`). A DSH provider request retry does not consume or reset the claim. Tavern swipe copies body-free lineage through the public branch; the child session needs a new claim. After interrupt, a new claim on the original session no longer injects. After a real user/assistant message, an open turn, or a claimed binding, rebind and unbind are locked.

The branch button at the end of a reply creates a new playthrough from that adopted reply. The new playthrough inherits DSH durable history up to that point, copies the current display timeline, and opens the child session that can continue. Source playthrough and source messages are not rewritten. The operation is a client composition of public atomic APIs. Extreme disk or network failure may leave a child session/file that never entered the catalog; diagnose from backend operation-log stages.

Mowan fully hides reasoning, child-agent reports, completion notices, and tool context, with no expand control. Switch to native DSH **Chat** when you need them. Parent output triggered by that context still belongs to the same durable QA. Right-swipe on that QA walks forward to the nearest real user message and reruns the whole turn; it never sends a context report as a user message. Missing a real user message fails explicitly. There is currently no action to hide an entire QA. Display regex processes assistant body per segment; cleared segments are not rendered. Whether a QA has many assistant segments or all bodies were cleared, one action group stays at the QA end, and non-visual provenance and playthrough pointers remain.

Replies triggered by a real user use ST-style left/right swipe. The index is shown from the first reply (`1/1`). Left adopts the previous existing item. Right adopts the next existing item, or becomes **Try again** on the last item and creates and adopts a new swipe. There is no separate star generate button. After **Try again**, the new DSH session opens as soon as it is created, before the reply finishes. Clicking the playthrough again or switching to native **Chat** during the wait targets that same session. RP shows the preceding context, the current user message, and the streamed reply; use **Stop generation** in the native composer to interrupt it. Transient text is not written as a timeline variant. After termination, only DSH-persisted user/assistant coordinates can be adopted, including any reply persisted after interruption. If failure leaves no reply to save, an error offers **Return to saved reply** and existing variants remain unchanged.

While generating, variant switching, new swipes, rollback, and new-playthrough forks are disabled on all completed replies in the current playthrough, with the hover tooltip “The model is generating output. This action is temporarily unavailable.”. Copy, display editing, restoring original text, session/view navigation, and stopping generation remain available. Other playthroughs do not wait for this generation. Display saves only change metadata, leaving the in-flight model context intact; path actions become available after completion, failure, or interruption.

Pending navigation belongs to the current frontend instance. Reloading or closing the page loses that temporary association; the new DSH session remains available through native session navigation for inspection and cancellation.

**Branch from here as a new playthrough** copies the active path through that reply into a new playthrough. **Continue from here in this playthrough** only moves the current playthrough head to that reply's DSH branch session. Both keep old DSH history. The difference is whether a new playthrough is created. The next turn after rollback becomes a tree continuation; the old continuation stays stored but is not rendered on the active path.

If a normal request is cancelled before any assistant body is saved, the RP view shows **Stopped without a saved reply** and a right-arrow **Generate this reply again** button beneath its user message. It retries that same text in a separate session from the request’s original state. After a real reply is saved, normal swipe controls are available. Cancelling again preserves the original request and existing replies. If an older client recorded a reasoning-only cancelled request as a reply, opening RP repairs the active trailing QA reference when it has no descendants or other variants and durable DSH stop evidence proves it has no body. The retry control then appears; original DSH messages stay unchanged.

A new branch starts with inherited pending input cleared, including queued and steering messages, without changing the source session’s queue. If cleanup fails, the operation reports an error and does not navigate to that branch.

**Edit display text** expands an in-place resizable multiline editor. It does not call the browser single-line prompt. Save updates only timeline `displayOverride`; Cancel or Esc discards. The original DSH assistant message and later model context do not change. The saved value is final display text: later macros and display regex are skipped, but Markdown/HTML still goes through DOMPurify. An empty save still keeps **Restore original reply**. Restore clears the override and reruns the current display pipeline from DSH source.

The playthrough ⋯ menu provides **Export static HTML** and **Export SillyTavern JSONL**. Static HTML exports greeting, user messages, and assistant bodies after current display rules on the active path, for reading or sharing. SillyTavern JSONL exports greeting, the active path, and each QA's `swipes` / `swipe_id` for ST import. It keeps known swipe items for each active QA, but ST JSONL cannot express the full playthrough tree, so unused later branches, cross-session lineage, and the Tavern catalog are not saved. To restore the complete switchable tree, back up the RP workspace, the session logs in its corresponding `DSH_HOME`, and Tavern's persistent resources and selections together. Do not treat JSONL or the RP workspace alone as a project backup.

Import files and binding summaries live under the selected play workspace root. The server checks path, hash, and `schemaVersion: 1` / QA structure. The import parser does not summarize, slice QA, or apply a 256 KiB / 2,000 QA artificial cap. Context overflow is left to DSH/provider. Generic workspace files still have a 1 MiB file-layer limit.

### Archive and restore playthroughs

Choose **Archive playthrough** in a playthrough's `⋯` menu to remove it from the everyday list. **Archived playthroughs** at the bottom of the sidebar is collapsed by default; expand it to view a run or choose **Restore playthrough** to return it to its character. Viewing does not restore it automatically. An already open conversation stays open and any reply in progress continues.

Archiving preserves the name, number, branches, display edits, external-record references, and session settings. Its sessions do not reappear as loose sessions in Mowan; a session shared with another active playthrough remains visible there. New runs do not reuse archived empty playthroughs and continue the existing numbering. Archived runs do not produce everyday diagnostic warnings; restoration checks them again.

After session and workspace lists finish loading, choose **Archive invalid playthroughs** in diagnostics to refresh checks and collect runs that cannot normally open, including corrupt sessions, read failures, missing timelines, or no available sessions. Archive does not require proof that all sessions were deleted. Healthy runs and healthy unstarted drafts remain visible. The result reports archived and preserved counts. Archive changes list visibility and can be reversed in the archive box.

To clean invalid runs' Tavern files, enable `maintenanceTools: true` in the plugin configuration and ask an agent to call `tavern_cleanup_invalid_playthroughs`. The default call only previews. Execution requires `clean`, explicit playthrough IDs, and the workspace returned by preview. The tool keeps the catalog row and dedicated run files in `.tavern-trash` recovery backups and returns a backupId. Use `restore` with that ID to recover them. Shared directories and files still referenced by import bindings are preserved. Backups are not deleted automatically; this does not delete DSH history or reclaim disk space. See the [API contract](API_en.md#optional-agent-cleanup-tool) for arguments and results.

This organizes Tavern playthroughs only. It does not archive native DSH sessions, delete history, or reclaim disk space. Native DSH lists still expose the sessions. Older Tavern versions can read the same data but do not hide archived playthroughs.

## 8. Tavern Trace

Tavern Trace is a sibling of Conversation and Trajectory. Each request first shows its captured configuration in compact rows. The personality row shows **Loaded · Name**, **Not loaded** or **Unverifiable**. The name comes from the captured binding and must match the verified personality source ID. Older records without a verifiable name show **Loaded · Name unverifiable**, without falling back to current resources. Loaded requires observed delivery and verified personality provenance in the request. Not loaded requires an explicit captured no-card selection or verified exclusion by that request’s policy. Missing evidence, unobserved requests and unavailable historical references remain unverifiable. The view does not add a separate personality section, field disclosures or private field copies. Expand **World-book activation** for activation candidates and verifiable final use; expand **Assembler assembly** for every system/user/assistant/tool message in send-time order. Other recorded system modules remain expandable; **Complete system message text** preserves the full original request, including personality text, for deliberate inspection. Recorded sources, history filtering, diagnostics and assembly-stage materials remain accessible. Historical reads use verified v3 record-ID details and never fill history from a current preview. Schema 4 bodies are verified against DSH history; schema 3 copies are labeled legacy snapshots. Current-name fallbacks and unavailable source attribution are explicitly labeled.

Current captures combine schema 4 metadata and official-history references in bounded
`tavern-trace-records.json`. It contains no section, context, system-message, or
source-body copies. Defaults shared by all Sessions in one directory are 16 MiB,
256 records, and 2 MiB per record. Eviction never deletes DSH history. Missing
history, an unavailable cut, or identity/hash/range verification failure is explicit;
the reader never reassembles current resources or falls back to another full-text
copy. Old `tavern-traces.json` and `tavern-assemblies.json` remain read-only; the
latter may still contain sensitive bodies captured before upgrade. Request
observation is not model success, and DSH durable history remains the body authority.
See [v3 API and limits](PROMPT_API_V3_en.md).

## 9. RP secure mode

RP is an overlay on the current session, not a DSH agent preset.

1. **RP secure mode** in the composer permission menu controls this session and is the default for new RP playthroughs. Settings and character panels no longer have a switch.
2. Choose another permission or send `/rp off` to leave; choose **RP secure mode** to re-enable it. Changes during execution apply at the next execution boundary and appear as pending in the menu.
3. When on: writes, terminal, and outbound fetch are rejected. Local reads are limited to the current workspace and do not read `.env` and similar secret names. Intercept shows an information dialog (not approval) and cancels that agent's current turn.
4. Child agents may be spawned. The child inherits the same limits and freezes the parent's Tavern selection (same as **New chat with current settings**). Whether the spawn prompt narrows the task is up to the parent agent. The plugin does not encode delegation policy in `rp:policy`.
5. UI settings can edit optional `rp:policy` text. The default only says high-risk operations are locked. Identity and style belong in the preset or card. Empty text attaches no section; the lock still applies. Bottom **Restore defaults** resets only language, scale, and character-follow. It does not change this prompt.

Full block/allow list: [RP_SECURE_MODE_en.md](RP_SECURE_MODE_en.md).

## 10. Data, backup, and uninstall

Default data location:

```text
<DSH_HOME>/pmp-dsh-tavern/
```

Main contents:

```text
presets/                       Normalized preset documents
state.json                     Current default preset state
characters/                    Current character-card documents
character-artifacts/           Cover images left by PNG import (no card data)
character-state.json           Character sort, missing-card tombstones, and related UI state
world-books/                   Standalone world books
users/                         User names, descriptions and optional avatars
session-selections.json        Per-session selection (including RP state)
user-world-book-bindings.json  User–world-book relations
resource-world-book-bindings.json Preset/character–world-book relations
session-templates.json         Configuration templates (including RP projection)
tavern-trace-records.json      Schema 4 Trace metadata and official-history references
tavern-traces.json             Legacy v1 Trace metadata (read-only after upgrade)
tavern-assemblies.json         Legacy schema 3 body snapshots (read-only; may be sensitive)
ui-settings.json               Global language, scale, and character-follow RP
conversation-settings.json     Mowan body/greeting and message-action scale
rp-policy.json                 Optional rp:policy prompt
chrome.json                    Lingzhu/Mowan frontend display mode and revision
play-workspace.json            Current RP workspace binding
import-context-bindings.json   Runtime claim state for imported records
rendering-cache/               Shared downloads of external JS/HTML and fixed opening data
```

External code downloads persist in this `rendering-cache/` directory. Include it when copying or backing up the environment. Changing browser, port or desktop client retains the same environment’s downloads; images remain temporary browser fetches. Legacy IndexedDB content imports on the first visit to the updated client from its original browser and origin, without overwriting existing environment records. Complete migration before copying the environment; copying only the plugin package excludes these data.

If the plugin is configured with a custom `storageDir`, the same tree is stored there. Back up the whole Tavern directory; do not copy only `presets/`. `play-workspace.json` stores only the RP workspace pointer. The actual `catalog.json`, per-playthrough `timeline.json`, display regex, and imported records live in the chosen DSH workspace, while the session bodies and branch history referenced by the timeline remain in the corresponding `DSH_HOME` official session logs. A restorable complete backup must include the Tavern persistent directory, selected RP workspace, and corresponding DSH data, including session logs and inherited dependencies.

On the first upgrade from legacy package-local `data/`, the project installer stages and restores that old tree across remove/add. If the external directory is empty, the new Host copies it atomically, writes a migration marker, and retains the old copy; a populated target is never overwritten. The uninstaller snapshots the persistent directory to `<DSH_HOME>/backups/pmp-dsh-tavern/<timestamp>/` by default, then removes only the package and retains the original directory. `--no-backup` skips the snapshot rather than erasing content; pass `--storage-dir` to snapshot a custom location.

Full install, refresh recovery, cross-platform options, and uninstall: [Installation](INSTALLATION_en.md).

## 11. Current compatibility boundaries

**Conversation settings** and **UI settings** in the Mowan menu are independent. **Body and greeting size** scales only Mowan user/assistant messages, greeting, and **Thinking**. **Message button size** scales only the copy, swipe, branch, rollback, and edit actions at the end of each turn. Both range from 75%–150%, apply immediately, persist across refresh, and restore independently to 100%. They do not change native DSH chat, outer Tavern panels, the composer, prompts, history, or exports.

- ST `system`/`user`/`assistant` prompt roles are retained only as source metadata describing the requested insertion position; the labels are not written into prompt bodies. The loader expands the ordered preset and markers into multiple named DSH system sections, not real interleaved role messages.
- `chatHistory` is always provided by DSH durable history. The plugin does not copy history.
- example dialogue, greeting, PHI, and depth/absolute placement use the current marker/fallback placement; Loader metadata and diagnostics report ST semantics that cannot be represented exactly.
- World books do not fully execute recursive, sticky/cooldown/delay, vector, strict depth/role, or outlet semantics.
- Only DSH-supported `temperature`, `maxTokens`, `reasoningEffort`, and `stop` are mapped. Other ST samplers are stored and not claimed as delivered.
- ST macros implement a common subset, not a full SillyTavern runtime.

More precise ST, TauriTavern, and DSH message-topology differences: `PROMPT_PIPELINE_en.md`.

Standard versus optional core capabilities, migration and evidence are defined in [assembly strategies](REQUEST_ASSEMBLY_en.md). Check capabilities() and requireAvailable(preset) for the selected backend.

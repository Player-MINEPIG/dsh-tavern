import { agentLoopPlugins } from './agent-loop-plugins.mjs'
import { installIndependentAssembler } from './helpers/assembler-host.mjs'
import test from 'node:test'
import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync } from 'node:fs'
import { createAssemblyBodyReader } from '../packages/tavern-trace/src/body-references.js'
import { createNativeRequestReader } from '../packages/tavern-trace/src/native-request-reader.js'
import { recordedPersonalityPositions, recordedRequestResult } from '../packages/tavern-trace/src/request-view.js'
import * as tavern from '../packages/tavern-loader/src/index.js'

const runtimeRoot = process.env.DSH_TAVERN_PROMPT_COMPAT_ROOT

test('DSH real AgentLoop: official sections, LLM capture, durable system message, complete override, unload', { skip: !runtimeRoot, timeout: 20000 }, async () => {
  const require = createRequire(join(resolve(runtimeRoot), 'package.json'))
  const load = name => import(pathToFileURL(require.resolve(name)).href)
  const { Context } = await load('@deepseek-ai/cordis')
  const { SystemPrompt, renderPrompt } = await load('@deepseek-ai/dsh-system-prompt')
  const llm = await load('@deepseek-ai/dsh-llm')
  const root = new Context()
  const directory = mkdtempSync(join(tmpdir(), 'tavern-trace-host-'))
  let store
  try {
    for (const name of ['sessionController', 'workspaceController', 'directoryPickerController']) root.provide(name, {})
    await root.plugin(SystemPrompt, { personaPrefix: 'HOST_PERSONA' })
    for (const name of agentLoopPlugins(require)) {
      const module = await load(`@deepseek-ai/dsh-${name}`)
      await root.plugin(module.default ?? module, {})
    }
    class SyntheticAdapter extends llm.LlmAdapter {
      async *stream() {
        yield { type: 'block-start', index: 0, blockType: 'text' }
        yield { type: 'text-delta', index: 0, text: 'Synthetic response' }
        yield { type: 'block-end', index: 0, block: { type: 'text', text: 'Synthetic response' } }
        yield { type: 'finish', reason: { kind: 'stop' } }
      }
    }
    root.llm.registerAdapter(['synthetic'], new SyntheticAdapter())
    await installIndependentAssembler(root, directory)
    const plugin = root.plugin({ name: tavern.name, inject: tavern.inject, apply(ctx) { store = tavern.apply(ctx, { storageDir: directory }) } })
    await plugin
    const preset = store.create({ name: 'Synthetic preset' })
    store.update(preset.id, { prompts: [{ ...preset.prompts[0], content: 'BEFORE' }, { ...preset.prompts[0], identifier: 'tail', content: 'AFTER' }] })
    store.select(preset.id)
    const handle = await root.agents.create({ sessionId: 'trace-host', agentOptions: { provider: 'synthetic', model: 'test' } })
    const { agent } = handle
    assert.equal(agent.session.header.version, 4)
    assert.equal(store.sessionSelections.has(agent.id), true)
    assert.equal(store.pendingInputProjection.sessions.has(agent.session), true)
    const readBodies = createAssemblyBodyReader({ inspect: async () => ({ meta: agent.session.header, events: agent.session.snapshotEvents() }) })
    const readRecord = async id => readBodies(store.assemblyStore.get(agent.id, id))
    const observations = []
    root.on('system-prompt/assemble', async (_input, context, next) => { const result = await next(); observations.push(result.sections.map(s => s.name)); return result })
    async function turn() {
      let completedTimer
      const completed = new Promise((resolve, reject) => {
        const dispose = root.on('session/event', (session, event) => {
          if (session.id === agent.id && event.type === 'turn/end') { dispose(); resolve(event) }
        })
        const timer = setTimeout(() => { dispose(); reject(new Error('Turn timed out')) }, 5000)
        completedTimer = timer
      })
      agent.followup(llm.createUserMessage({ content: [{ type: 'text', text: 'hello' }], source: { kind: 'user' } }))
      const result = await completed
      clearTimeout(completedTimer)
      assert.equal(result.data.reason.kind, 'completed')
    }
    await turn()
    const firstSummary = store.assemblyStore.list(agent.id)[0]
    assert.ok(firstSummary, 'a real loop request must produce a reference-backed record')
    const stored = store.assemblyStore.get(agent.id, firstSummary.id)
    assert.equal(stored.sections.some(part => 'text' in part), false)
    assert.equal(stored.delivery.historyVerified, true)
    assert.equal(stored.sessionRef.sessionFormatVersion, 4)
    const parameters = structuredClone(stored.parameters)
    for (const purpose of ['session-title', undefined]) {
      for await (const _frame of root.llm.stream({ provider: 'synthetic', model: 'test', sessionId: agent.id,
        purpose, maxTokens: 37, messages: [{ role: 'user', content: [{ type: 'text', text: 'Auxiliary title request' }] }] })) {}
      assert.deepEqual(store.assemblyStore.get(agent.id, firstSummary.id).parameters, parameters,
        'same-session auxiliary calls must not overwrite the captured conversation parameters')
    }
    const first = await readRecord(firstSummary.id)
    assert.equal(first.contentStatus, 'available')
    assert.ok(!first.systemMessages.join('').includes('<st-prompt'))
    assert.equal(first.status, 'request-observed')
    assert.equal(first.delivery.assemblyVerified, true)
    assert.ok(first.sections.some(s => s.name.includes(':part:') && s.text.includes('BEFORE')))
    assert.ok(observations.some(names => names.some(name => name.includes(':part:'))))
    assert.ok(agent.session.snapshotEvents().some(e => e.type === 'system/message'))
    const removeTransform = root.on('system-prompt/assemble', async (_input, _context, next) => {
      const result = await next()
      result.sections.reverse()
      const part = result.sections.find(s => s.text.includes('BEFORE'))
      part.text = 'THIRD_PARTY_REPLACEMENT'
      return result
    })
    await turn()
    const transformed = await readRecord(store.assemblyStore.list(agent.id)[1].id)
    assert.equal(transformed.delivery.assemblyVerified, true)
    const replaced = transformed.sections.find(s => s.text === 'THIRD_PARTY_REPLACEMENT')
    assert.equal(replaced.provenance, 'unknown')
    assert.deepEqual(replaced.sources, [])
    assert.match(transformed.sections[0].text, /AFTER/)
    removeTransform()
    const removeComplete = agent.ctx.systemPrompt.section({ name: 'third-party:complete', order: 0, complete: true, text: 'ONLY_COMPLETE' })
    await turn()
    const second = await readRecord(store.assemblyStore.list(agent.id)[2].id)
    assert.equal(second.delivery.assemblyVerified, false)
    const override = agent.session.deriveMessages().filter(message => message.role === 'system').at(-1)
    if (override.source.sections) {
      assert.equal(override.source.complete, true)
      assert.deepEqual(override.source.sections.map(part => override.content[part.contentIndex].text), ['ONLY_COMPLETE'])
      assert.equal(second.systemMessages.at(-1), override.content.map(block => block.text).join(''))
    } else assert.deepEqual(second.systemMessages, ['ONLY_COMPLETE'])
    removeComplete()
    const card = store.personalityStore.import(JSON.stringify({ spec: 'chara_card_v2', spec_version: '2.0',
      data: { name: 'Archivist', personality: 'Cite only verified facts 📚' } }))
    store.personalityStore.select(agent.id, { characterCardId: card.id })
    const reader = createNativeRequestReader({ sessionData: () => root.get('sessionData'), assemblies: store.assemblyStore, sessions: () => root.sessions,
      sessionController: { inspect: async () => ({ meta: agent.session.header, events: agent.session.snapshotEvents() }) } })
    for (const policy of [null, 'builtin-native-slots']) {
      if (policy) root.get('dshPromptAssembler').store.apply(agent.id, policy)
      await turn()
      const row = store.assemblyStore.get(agent.id, store.assemblyStore.list(agent.id).at(-1).id)
      assert.ok(row.nativeRequestRef, 'retain the exact stock request cut with or without a strategy')
      const detail = await reader.readBodies(row)
      const result = recordedRequestResult(detail)
      const positions = recordedPersonalityPositions(detail, result)
      const field = positions.find(pos => pos.source.field === 'personality')
      assert.equal(field.source.module, 'tavern.personality')
      assert.equal(field.source.resourceId, card.id)
      assert.ok(field.source.resourceRevision)
      const actualNode = result.nodes.find(node => node.source?.module === 'tavern.personality' && node.source.field === 'personality')
      assert.ok(actualNode)
      assert.equal(actualNode.name, '人格卡 · 性格 / Personality traits')
      assert.equal(actualNode.sourceStatus, policy ? 'recorded' : 'recorded-field')
      assert.equal(actualNode.source.resourceRevision, field.source.resourceRevision)
      assert.equal(field.text, 'Traits: Cite only verified facts 📚')
      const message = result.messages[field.messageIndex]
      assert.equal(message.id, field.messageId)
      assert.equal(message.content.map(block => block.text).join('').slice(field.range.startUtf16, field.range.endUtf16), field.text)
      if (policy) {
        const archived = structuredClone(row)
        const old = archived.nativeSourceRefs.find(node => node.source.field === 'personality')
        old.name = old.source.field
        old.source.module = old.source.sourceId = 'personality'
        const projection = recordedRequestResult(await reader.readBodies(archived))
        const projected = projection.nodes.find(node => node.source?.resourceId === card.id && node.source.field === 'personality')
        assert.equal(projected.source.module, 'personality')
        assert.equal(projected.name, '人格卡 · 性格 / Personality traits')
        assert.equal(projected.recordedName, 'personality')
        assert.equal(old.name, 'personality')
      }
    }
    await plugin.dispose()
    const clean = await root.systemPrompt.assemble({ agent, scope: agent })
    assert.equal(clean.sections.some(s => s.name.startsWith('pmp-dsh-tavern:')), false)
    assert.match(renderPrompt(clean), /HOST_PERSONA/)
    await handle.dispose()
  } finally { await root.fiber.dispose(); rmSync(directory, { recursive: true, force: true }) }
})

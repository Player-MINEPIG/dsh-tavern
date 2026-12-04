export function agentLoopPlugins(require) {
  const { version } = require('@deepseek-ai/dsh-agent-loop/package.json')
  const nativeTools = version === '0.2.3-alpha.3' ? 'tool-registry-native' : 'tool-executor-native'
  return ['session', 'agent', 'session-projection', 'llm', 'tools', nativeTools, 'agent-loop']
}

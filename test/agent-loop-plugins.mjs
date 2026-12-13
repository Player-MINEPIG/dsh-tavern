export function agentLoopPlugins(require) {
  const { version } = require('@deepseek-ai/dsh-agent-loop/package.json')
  const sessions = version === '0.3.0-rc.1' ? ['session-data-persisted', 'session-store'] : ['session']
  const tools = version === '0.2.3-alpha.3' || version === '0.3.0-rc.1' ? 'tool-registry-native' : 'tool-executor-native'
  return [...sessions, 'agent', 'session-projection', 'llm', 'tools', tools, 'agent-loop']
}

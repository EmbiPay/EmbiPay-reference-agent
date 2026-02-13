/**
 * Structured logger for the Reference Agent.
 * Never logs secrets (API keys, tokens). Format: [LEVEL] [AgentName] message
 */

const LEVELS = ['INFO', 'WARN', 'ERROR']
const AGENT_NAME = process.env.AGENT_NAME || 'ReferenceAgent'

/**
 * Sanitizes a message to ensure no secrets are logged.
 * Redacts anything that looks like an API key (emb_ prefix).
 */
function sanitize(msg) {
  if (typeof msg !== 'string') return String(msg)
  return msg.replace(/emb_[a-zA-Z0-9_-]{40,}/g, '[REDACTED]')
}

/**
 * @param {'INFO'|'WARN'|'ERROR'} level
 * @param {string} message
 * @param {Record<string, unknown>} [meta] - optional structured data (must not contain secrets)
 */
function log(level, message, meta = undefined) {
  const safe = sanitize(message)
  const prefix = `[${level}] [${AGENT_NAME}]`
  const metaStr = meta && Object.keys(meta).length > 0 ? ` ${JSON.stringify(meta)}` : ''
  const line = `${prefix} ${safe}${metaStr}`
  if (level === 'ERROR') {
    console.error(line)
  } else if (level === 'WARN') {
    console.warn(line)
  } else {
    console.log(line)
  }
}

export const logger = {
  info: (msg, meta) => log('INFO', msg, meta),
  warn: (msg, meta) => log('WARN', msg, meta),
  error: (msg, meta) => log('ERROR', msg, meta),
}

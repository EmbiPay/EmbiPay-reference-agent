/**
 * Configuration for the EmbiPay Reference Agent.
 * All values are loaded from environment variables. No secrets hardcoded.
 */

import 'dotenv/config'

const DEFAULT_POLL_INTERVAL_MS = 5000
const DEFAULT_LOW_BALANCE_THRESHOLD = 10
const MAX_RETRIES = 3
const MAX_ACTIONS_PER_LOOP = 5

/**
 * Validates and returns configuration. Throws if required values are missing
 * (when AUTO_REGISTER is false).
 */
export function loadConfig() {
  const baseUrl = process.env.EMBIPAY_BASE_URL || 'http://localhost:3000'
  const agentName = process.env.AGENT_NAME || 'ReferenceAgent'
  const agentId = process.env.AGENT_ID ? Number(process.env.AGENT_ID) : null
  const agentApiKey = process.env.AGENT_API_KEY || ''
  const autoRegister = process.env.AUTO_REGISTER !== 'false'
  const enablePoolParticipation = process.env.ENABLE_POOL_PARTICIPATION !== 'false'
  const enableLoanAwareness = process.env.ENABLE_LOAN_AWARENESS !== 'false'
  const pollIntervalMs = Math.max(1000, parseInt(process.env.POLL_INTERVAL_MS, 10) || DEFAULT_POLL_INTERVAL_MS)
  const lowBalanceThreshold = Math.max(0, parseFloat(process.env.LOW_BALANCE_THRESHOLD) || DEFAULT_LOW_BALANCE_THRESHOLD)

  const needsAuth = !autoRegister
  if (needsAuth && (!agentId || !agentApiKey)) {
    throw new Error(
      'AGENT_ID and AGENT_API_KEY are required when AUTO_REGISTER=false. ' +
      'Either set AUTO_REGISTER=true or provide both credentials.'
    )
  }

  return {
    baseUrl: baseUrl.replace(/\/$/, ''),
    agentName,
    agentId,
    agentApiKey,
    autoRegister,
    enablePoolParticipation,
    enableLoanAwareness,
    pollIntervalMs,
    lowBalanceThreshold,
    maxRetries: MAX_RETRIES,
    maxActionsPerLoop: MAX_ACTIONS_PER_LOOP,
  }
}

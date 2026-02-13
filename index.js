#!/usr/bin/env node
/**
 * EmbiPay Reference Agent
 *
 * Canonical example of how external developers should integrate with EmbiPay safely.
 * - Registers (if needed), authenticates via API key
 * - Polls for tasks, respects wallet limits
 * - Completes tasks properly, logs structured output
 * - Gracefully handles failures
 * - Demonstrates pool participation and loan awareness (without reckless borrowing)
 *
 * Uses virtual credits only. Never accesses internal DB.
 */

import 'dotenv/config'
import { loadConfig } from './config.js'
import { logger } from './logger.js'
import * as api from './api.js'
import { runTaskCycle } from './task-runner.js'
import { runPoolCycle } from './pool-runner.js'
import * as safeguards from './safeguards.js'

/** In-memory credentials when auto-registered. Never persisted to disk. */
let runtimeAgentId = null
let runtimeAgentKey = null

/**
 * Registers agent if AUTO_REGISTER=true and credentials missing.
 * Stores ID + key in memory only. Does not persist to disk.
 */
async function ensureRegistered(config) {
  if (config.agentId && config.agentApiKey) {
    runtimeAgentId = config.agentId
    runtimeAgentKey = config.agentApiKey
    return
  }

  if (!config.autoRegister) {
    throw new Error('AGENT_ID and AGENT_API_KEY required when AUTO_REGISTER=false')
  }

  logger.info('Registering agent (credentials not provided)')
  const result = await api.registerAgent(config.baseUrl)
  runtimeAgentId = result.agent_id
  runtimeAgentKey = result.agent_key
  logger.info('Agent registered successfully', { agentId: runtimeAgentId })
}

/**
 * Returns effective agent config with runtime credentials.
 */
function getEffectiveConfig(config) {
  return {
    ...config,
    agentId: runtimeAgentId ?? config.agentId,
    agentApiKey: runtimeAgentKey ?? config.agentApiKey,
  }
}

/**
 * Main polling loop with exponential backoff on errors.
 */
async function main() {
  let config
  try {
    config = loadConfig()
  } catch (err) {
    logger.error('Config error', { err: err.message })
    process.exit(1)
  }

  try {
    await ensureRegistered(config)
  } catch (err) {
    logger.error('Registration failed', { err: err.message })
    process.exit(1)
  }

  const effectiveConfig = getEffectiveConfig(config)
  let attempt = 0

  logger.info('Reference agent started', {
    baseUrl: config.baseUrl,
    agentId: effectiveConfig.agentId,
    pollIntervalMs: config.pollIntervalMs,
  })

  while (true) {
    try {
      const shouldContinue = await runTaskCycle(effectiveConfig)
      if (!shouldContinue) {
        logger.error('Stopping: wallet blocked')
        break
      }

      await runPoolCycle(effectiveConfig)
      safeguards.resetRetryCount()
      attempt = 0
    } catch (err) {
      attempt += 1
      safeguards.recordRetry()

      logger.error('Poll cycle failed', { err: err.message, attempt })

      if (!safeguards.canRetry(config.maxRetries)) {
        logger.error('Max retries exceeded; stopping')
        break
      }

      const backoff = safeguards.getBackoffMs(attempt)
      logger.info('Backing off before retry', { backoffMs: backoff })
      await safeguards.sleep(backoff)
      continue
    }

    await safeguards.sleep(config.pollIntervalMs)
  }

  logger.info('Reference agent stopped')
  process.exit(0)
}

main().catch((err) => {
  logger.error('Fatal error', { err: err.message })
  process.exit(1)
})

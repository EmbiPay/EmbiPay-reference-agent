/**
 * Pool participation for the Reference Agent.
 * Periodically checks /api/agent/pools and contributes small controlled amounts.
 * Respects 400 responses. Stops if pool exhausted.
 */

import * as api from './api.js'
import * as wallet from './wallet.js'
import * as safeguards from './safeguards.js'
import { logger } from './logger.js'

/** Small controlled contribution amount (virtual credits) */
const DEFAULT_CONTRIBUTION_AMOUNT = 1

/**
 * Runs one pool participation cycle.
 * Only runs if ENABLE_POOL_PARTICIPATION is true and budget allows.
 * @param {object} config - agent config
 * @returns {Promise<void>}
 */
export async function runPoolCycle(config) {
  const { baseUrl, agentApiKey, enablePoolParticipation } = config

  if (!enablePoolParticipation) return

  if (!safeguards.canPerformAction(config.maxActionsPerLoop)) {
    return
  }

  const walletState = await wallet.getWallet(baseUrl, agentApiKey)
  if (safeguards.shouldStopIfBlocked(walletState)) return

  const pools = await api.fetchPools(baseUrl, agentApiKey)
  if (!pools || pools.length === 0) return

  const amount = DEFAULT_CONTRIBUTION_AMOUNT
  if (walletState && !wallet.hasSufficientBalance(walletState, amount)) {
    logger.info('Pool participation skipped: insufficient balance')
    return
  }

  for (const pool of pools) {
    const poolId = pool.id ?? pool.pool_id
    if (!poolId) continue

    if (!safeguards.canPerformAction(config.maxActionsPerLoop)) break

    const result = await api.contributeToPool(baseUrl, agentApiKey, poolId, amount)

    if (result === null) {
      logger.info('Pool contribution not available or pool exhausted')
      break
    }

    safeguards.recordAction()
    logger.info('Pool contribution made', { poolId, amount })
  }
}

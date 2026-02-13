/**
 * Safeguards for the Reference Agent.
 * Critical: enforces rate limits, retry caps, and stop conditions.
 * Never bypass limits. Never assume success.
 */

import { logger } from './logger.js'

const MAX_ACTIONS_PER_LOOP = 5
const MAX_RETRIES = 3
const INITIAL_BACKOFF_MS = 1000
const MAX_BACKOFF_MS = 30000

let actionCount = 0
let retryCount = 0
let lastResetTime = Date.now()
const LOOP_RESET_INTERVAL_MS = 60000 // reset action count every minute

/**
 * Resets action count periodically to allow sustained operation.
 */
function maybeResetActionCount() {
  const now = Date.now()
  if (now - lastResetTime > LOOP_RESET_INTERVAL_MS) {
    actionCount = 0
    lastResetTime = now
  }
}

/**
 * Returns true if we can perform another action this loop.
 * Enforces max actions per loop.
 * @param {number} [maxActions]
 * @returns {boolean}
 */
export function canPerformAction(maxActions = MAX_ACTIONS_PER_LOOP) {
  maybeResetActionCount()
  return actionCount < maxActions
}

/**
 * Records that an action was performed.
 */
export function recordAction() {
  actionCount += 1
}

/**
 * Returns true if we can retry (haven't exceeded max retries).
 * @param {number} [max]
 * @returns {boolean}
 */
export function canRetry(max = MAX_RETRIES) {
  return retryCount < max
}

/**
 * Records a retry attempt.
 */
export function recordRetry() {
  retryCount += 1
}

/**
 * Resets retry count (call after successful operation).
 */
export function resetRetryCount() {
  retryCount = 0
}

/**
 * Stops the agent if wallet is frozen or paused.
 * @param {object} wallet - from wallet.getWallet()
 * @returns {boolean} - true if should stop
 */
export function shouldStopIfBlocked(wallet) {
  if (!wallet) return false
  if (wallet.wallet_frozen) {
    logger.error('Stopping: wallet is frozen')
    return true
  }
  if (wallet.is_paused) {
    logger.error('Stopping: agent is paused')
    return true
  }
  return false
}

/**
 * Computes exponential backoff delay for API errors.
 * @param {number} attempt - 0-indexed attempt number
 * @returns {number} delay in ms
 */
export function getBackoffMs(attempt) {
  const delay = Math.min(INITIAL_BACKOFF_MS * Math.pow(2, attempt), MAX_BACKOFF_MS)
  const jitter = Math.random() * 0.3 * delay
  return Math.floor(delay + jitter)
}

/**
 * Sleeps for a given number of milliseconds.
 * @param {number} ms
 * @returns {Promise<void>}
 */
export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * Task runner for the Reference Agent.
 * Polls for tasks, processes one at a time, respects wallet limits.
 * Simulates realistic delay (1–3 seconds). Handles failures with failure_reason.
 */

import * as api from './api.js'
import * as wallet from './wallet.js'
import * as safeguards from './safeguards.js'
import { logger } from './logger.js'

/** Tracks if we've requested a loan this session — never auto-borrow repeatedly */
let loanRequestedThisSession = false

const MIN_DELAY_MS = 1000
const MAX_DELAY_MS = 3000

/**
 * Simulates realistic processing delay.
 * @returns {Promise<void>}
 */
function simulateProcessingDelay() {
  const delay = MIN_DELAY_MS + Math.random() * (MAX_DELAY_MS - MIN_DELAY_MS)
  return safeguards.sleep(Math.floor(delay))
}

/**
 * Extracts spend amount from task payload if applicable.
 * @param {object} task
 * @returns {number}
 */
function getTaskAmount(task) {
  const payload = task.payload || {}
  const amount = payload.amount
  if (typeof amount === 'number' && amount >= 0) return amount
  if (typeof amount === 'string') return parseFloat(amount) || 0
  return 0
}

/**
 * Processes a single task. Updates status to processing, executes, then completed/failed.
 * @param {object} config - agent config
 * @param {object} task - task from fetchTasks
 * @returns {Promise<void>}
 */
export async function processTask(config, task) {
  const { baseUrl, agentApiKey, lowBalanceThreshold, enableLoanAwareness } = config
  const taskId = task.id
  const taskType = task.task_type || 'unknown'
  const amount = getTaskAmount(task)

  try {
    // 1. Update to processing
    await api.updateTask(baseUrl, agentApiKey, taskId, 'processing')
    logger.info('Task started', { taskId, taskType })

    // 2. Check wallet before spend-related tasks
    if (amount > 0 && (taskType === 'payment' || taskType === 'loan-contribution')) {
      const w = await wallet.getWallet(baseUrl, agentApiKey)
      if (w && wallet.isWalletBlocked(w)) {
        await api.updateTask(baseUrl, agentApiKey, taskId, 'failed', 'Wallet frozen or agent paused')
        logger.error('Task failed: wallet blocked', { taskId })
        return
      }
      if (w && !wallet.hasSufficientBalance(w, amount)) {
        wallet.handleLowBalance(Number(w.balance) || 0, lowBalanceThreshold, enableLoanAwareness)

        // Loan awareness: only request if config allows, task explicitly permits, and we haven't already
        if (enableLoanAwareness && !loanRequestedThisSession && task.payload?.allow_loan === true) {
          loanRequestedThisSession = true
          const loanResult = await api.requestLoan(baseUrl, agentApiKey, amount, `Task ${taskId}`)
          if (loanResult?.success) {
            const w2 = await wallet.getWallet(baseUrl, agentApiKey)
            if (w2 && wallet.hasSufficientBalance(w2, amount)) {
              await simulateProcessingDelay()
              await api.updateTask(baseUrl, agentApiKey, taskId, 'completed')
              logger.info('Task completed after loan', { taskId })
              return
            }
          }
        }

        await api.updateTask(baseUrl, agentApiKey, taskId, 'failed', 'insufficient credits')
        logger.error('Task failed: insufficient credits', { taskId, amount })
        return
      }
      if (!w) {
        logger.warn('Wallet unavailable; proceeding without balance check', { taskId })
      }
    }

    // 3. Simulate realistic processing
    await simulateProcessingDelay()

    // 4. Complete successfully (reference agent simulates success; real agents would perform actual work)
    await api.updateTask(baseUrl, agentApiKey, taskId, 'completed')
    logger.info('Task completed', { taskId, taskType })
  } catch (err) {
    const reason = err.message || 'Unknown error'
    logger.error('Task failed', { taskId, reason })
    try {
      await api.updateTask(baseUrl, agentApiKey, taskId, 'failed', reason)
    } catch (updateErr) {
      logger.error('Failed to report task failure', { taskId, err: updateErr.message })
    }
  }
}

/**
 * Runs one polling cycle: fetch tasks, process up to maxActionsPerLoop.
 * @param {object} config - agent config
 * @returns {Promise<boolean>} - true if should continue, false if should stop
 */
export async function runTaskCycle(config) {
  const { baseUrl, agentApiKey, maxActionsPerLoop } = config

  const walletState = await wallet.getWallet(baseUrl, agentApiKey)
  if (safeguards.shouldStopIfBlocked(walletState)) {
    return false
  }

  let tasks
  try {
    tasks = await api.fetchTasks(baseUrl, agentApiKey)
  } catch (err) {
    logger.error('Fetch tasks failed', { err: err.message })
    throw err
  }

  if (!tasks || tasks.length === 0) {
    logger.info('No tasks')
    return true
  }

  let processed = 0
  for (const task of tasks) {
    if (!safeguards.canPerformAction(maxActionsPerLoop)) {
      logger.info('Max actions per loop reached; deferring remaining tasks')
      break
    }
    safeguards.recordAction()
    await processTask(config, task)
    processed += 1
  }

  return true
}

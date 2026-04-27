import { Queue } from 'bullmq'
import IORedis from 'ioredis'

export const RUN_QUEUE_NAME = 'qa-runs'
export const EXPLORE_QUEUE_NAME = 'qa-explorations'

const connection = new IORedis({
  host: process.env.REDIS_HOST || 'localhost',
  port: parseInt(process.env.REDIS_PORT || '6379'),
  maxRetriesPerRequest: null,
})

export const runQueue = new Queue(RUN_QUEUE_NAME, { connection })
export const exploreQueue = new Queue(EXPLORE_QUEUE_NAME, { connection })
export const VISION_QUEUE_NAME = 'qa-vision-runs'
export const visionQueue = new Queue(VISION_QUEUE_NAME, { connection })

export interface VisionJobData {
  visionRunId: string
  goal: string
  baseUrl: string
  authEmail?: string
  authPassword?: string
  maxSteps?: number
}

export interface ExploreJobData {
  explorationId: string
  url: string
  routeContext?: string
}

export interface RunJobData {
  runId: string
  workflowId: string
  environment: string
  baseUrl: string
  steps: WorkflowStep[]
  authEmail?: string
  authPassword?: string
}

export interface WorkflowStep {
  type: 'navigate' | 'click' | 'fill' | 'wait' | 'assert' | 'screenshot' | 'select' | 'auth'
  label: string
  selector?: string
  value?: string
  url?: string
  assertion?: string
  waitMs?: number
}

import { BlockPermutation } from '@minecraft/server'
import { STATUE_STAGES, STATUE_STATE_IDS, statueId } from '../../shared/identifiers'

const STATUE_IDS: readonly string[] = STATUE_STAGES.map(statueId)
const YAWS: Readonly<Record<string, number>> = { south: 0, west: 90, north: 180, east: -90 }
const FACINGS = ['south', 'west', 'north', 'east'] as const
const CARDINAL_DIRECTION = 'minecraft:cardinal_direction'
const POSE_COUNT = 4

export const LAST_STAGE = STATUE_IDS.length - 1

export interface Statue {
    readonly stage: number
    readonly pose: number
    readonly waxed: boolean
    readonly yaw: number
}

export const readStatue = (permutation: BlockPermutation): Statue => {
    const states = permutation.getAllStates()
    return {
        stage: STATUE_IDS.indexOf(permutation.type.id),
        pose: Number(states[STATUE_STATE_IDS.pose]),
        waxed: states[STATUE_STATE_IDS.wax] === true,
        yaw: YAWS[String(states[CARDINAL_DIRECTION])] ?? 0,
    }
}

const withState = (permutation: BlockPermutation, name: string, value: boolean | number): BlockPermutation =>
    BlockPermutation.resolve<string>(permutation.type.id, { ...permutation.getAllStates(), [name]: value })

export const withWax = (permutation: BlockPermutation, waxed: boolean): BlockPermutation => withState(permutation, STATUE_STATE_IDS.wax, waxed)

export const withNextPose = (permutation: BlockPermutation): BlockPermutation =>
    withState(permutation, STATUE_STATE_IDS.pose, (readStatue(permutation).pose + 1) % POSE_COUNT)

export const withStage = (permutation: BlockPermutation, stage: number): BlockPermutation =>
    BlockPermutation.resolve<string>(STATUE_IDS[stage], permutation.getAllStates())

export const oxidizedStatueFacing = (yaw: number): BlockPermutation =>
    BlockPermutation.resolve<string>(STATUE_IDS[LAST_STAGE], {
        [CARDINAL_DIRECTION]: FACINGS[(Math.round(yaw / 90) + 4) % 4],
        [STATUE_STATE_IDS.pose]: Math.floor(Math.random() * POSE_COUNT),
    })

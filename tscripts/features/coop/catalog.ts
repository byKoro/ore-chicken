import { COOP_COMPONENT_ID, COOP_ID, COOP_VISUAL_ID, EXPANDED_COOP_COMPONENT_ID, EXPANDED_COOP_ID } from '../../shared/identifiers'
import type { CoopDefinition } from './types'

const TICKS_PER_SECOND = 20

export const COOP_TIMES = {
    eggSeconds: [40, 60],
    insideSeconds: [120, 240],
    chickInsideSeconds: [45, 90],
    outsideSeconds: 60,
    chickOutsideSeconds: 120,
    growSeconds: 1200,
    awayShare: 0.4,
} as const

export const COOP: CoopDefinition = {
    blockId: COOP_ID,
    visualId: COOP_VISUAL_ID,
    componentId: COOP_COMPONENT_ID,
    titleKey: 'oc.coop.title',
    slotCount: 15,
    slots: { chickens: [0, 1], outputs: [2, 3, 4, 5, 6, 7, 8, 9, 10], upgrades: [11, 12], nests: [13, 14] },
    upgrades: ['speed', 'production', 'simulator'],
    animations: { enter: 'animation.oc.coop.enter', leave: 'animation.oc.coop.leave' },
    catchUpTicks: 2 * 60 * 60 * TICKS_PER_SECOND,
}

export const EXPANDED_COOP: CoopDefinition = {
    ...COOP,
    blockId: EXPANDED_COOP_ID,
    componentId: EXPANDED_COOP_COMPONENT_ID,
    titleKey: 'oc.expanded_coop.title',
    slotCount: 20,
    slots: { chickens: [0, 1, 2, 3], outputs: [4, 5, 6, 7, 8, 9, 10, 11, 12], upgrades: [13, 14, 15], nests: [16, 17, 18, 19] },
}

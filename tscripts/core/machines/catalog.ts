import type { GaugePicture } from './types'

export const GAUGE_STEPS: Readonly<Record<GaugePicture, number>> = { arrow: 89, heart: 44 }
export const GAUGE_WEAR = (GAUGE_STEPS.arrow - 1) * (GAUGE_STEPS.heart - 1)

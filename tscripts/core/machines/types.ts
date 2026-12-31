export type GaugePicture = 'arrow' | 'heart'

export interface Gauge {
    readonly slot: number
    readonly picture: GaugePicture
    readonly smooth?: boolean
}

export type MachineStatus = 'idle' | 'working' | 'full'

export interface WorkState {
    readonly status: MachineStatus
    readonly progress: number
    readonly updatedAt: number
    readonly upgrade?: number
}

export interface WorkTiming {
    readonly cycleTicks: number
    readonly catchUpTicks: number
}

export interface WorkSupply {
    readonly cycles: number
    readonly upgrade: number
    readonly bonus?: number
}

export interface WorkResult {
    readonly state: WorkState
    readonly done: number
    readonly ticksToNext: number | undefined
}

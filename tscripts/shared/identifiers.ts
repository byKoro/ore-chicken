export const NAMESPACE = 'oc' as const

export const SELF_TEST_EVENT_ID = 'oc:selftest'
export const SELF_TEST_ARENA_PROPERTY_ID = 'oc:selftest_arena'
export const SELF_TEST_RELOAD_PROPERTY_ID = 'oc:selftest_reload'

export const ITEM_IDS = {
    basket: `${NAMESPACE}:basket`,
    journal: `${NAMESPACE}:journal`,
} as const

export const filledBasketId = (kind: string): string => `${NAMESPACE}:${kind}_basket`

export const BASKET_TAG = `${NAMESPACE}:basket`

export const RELEASE_BASKET_COMPONENT_ID = `${NAMESPACE}:release_basket`
export const CHICKEN_STATE_PROPERTY_ID = `${NAMESPACE}:chicken_state`

export const ENTITY_PROPERTY_IDS = {
    working: `${NAMESPACE}:working`,
    oxidation: `${NAMESPACE}:oxidation`,
    wax: `${NAMESPACE}:wax`,
    lineage: `${NAMESPACE}:lineage`,
    emerging: `${NAMESPACE}:emerging`,
    markerLook: `${NAMESPACE}:look`,
    markerFaces: `${NAMESPACE}:open_faces`,
    housed: `${NAMESPACE}:housed`,
    vacant: `${NAMESPACE}:vacant`,
    fair: `${NAMESPACE}:fair`,
} as const

export const ENTITY_EVENT_IDS = {
    born: 'minecraft:entity_born',
    transformed: 'minecraft:entity_transformed',
    drawSpecies: `${NAMESPACE}:draw_species`,
    growUp: 'minecraft:ageable_grow_up',
    spawnAdult: 'minecraft:spawn_adult',
    restoreChick: `${NAMESPACE}:restore_chick`,
    emergeAdult: `${NAMESPACE}:emerge_adult`,
    emergeChick: `${NAMESPACE}:emerge_chick`,
    waxOn: `${NAMESPACE}:wax_on`,
    waxOff: `${NAMESPACE}:wax_off`,
    scrape: `${NAMESPACE}:scrape`,
    becomeStatue: `${NAMESPACE}:become_statue`,
    leaveStatue: `${NAMESPACE}:leave_statue`,
    oxidationTick: `${NAMESPACE}:oxidation_tick`,
    moveIn: `${NAMESPACE}:move_in`,
    approach: `${NAMESPACE}:approach`,
    moveOut: `${NAMESPACE}:move_out`,
    goOuting: `${NAMESPACE}:go_outing`,
    chickOuting: `${NAMESPACE}:chick_outing`,
    chickenAtCoop: `${NAMESPACE}:chicken_at_coop`,
    sitDown: `${NAMESPACE}:sit_down`,
    getUp: `${NAMESPACE}:get_up`,
    goHome: `${NAMESPACE}:go_home`,
    reachedFavourite: `${NAMESPACE}:reached_favourite`,
    arrivedHome: `${NAMESPACE}:arrived_home`,
    checkSky: `${NAMESPACE}:check_sky`,
    skyChanged: `${NAMESPACE}:sky_changed`,
    teleport: `${NAMESPACE}:teleport`,
    teleported: `${NAMESPACE}:teleported`,
    nightfall: `${NAMESPACE}:nightfall`,
    daybreak: `${NAMESPACE}:daybreak`,
} as const

export const STATUE_STATE_IDS = {
    pose: `${NAMESPACE}:pose`,
    wax: `${NAMESPACE}:wax`,
} as const

export const STATUE_COMPONENT_ID = `${NAMESPACE}:copper_statue`

export const STATUE_STAGES = ['unoxidized', 'exposed', 'weathered', 'oxidized'] as const

export type StatueStage = (typeof STATUE_STAGES)[number]

export const oreChickenId = (kind: string): string => `${NAMESPACE}:${kind}_chicken`

export const COPPER_CHICKEN_ID = oreChickenId('copper')

export const statueId = (stage: StatueStage): string => `${NAMESPACE}:copper_chicken_statue_${stage}`

export const mineralEggId = (kind: string): string => `${NAMESPACE}:${kind}_egg`

export const thrownEggId = (kind: string): string => `${NAMESPACE}:thrown_${kind}_egg`

export const EGGSHELL_ID = `${NAMESPACE}:eggshell`

export const HATCHER_ID = `${NAMESPACE}:hatcher`
export const HATCHER_COMPONENT_ID = `${NAMESPACE}:hatcher`
export const MACHINE_STATE_PROPERTY_ID = `${NAMESPACE}:machine`
export const MACHINE_CLOCK_PROPERTY_ID = `${NAMESPACE}:clock`
export const crossMissesPropertyId = (result: string): string => `${NAMESPACE}:cross_misses_${result}`
export const hatchDrawPropertyId = (kind: string): string => `${NAMESPACE}:hatch_draw_${kind}`

export const MACHINE_STATE_IDS = {
    status: `${NAMESPACE}:status`,
    visual: `${NAMESPACE}:visual`,
    direction: 'minecraft:cardinal_direction',
} as const

export const COOP_ID = `${NAMESPACE}:coop`
export const COOP_VISUAL_ID = `${NAMESPACE}:coop_visual`
export const COOP_COMPONENT_ID = `${NAMESPACE}:coop`
export const COOP_EXPANSION_ID = `${NAMESPACE}:coop_expansion`
export const COOP_EXPANSION_COMPONENT_ID = `${NAMESPACE}:coop_expansion`
export const EXPANDED_COOP_ID = `${NAMESPACE}:expanded_coop`
export const EXPANDED_COOP_COMPONENT_ID = `${NAMESPACE}:expanded_coop`
export const EXPANDED_COOP_TOP_ID = `${NAMESPACE}:expanded_coop_top`
export const EXPANDED_COOP_TOP_COMPONENT_ID = `${NAMESPACE}:expanded_coop_top`
export const COOP_STATE_PROPERTY_ID = `${NAMESPACE}:coop_data`
export const COOP_MARKER_ID = `${NAMESPACE}:coop_marker`
export const MARKER_FACES = ['up', 'down', 'north', 'south', 'west', 'east'] as const
export const markerLookEvent = (look: number): string => `${NAMESPACE}:look_${look}`
export const HOME_COOP_PROPERTY_ID = `${NAMESPACE}:home_coop`
export const RESIDENT_PROPERTY_ID = `${NAMESPACE}:resident`
export const COOP_SLOT_PROPERTY_ID = `${NAMESPACE}:coop_slot`
export const EGG_IN_PROPERTY_ID = `${NAMESPACE}:egg_in`
export const GROWN_AT_PROPERTY_ID = `${NAMESPACE}:grown_at`

export const INCUBATOR_ID = `${NAMESPACE}:incubator`
export const INCUBATOR_VISUAL_ID = `${NAMESPACE}:incubator_visual`
export const INCUBATOR_COMPONENT_ID = `${NAMESPACE}:incubator`
export const INCUBATION_PROPERTY_ID = `${NAMESPACE}:incubation`
export const BREEDING_CHAMBER_ID = `${NAMESPACE}:breeding_chamber`
export const BREEDING_CHAMBER_COMPONENT_ID = `${NAMESPACE}:breeding_chamber`


export const HOUSED_STATES = ['free', 'sitting', 'out'] as const

export const nestId = (kind: string): string => `${NAMESPACE}:nest_${kind}`

export const NEST_COMPONENT_ID = `${NAMESPACE}:nest`
export const NEST_STATE_PROPERTY_ID = `${NAMESPACE}:nest_data`
export const HOME_NEST_PROPERTY_ID = `${NAMESPACE}:home_nest`

export const NEST_STATE_IDS = {
    eggs: `${NAMESPACE}:eggs`,
} as const

export const TIME_ZONE_ID = 'temporal_bottle:temporal_zone'
export const TIME_ZONE_FAMILY = 'temporal_bottle'
export const TIME_ZONE_TIER_PROPERTY_ID = 'temporal_bottle:tier'

export const JOURNAL_PROPERTY_ID = `${NAMESPACE}:journal`
export const OPENED_STEPS_PROPERTY_ID = `${NAMESPACE}:opened_steps`
export const REACHED_STEPS_PROPERTY_ID = `${NAMESPACE}:reached_steps`
export const GUIDE_GIVEN_PROPERTY_ID = `${NAMESPACE}:guide_given`

const GAUGE_PREFIX = `${NAMESPACE}:gauge_`
const NEST_CHICKEN_PREFIX = `${NAMESPACE}:nest_chicken_`
const NEST_CHICK_PREFIX = `${NAMESPACE}:nest_chick_`
const ASLEEP_CHICKEN_PREFIX = `${NAMESPACE}:asleep_chicken_`
const ASLEEP_CHICK_PREFIX = `${NAMESPACE}:asleep_chick_`
const BOOK_CHICKEN_PREFIX = `${NAMESPACE}:book_chicken_`
const SCREEN_ITEM_PREFIXES = [GAUGE_PREFIX, NEST_CHICKEN_PREFIX, NEST_CHICK_PREFIX, ASLEEP_CHICKEN_PREFIX, ASLEEP_CHICK_PREFIX, BOOK_CHICKEN_PREFIX] as const

export const nestChickenId = (kind: string): string => `${NEST_CHICKEN_PREFIX}${kind}`

export const nestChickId = (kind: string): string => `${NEST_CHICK_PREFIX}${kind}`

export const asleepChickenId = (kind: string): string => `${ASLEEP_CHICKEN_PREFIX}${kind}`

export const asleepChickId = (kind: string): string => `${ASLEEP_CHICK_PREFIX}${kind}`

export const bookChickenId = (kind: string): string => `${BOOK_CHICKEN_PREFIX}${kind}`

export const GAUGE_ID = `${GAUGE_PREFIX}work`

export const isGaugeId = (itemId: string): boolean => SCREEN_ITEM_PREFIXES.some((prefix) => itemId.startsWith(prefix))

export const upgradeId = (family: string, level?: number): string => `${NAMESPACE}:upgrade_${family}${level === undefined ? '' : `_${level}`}`

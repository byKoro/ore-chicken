import { checkAsleep } from './SelfTestCoopAsleep'
import { checkBaskets, checkCatchUp, checkFull, checkPlayerPath, checkSeek, checkStrays } from './SelfTestCoopBasics'
import { checkBirth, checkChickNight, checkChickOutings, checkGrowth, checkStays } from './SelfTestCoopChicks'
import { checkCost, checkCounting } from './SelfTestCoopCount'
import { checkIndoors, checkNoFavourite } from './SelfTestCoopDay'
import { checkBreaks, checkLosses, checkOldSave, checkSavedGenes, checkUnload } from './SelfTestCoopLoss'
import { checkMarks, checkNoFixedHome, checkOutside, checkPair, checkSpecies, checkTrip, checkTwoCoops, checkWalk } from './SelfTestCoopOutings'
import { checkRules } from './SelfTestCoopRules'
import { checkSleep } from './SelfTestCoopSleep'
import { roomSuite } from './SelfTestFlowRig'

export const coopSuite = roomSuite('coop', [checkRules, checkPlayerPath, checkStrays, checkBaskets, checkSeek, checkFull, checkCatchUp, checkSpecies])

export const coopFreeSuite = roomSuite('coop_free', [checkTrip, checkMarks, checkNoFixedHome, checkTwoCoops, checkPair, checkOutside, checkWalk])

export const coopChicksSuite = roomSuite('coop_chicks', [checkStays, checkBirth, checkGrowth, checkChickNight, checkChickOutings])

export const coopDaySuite = roomSuite('coop_day', [checkIndoors, checkNoFavourite, checkSleep])

export const coopAsleepSuite = roomSuite('coop_asleep', [checkAsleep])

export const coopLossSuite = roomSuite('coop_loss', [checkLosses, checkBreaks, checkOldSave, checkSavedGenes, checkUnload])

export const coopCountSuite = roomSuite('coop_count', [checkCounting])

export const coopCostSuite = roomSuite('coop_cost', [checkCost])

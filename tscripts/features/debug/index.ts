import { Player, world, type ScriptEventCommandMessageAfterEvent } from '@minecraft/server'
import { describeError } from '../../shared/errors'
import { SELF_TEST_EVENT_ID } from '../../shared/identifiers'
import { createArena } from './SelfTestArena'
import { basketSuite } from './SelfTestBasket'
import { breedingSuite } from './SelfTestBreeding'
import { chamberSuite } from './SelfTestChamber'
import { catalogSuite } from './SelfTestCatalog'
import { chickensSuite } from './SelfTestChickens'
import { convertSuite } from './SelfTestConvert'
import { coopAsleepSuite, coopChicksSuite, coopCostSuite, coopCountSuite, coopDaySuite, coopFreeSuite, coopLossSuite, coopSuite } from './SelfTestCoop'
import { coopExpansionSuite } from './SelfTestCoopExpansion'
import { hologramsFlowSuite, hologramsSuite } from './SelfTestHolograms'
import { coopReloadSuite } from './SelfTestCoopReload'
import { copperSuite } from './SelfTestCopper'
import { crossesSuite } from './SelfTestCrosses'
import { deliverySuite } from './SelfTestDelivery'
import { gaugesSuite } from './SelfTestGauges'
import { farmSuite } from './SelfTestFarm'
import { fitSuite } from './SelfTestFit'
import { picturesSuite } from './SelfTestPictures'
import { journalSuite } from './SelfTestJournal'
import { hatcherSuite } from './SelfTestHatcher'
import { incubatorSuite } from './SelfTestIncubator'
import { lineageSuite } from './SelfTestLineage'
import { nestsSuite } from './SelfTestNests'
import { nestsNightSuite, nestsOwnerSuite } from './SelfTestNestsNight'
import { giveAsleepChickPictures, giveAsleepPictures, giveChickPictures, giveKit, givePictures } from './SelfTestKit'
import { profileSuite } from './SelfTestProfile'
import { randomTickSuite } from './SelfTestRandomTick'
import { SelfTestReport } from './SelfTestReport'
import { resetBook } from './SelfTestReset'
import { sleepSuite } from './SelfTestSleep'
import { statueSuite } from './SelfTestStatue'
import { teleportSuite } from './SelfTestTeleport'
import { thrownEggSuite } from './SelfTestThrownEgg'
import { bottleCoopSuite, bottleLimitSuite, bottleMachinesSuite, bottleNestSuite } from './SelfTestTimeBottle'
import { upgradesSuite } from './SelfTestUpgrades'
import type { SelfTestSuite } from './types'

const ALL = 'all' as const
const KIT = 'kit' as const
const RESET = 'reset' as const
const PICTURES = 'pictures' as const
const CHICKS = 'chicks' as const
const ASLEEP = 'asleep' as const
const ASLEEP_CHICKS = 'asleep_chicks' as const
const SUITES: readonly SelfTestSuite[] = [catalogSuite, chickensSuite, convertSuite, basketSuite, copperSuite, statueSuite, lineageSuite, hatcherSuite]
const SUITES_BY_NAME: readonly SelfTestSuite[] = [...SUITES, nestsSuite, nestsNightSuite, nestsOwnerSuite, coopSuite, coopFreeSuite, coopChicksSuite, coopDaySuite, coopAsleepSuite, coopLossSuite, coopCountSuite, coopCostSuite, coopExpansionSuite, hologramsSuite, hologramsFlowSuite, coopReloadSuite, randomTickSuite, breedingSuite, crossesSuite, deliverySuite, incubatorSuite, chamberSuite, journalSuite, fitSuite, picturesSuite, upgradesSuite, gaugesSuite, teleportSuite, thrownEggSuite, sleepSuite, farmSuite, bottleMachinesSuite, bottleLimitSuite, bottleCoopSuite, bottleNestSuite, profileSuite]

let running = false

const runInArena = async (player: Player, report: SelfTestReport, suites: readonly SelfTestSuite[]): Promise<void> => {
    const arena = createArena(player)
    try {
        for (const suite of suites) {
            arena.clear()
            try {
                await suite.run({ player, report, arena })
            } catch (error) {
                report.check(suite.name, false, describeError(error))
            }
        }
    } finally {
        arena.destroy()
    }
}

const runSuites = async (player: Player, suites: readonly SelfTestSuite[]): Promise<void> => {
    const report = new SelfTestReport((message) => player.sendMessage(message))
    running = true
    try {
        report.info('self-test', 'stay here and do not touch the hotbar until the summary; a glass box appears above you and is removed')
        await runInArena(player, report, suites)
    } catch (error) {
        report.check('self-test', false, describeError(error))
    } finally {
        running = false
    }
    report.publish()
    player.sendMessage(`Checks for your own hands: /scriptevent ${SELF_TEST_EVENT_ID} ${KIT}`)
}

export const handleDebugScriptEvent = ({ id, message, sourceEntity }: ScriptEventCommandMessageAfterEvent): void => {
    if (id !== SELF_TEST_EVENT_ID) return
    const player = sourceEntity instanceof Player ? sourceEntity : world.getAllPlayers()[0]
    if (!player) return
    if (running) {
        player.sendMessage('A self-test is already running')
        return
    }
    if (message === KIT) {
        giveKit(player, new SelfTestReport((line) => player.sendMessage(line)))
        return
    }

    if (message === PICTURES) {
        givePictures(player)
        return
    }

    if (message === CHICKS) {
        giveChickPictures(player)
        return
    }

    if (message === ASLEEP) {
        giveAsleepPictures(player)
        return
    }

    if (message === ASLEEP_CHICKS) {
        giveAsleepChickPictures(player)
        return
    }

    if (message === RESET) {
        resetBook(player)
        player.sendMessage('The guide book is back to the start')
        return
    }

    const suites = message === ALL ? SUITES : SUITES_BY_NAME.filter(({ name }) => name === message)
    if (suites.length === 0) {
        player.sendMessage(`Use ${ALL}, ${KIT}, ${PICTURES}, ${CHICKS}, ${ASLEEP}, ${ASLEEP_CHICKS}, ${RESET} or one suite: ${SUITES_BY_NAME.map(({ name }) => name).join(', ')}`)
        return
    }
    void runSuites(player, suites)
}

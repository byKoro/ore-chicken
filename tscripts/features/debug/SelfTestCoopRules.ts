import { upgradeId } from '../../shared/identifiers'
import { COOP_TIMES, coopRate, decodeCoopState, drawEgg, drawStay, encodeCoopState, laidEggs, layUntil, workedSince, type CoopState } from '../coop'
import { effectsOf } from '../upgrades'
import type { SelfTestContext } from './types'

const HOUR = 72000
const least = (): number => 0
const most = (): number => 1

export const checkRules = ({ report }: SelfTestContext): void => {
    const secondsWith = (...levels: readonly number[]): string => {
        const rate = coopRate(effectsOf(levels.map((level) => upgradeId('speed', level))).speed)
        return [least, most].map((random) => Math.round((drawEgg(random) / rate / 20) * 10) / 10).join('-')
    }
    const seconds = [secondsWith(), secondsWith(1), secondsWith(2), secondsWith(3), secondsWith(3, 3), secondsWith(3, 3, 3)].join(' ')
    report.check('coop: 40 to 60 s for an egg, 20 to 30 with one speed III, 10 to 15 with two, 4 to 6 with three', seconds === '40-60 33.3-50 26.7-40 20-30 10-15 4-6', seconds)
    const stay = [least, most].map((random) => drawStay(random) / 20).join('-')
    report.check('coop: a chicken stays 2 to 4 minutes inside', stay === '120-240', stay)

    const state = (at: number, rate = 1): CoopState => ({ slots: [], at, rate })
    const worked = [workedSince(state(0, 2), 100, false), workedSince(state(0), HOUR, false), workedSince(state(0), HOUR, true), workedSince(state(0), 100 * HOUR, true)]
    report.check('coop: work since the last look, less when away without the simulator, at most 2 h', worked.join() === [200, HOUR * COOP_TIMES.awayShare, HOUR, 2 * HOUR].join(), worked.join())
    const laid = [layUntil(-2000, 100, least), layUntil(-2000, 2, least), layUntil(5, 9, least), layUntil(0, 0, least)].map(({ cycles, eggIn }) => `${cycles}/${eggIn}`)
    report.check('coop: whole eggs only, never past the room', laid.join() === '3/400,2/0,0/5,0/0', laid.join())
    const extra = [laidEggs(6, 150, least), laidEggs(6, 150, () => 0.99), laidEggs(1, 0, least)]
    report.check('coop: one egg each time, production adds to it', extra.join() === '18,12,1', extra.join())

    const saved: CoopState = { slots: [{ kind: 'stone', eggIn: 12, leaveAt: 50 }, { kind: 'coal', leaveAt: 60, grownAt: 90 }], at: 5, rate: 2 }
    const read = encodeCoopState(decodeCoopState(encodeCoopState(saved), 2))
    const old = decodeCoopState('{"v":1,"b":300,"s":[{"d":500,"k":"oc:stone_chicken|1"}]}', 2)
    report.check('coop: its data is read back the same, and data of the old rules starts anew', read === encodeCoopState(saved) && old.slots.length === 2 && old.slots.every(({ kind }) => kind === undefined), read)
}

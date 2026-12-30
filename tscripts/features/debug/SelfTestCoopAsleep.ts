import { ItemStack, WeatherType, world, type Block } from '@minecraft/server'
import { asleepChickenId, asleepChickId, nestChickenId, nestChickId, upgradeId } from '../../shared/identifiers'
import { COOP } from '../coop'
import { fill, reset, type CoopContext } from './SelfTestCoopContext'
import { clearSky, NIGHT, NOON, SKY_NOTICED_TICKS } from './SelfTestCoopDay'
import { house, placeCoop, settle, slotType } from './SelfTestCoopRig'
import { waitFor } from './SelfTestHatcherRig'

const RAIN_TICKS = 4000
const KIND = 'stone'

const AWAKE = [nestChickenId(KIND), nestChickId(KIND)].join()
const ASLEEP = [asleepChickenId(KIND), asleepChickId(KIND)].join()
const ONLY_CHICK_ASLEEP = [nestChickenId(KIND), asleepChickId(KIND)].join()

const picturesOf = (block: Block): string => COOP.slots.nests.map((slot) => slotType(block, slot)).join()

const familyIn = async (block: Block): Promise<void> => {
    house(block, 0, { kind: KIND, name: 'Adult' })
    house(block, 1, { kind: KIND, name: 'Chick', baby: true })
    await settle(block, 0, 1)
}

export const checkAsleep = async (context: CoopContext): Promise<void> => {
    const { report, room, arena } = context
    const { dimension } = arena
    await reset(context)
    await clearSky(context)
    const plain = placeCoop(room.block(1, 3))
    const simulated = placeCoop(room.block(3, 3))
    fill(simulated, COOP.slots.upgrades[0], new ItemStack(upgradeId('simulator')))
    await familyIn(plain)
    await familyIn(simulated)

    const expectPictures = async (moment: string, inPlain: string, inSimulated: string): Promise<void> => {
        const ticks = await waitFor(() => picturesOf(plain) === inPlain && picturesOf(simulated) === inSimulated, SKY_NOTICED_TICKS)
        report.check(
            `coop: ${moment} the pictures are right, with and without the simulator`,
            picturesOf(plain) === inPlain && picturesOf(simulated) === inSimulated,
            `${ticks} ticks; plain ${picturesOf(plain)}; simulator ${picturesOf(simulated)}`,
        )
    }

    try {
        await expectPictures('by day', AWAKE, AWAKE)
        world.setTimeOfDay(NIGHT)
        await expectPictures('at night', ASLEEP, ONLY_CHICK_ASLEEP)
        world.setTimeOfDay(NOON)
        await expectPictures('after daybreak', AWAKE, AWAKE)
        dimension.setWeather(WeatherType.Rain, RAIN_TICKS)
        await expectPictures('in the rain', ASLEEP, ONLY_CHICK_ASLEEP)
        fill(simulated, COOP.slots.upgrades[0], new ItemStack(upgradeId('speed', 1)))
        await expectPictures('in the rain without the simulator', ASLEEP, ASLEEP)
        dimension.setWeather(WeatherType.Clear)
        await expectPictures('after the rain', AWAKE, AWAKE)
    } finally {
        await clearSky(context)
    }
}

import type { ChickenKind, OreChicken } from '../chickens'
import type { BookFacts } from './types'

export const inTreeOrder = ({ chickens }: BookFacts): readonly OreChicken[] => [...chickens].sort((a, b) => a.lineage - b.lineage)

export const parentsOf = ({ chickens, recipes }: BookFacts, kind: ChickenKind): readonly ChickenKind[] => {
    const cross = recipes.find(({ result }) => result === kind)
    if (cross) return cross.parents
    const source = chickens.find((chicken) => chicken.kind === kind)?.conversion?.source
    return chickens.filter((chicken) => source?.endsWith(`:${chicken.kind}_chicken`)).map((chicken) => chicken.kind)
}

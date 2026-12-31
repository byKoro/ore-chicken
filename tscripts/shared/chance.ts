export const successes = (tries: number, percent: number, random: () => number): number => {
    const chance = (percent % 100) / 100
    let count = tries * Math.floor(percent / 100)
    for (let attempt = 0; chance > 0 && attempt < tries; attempt++) if (random() < chance) count++
    return count
}

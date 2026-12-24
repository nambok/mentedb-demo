export const NUM = new Intl.NumberFormat('en-US')
export const count = (n: number, one: string, many: string) => `${NUM.format(n)} ${n === 1 ? one : many}`

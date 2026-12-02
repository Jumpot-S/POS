export function ean13(first12: string) {
  const sum = [...first12].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0)
  return first12 + ((10 - (sum % 10)) % 10)
}
/** รหัสภายในร้าน ขึ้นต้นด้วย 2 */
export const randomInternalCode = () =>
  ean13('2' + Array.from({ length: 11 }, () => Math.floor(Math.random() * 10)).join(''))

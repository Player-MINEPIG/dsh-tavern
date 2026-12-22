// LinkeDOM decodes its static HTML and XML entity tables during initialization.
// Inject only into the DOM bundle. QuickJS has no browser atob or Node Buffer.
export function atob(input) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
  let result = '', bits = 0, value = 0
  for (const char of input) {
    if (char === '=') break
    const digit = alphabet.indexOf(char)
    if (digit < 0) throw new Error('Invalid base64 entity table')
    value = (value << 6) | digit
    bits += 6
    if (bits >= 8) {
      bits -= 8
      result += String.fromCharCode((value >>> bits) & 255)
    }
  }
  return result
}

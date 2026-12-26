// States with their GST codes, and the check on a GSTIN.
export const HOME_STATE = 'Tamil Nadu'
const CODES: Record<string, string> = {
  '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh', '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
  '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur', '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
  '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat', '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
  '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': HOME_STATE, '34': 'Puducherry', '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
}
export const STATES = Object.values(CODES).sort()
/** "Kerala (32)", as printed on an invoice. */
export const placeName = (state: string) => { const c = Object.keys(CODES).find((k) => CODES[k] === state); return c ? state + ' (' + c + ')' : state }

const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ'
/** The last character of a GSTIN is worked out from the others, so a typing mistake shows. */
export function gstinOk(s: string): boolean {
  if (!/^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(s)) return false
  let sum = 0
  for (let i = 0; i < 14; i++) { const v = CHARS.indexOf(s[i]) * (i % 2 ? 2 : 1); sum += Math.floor(v / 36) + v % 36 }
  return CHARS[(36 - sum % 36) % 36] === s[14]
}
/** The state a GSTIN is registered in. */
export const stateOf = (gstin: string): string => CODES[gstin.slice(0, 2)] || ''

import { randomBytes } from "node:crypto"

/**
 * No 0/1/I/L/O/U: these secrets get read aloud, written on paper and retyped,
 * so a character that can be mistaken for another is a support problem.
 */
export const READABLE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"

/**
 * A dash-grouped random string over the readable alphabet.
 *
 * Shared by invite codes and temporary passwords: both are handed from one
 * person to another rather than typed from a password manager, and both need
 * the draw to be uniform.
 */
export function generateReadableSecret(groupCount: number, groupLength: number): string {
  const total = groupCount * groupLength
  const picked: string[] = []
  // Reject bytes past the last whole multiple of the alphabet, so every symbol
  // stays equally likely rather than the first few being slightly favoured.
  const ceiling = Math.floor(256 / READABLE_ALPHABET.length) * READABLE_ALPHABET.length

  while (picked.length < total) {
    for (const byte of randomBytes(total * 2)) {
      if (picked.length >= total) break
      if (byte >= ceiling) continue
      picked.push(READABLE_ALPHABET[byte % READABLE_ALPHABET.length])
    }
  }

  const groups: string[] = []
  for (let i = 0; i < groupCount; i += 1) {
    groups.push(picked.slice(i * groupLength, (i + 1) * groupLength).join(""))
  }
  return groups.join("-")
}

/** 16 characters over a 30-symbol alphabet — about 78 bits. */
export function generateTemporaryPassword(): string {
  return generateReadableSecret(4, 4)
}

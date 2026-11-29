import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto'

const magic = Buffer.from('WATFLOWBKP1')
const ivLength = 12
const tagLength = 16

export function backupKeyFromHex(value) {
  if (typeof value !== 'string' || !/^[a-fA-F0-9]{64}$/.test(value)) {
    throw new Error('Set BACKUP_ENCRYPTION_KEY to 64 hexadecimal characters (32 random bytes).')
  }
  return Buffer.from(value, 'hex')
}

export function encryptBackup(plaintext, key) {
  const iv = randomBytes(ivLength)
  const cipher = createCipheriv('aes-256-gcm', key, iv)
  const ciphertext = Buffer.concat([cipher.update(plaintext), cipher.final()])
  return Buffer.concat([magic, iv, cipher.getAuthTag(), ciphertext])
}

export function decryptBackup(envelope, key) {
  const headerLength = magic.length + ivLength + tagLength
  if (envelope.length < headerLength || !envelope.subarray(0, magic.length).equals(magic)) {
    throw new Error('Backup file has an unknown or incomplete WatFlow backup format.')
  }
  const ivStart = magic.length
  const tagStart = ivStart + ivLength
  const decipher = createDecipheriv('aes-256-gcm', key, envelope.subarray(ivStart, tagStart))
  decipher.setAuthTag(envelope.subarray(tagStart, headerLength))
  return Buffer.concat([decipher.update(envelope.subarray(headerLength)), decipher.final()])
}

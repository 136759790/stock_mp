const CODE128_PATTERNS = [
  '212222', '222122', '222221', '121223', '121322', '131222', '122213', '122312', '132212',
  '221213', '221312', '231212', '112232', '122132', '122231', '113222', '123122', '123221',
  '223211', '221132', '221231', '213212', '223112', '312131', '311222', '321122', '321221',
  '312212', '322112', '322211', '212123', '212321', '232121', '111323', '131123', '131321',
  '112313', '132113', '132311', '211313', '231113', '231311', '112133', '112331', '132131',
  '113123', '113321', '133121', '313121', '211331', '231131', '213113', '213311', '213131',
  '311123', '311321', '331121', '312113', '312311', '332111', '314111', '221411', '431111',
  '111224', '111422', '121124', '121421', '141122', '141221', '112214', '112412', '122114',
  '122411', '142112', '142211', '241211', '221114', '413111', '241112', '134111', '111242',
  '121142', '121241', '114212', '124112', '124211', '411212', '421112', '421211', '212141',
  '214121', '412121', '111143', '111341', '131141', '114113', '114311', '411113', '411311',
  '113141', '114131', '311141', '411131', '211412', '211214', '211232', '2331112',
]

export function stockDocumentBarcodePayload(documentCode: string): string {
  const match = /^([RC])([a-f0-9]{30})$/i.exec(documentCode)
  if (!match) {
    throw new Error('单据码无效，无法生成条形码')
  }

  const decimalDigits = [0]
  for (const character of match[2].toLowerCase()) {
    let carry = Number.parseInt(character, 16)
    for (let index = 0; index < decimalDigits.length; index += 1) {
      const value = decimalDigits[index] * 16 + carry
      decimalDigits[index] = value % 10
      carry = Math.floor(value / 10)
    }
    while (carry > 0) {
      decimalDigits.push(carry % 10)
      carry = Math.floor(carry / 10)
    }
  }

  const decimalCode = decimalDigits.reverse().join('').padStart(37, '0')
  return `${match[1].toUpperCase() === 'R' ? '8' : '9'}${decimalCode}`
}

export function encodeCode128(value: string): string[] {
  if (!value) {
    throw new Error('商品条码为空，无法生成条码图片')
  }

  const characterCodes = Array.from(value, (character) => character.charCodeAt(0))
  if (characterCodes.some((code) => code < 32 || code > 127)) {
    throw new Error('Code 128 条码仅支持 ASCII 字符')
  }

  const codewords = /^\d{2,}$/.test(value) ? [105] : [104]
  if (codewords[0] === 105) {
    const pairedLength = value.length - (value.length % 2)
    for (let index = 0; index < pairedLength; index += 2) {
      codewords.push(Number(value.slice(index, index + 2)))
    }
    if (pairedLength < value.length) {
      codewords.push(100, characterCodes[pairedLength] - 32)
    }
  } else {
    codewords.push(...characterCodes.map((code) => code - 32))
  }

  const checksum =
    codewords[0] +
    codewords.slice(1).reduce((total, codeword, index) => total + codeword * (index + 1), 0)
  const patternIndexes = [...codewords, checksum % 103, 106]

  return patternIndexes.map((index) => {
    const pattern = CODE128_PATTERNS[index]
    if (!pattern) {
      throw new Error('Code 128 条码编码失败')
    }
    return pattern
  })
}

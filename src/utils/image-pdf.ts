const MM_PER_INCH = 25.4
const PDF_POINTS_PER_INCH = 72

export function createImagePdf(
  image: Uint8Array,
  pageSize: { widthMm: number; heightMm: number },
): ArrayBuffer {
  if (!Number.isFinite(pageSize.widthMm) || pageSize.widthMm <= 0) {
    throw new Error('PDF 页面宽度无效')
  }
  if (!Number.isFinite(pageSize.heightMm) || pageSize.heightMm <= 0) {
    throw new Error('PDF 页面高度无效')
  }

  const pageWidth = (pageSize.widthMm / MM_PER_INCH) * PDF_POINTS_PER_INCH
  const pageHeight = (pageSize.heightMm / MM_PER_INCH) * PDF_POINTS_PER_INCH
  const { width, height } = readJpegDimensions(image)
  const pageContent = ascii(
    `q\n${pageWidth.toFixed(2)} 0 0 ${pageHeight.toFixed(2)} 0 0 cm\n/Im0 Do\nQ`,
  )
  const objectBodies: Uint8Array[] = [
    ascii('<< /Type /Catalog /Pages 2 0 R >>'),
    ascii('<< /Type /Pages /Kids [3 0 R] /Count 1 >>'),
    ascii(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth.toFixed(2)} ${pageHeight.toFixed(2)}] ` +
        `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>`,
    ),
    stream(
      `<< /Type /XObject /Subtype /Image /Width ${width} /Height ${height} ` +
        `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${image.length} >>`,
      image,
    ),
    stream(`<< /Length ${pageContent.length} >>`, pageContent),
  ]

  const parts: Uint8Array[] = [ascii('%PDF-1.4\n')]
  const offsets = [0]
  let length = parts[0].length
  for (let index = 0; index < objectBodies.length; index += 1) {
    offsets.push(length)
    const object = concat([
      ascii(`${index + 1} 0 obj\n`),
      objectBodies[index],
      ascii('\nendobj\n'),
    ])
    parts.push(object)
    length += object.length
  }

  const xrefOffset = length
  const xref = [
    `xref\n0 ${objectBodies.length + 1}\n`,
    '0000000000 65535 f \n',
    ...offsets.slice(1).map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`),
  ].join('')
  parts.push(
    ascii(
      `${xref}trailer\n<< /Size ${objectBodies.length + 1} /Root 1 0 R >>\n` +
        `startxref\n${xrefOffset}\n%%EOF`,
    ),
  )

  return toArrayBuffer(concat(parts))
}

function stream(dictionary: string, data: Uint8Array) {
  return concat([
    ascii(`${dictionary}\nstream\n`),
    data,
    ascii('\nendstream'),
  ])
}

function readJpegDimensions(data: Uint8Array) {
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8) {
    throw new Error('PDF 页面图像不是有效的 JPEG')
  }
  let offset = 2
  while (offset + 8 < data.length) {
    if (data[offset] !== 0xff) {
      offset += 1
      continue
    }
    const marker = data[offset + 1]
    offset += 2
    if (marker === 0xd9 || marker === 0xda) break
    const segmentLength = (data[offset] << 8) | data[offset + 1]
    if (
      [0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]
        .includes(marker)
    ) {
      return {
        height: (data[offset + 3] << 8) | data[offset + 4],
        width: (data[offset + 5] << 8) | data[offset + 6],
      }
    }
    offset += segmentLength
  }
  throw new Error('无法读取 PDF 页面图像尺寸')
}

function ascii(value: string) {
  const bytes = new Uint8Array(value.length)
  for (let index = 0; index < value.length; index += 1) {
    bytes[index] = value.charCodeAt(index)
  }
  return bytes
}

function concat(parts: Uint8Array[]) {
  const length = parts.reduce((total, part) => total + part.length, 0)
  const result = new Uint8Array(length)
  let offset = 0
  for (const part of parts) {
    result.set(part, offset)
    offset += part.length
  }
  return result
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(
    bytes.byteOffset,
    bytes.byteOffset + bytes.byteLength,
  ) as ArrayBuffer
}

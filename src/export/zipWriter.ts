export interface ZipEntry {
  name: string;
  data: Uint8Array;
}

const CRC32_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let bit = 0; bit < 8; bit++) {
    c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  }
  CRC32_TABLE[i] = c >>> 0;
}

const UTF8_ENCODER = new TextEncoder();

const LOCAL_FILE_HEADER_SIGNATURE = 0x04034b50;
const CENTRAL_DIR_HEADER_SIGNATURE = 0x02014b50;
const END_OF_CENTRAL_DIR_SIGNATURE = 0x06054b50;
const VERSION_NEEDED = 20;
const UTF8_FILENAME_FLAG = 0x0800;
const STORE_COMPRESSION_METHOD = 0;

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc = CRC32_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function getDosTimestamp(date: Date): { dosTime: number; dosDate: number } {
  const year = Math.max(1980, date.getFullYear());
  const month = date.getMonth() + 1;
  const day = date.getDate();
  const hours = date.getHours();
  const minutes = date.getMinutes();
  const seconds = Math.floor(date.getSeconds() / 2);

  const dosTime = ((hours & 0x1f) << 11) | ((minutes & 0x3f) << 5) | (seconds & 0x1f);
  const dosDate = (((year - 1980) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f);
  return { dosTime, dosDate };
}

interface PreparedEntry {
  nameBytes: Uint8Array;
  data: Uint8Array;
  checksum: number;
  localHeaderOffset: number;
}

/**
 * Builds an uncompressed (store-mode) ZIP archive with UTF-8 filenames and IEEE 802.3 CRC32 checksums.
 */
export function createZip(entries: ZipEntry[]): Uint8Array {
  if (entries.length > 0xffff) {
    throw new RangeError('Standard ZIP archive supports at most 65,535 entries.');
  }

  const { dosTime, dosDate } = getDosTimestamp(new Date());
  const prepared: PreparedEntry[] = [];

  let localSectionSize = 0;
  let centralDirSize = 0;

  for (const entry of entries) {
    const nameBytes = UTF8_ENCODER.encode(entry.name);
    const data = entry.data;
    const checksum = crc32(data);

    prepared.push({
      nameBytes,
      data,
      checksum,
      localHeaderOffset: localSectionSize,
    });

    localSectionSize += 30 + nameBytes.length + data.length;
    centralDirSize += 46 + nameBytes.length;
  }

  const totalSize = localSectionSize + centralDirSize + 22;
  const output = new Uint8Array(totalSize);
  const view = new DataView(output.buffer);

  let offset = 0;

  // Write local file headers and raw uncompressed payloads.
  for (const item of prepared) {
    view.setUint32(offset, LOCAL_FILE_HEADER_SIGNATURE, true);
    view.setUint16(offset + 4, VERSION_NEEDED, true);
    view.setUint16(offset + 6, UTF8_FILENAME_FLAG, true);
    view.setUint16(offset + 8, STORE_COMPRESSION_METHOD, true);
    view.setUint16(offset + 10, dosTime, true);
    view.setUint16(offset + 12, dosDate, true);
    view.setUint32(offset + 14, item.checksum, true);
    view.setUint32(offset + 18, item.data.length, true);
    view.setUint32(offset + 22, item.data.length, true);
    view.setUint16(offset + 26, item.nameBytes.length, true);
    view.setUint16(offset + 28, 0, true);
    offset += 30;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;

    output.set(item.data, offset);
    offset += item.data.length;
  }

  const centralDirOffset = offset;

  // Write central directory headers referencing each local header offset.
  for (const item of prepared) {
    view.setUint32(offset, CENTRAL_DIR_HEADER_SIGNATURE, true);
    view.setUint16(offset + 4, VERSION_NEEDED, true);
    view.setUint16(offset + 6, VERSION_NEEDED, true);
    view.setUint16(offset + 8, UTF8_FILENAME_FLAG, true);
    view.setUint16(offset + 10, STORE_COMPRESSION_METHOD, true);
    view.setUint16(offset + 12, dosTime, true);
    view.setUint16(offset + 14, dosDate, true);
    view.setUint32(offset + 16, item.checksum, true);
    view.setUint32(offset + 20, item.data.length, true);
    view.setUint32(offset + 24, item.data.length, true);
    view.setUint16(offset + 28, item.nameBytes.length, true);
    view.setUint16(offset + 30, 0, true);
    view.setUint16(offset + 32, 0, true);
    view.setUint16(offset + 34, 0, true);
    view.setUint16(offset + 36, 0, true);
    view.setUint32(offset + 38, 0, true);
    view.setUint32(offset + 42, item.localHeaderOffset, true);
    offset += 46;

    output.set(item.nameBytes, offset);
    offset += item.nameBytes.length;
  }

  // Write end-of-central-directory record.
  view.setUint32(offset, END_OF_CENTRAL_DIR_SIGNATURE, true);
  view.setUint16(offset + 4, 0, true);
  view.setUint16(offset + 6, 0, true);
  view.setUint16(offset + 8, prepared.length, true);
  view.setUint16(offset + 10, prepared.length, true);
  view.setUint32(offset + 12, centralDirSize, true);
  view.setUint32(offset + 16, centralDirOffset, true);
  view.setUint16(offset + 20, 0, true);

  return output;
}

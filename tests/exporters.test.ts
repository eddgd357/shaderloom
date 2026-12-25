import { describe, expect, it } from 'vitest';
import { compileGraph } from '@/core/compiler/glslCompiler';
import { getPresetById } from '@/core/presets';
import { sanitizeFilename } from '@/export/exportManager';
import { generateStandaloneHtml } from '@/export/htmlExporter';
import { crc32, createZip } from '@/export/zipWriter';

const UTF8_ENCODER = new TextEncoder();
const UTF8_DECODER = new TextDecoder();

function readUint32LE(buf: Uint8Array, offset: number): number {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint32(offset, true);
}

function readUint16LE(buf: Uint8Array, offset: number): number {
  return new DataView(buf.buffer, buf.byteOffset, buf.byteLength).getUint16(offset, true);
}

function parseZip(zip: Uint8Array) {
  // Locate EOCD at end (no zip comment emitted by createZip).
  const eocdOffset = zip.length - 22;
  const eocdSig = readUint32LE(zip, eocdOffset);
  const diskEntries = readUint16LE(zip, eocdOffset + 8);
  const totalEntries = readUint16LE(zip, eocdOffset + 10);
  const centralDirSize = readUint32LE(zip, eocdOffset + 12);
  const centralDirOffset = readUint32LE(zip, eocdOffset + 16);

  const centralHeaders: Array<{
    signature: number;
    flags: number;
    method: number;
    crc: number;
    compSize: number;
    uncompSize: number;
    name: string;
    localHeaderOffset: number;
  }> = [];

  let cursor = centralDirOffset;
  for (let i = 0; i < totalEntries; i++) {
    const signature = readUint32LE(zip, cursor);
    const flags = readUint16LE(zip, cursor + 8);
    const method = readUint16LE(zip, cursor + 10);
    const crc = readUint32LE(zip, cursor + 16);
    const compSize = readUint32LE(zip, cursor + 20);
    const uncompSize = readUint32LE(zip, cursor + 24);
    const nameLen = readUint16LE(zip, cursor + 28);
    const extraLen = readUint16LE(zip, cursor + 30);
    const commentLen = readUint16LE(zip, cursor + 32);
    const localHeaderOffset = readUint32LE(zip, cursor + 42);
    const name = UTF8_DECODER.decode(zip.slice(cursor + 46, cursor + 46 + nameLen));
    centralHeaders.push({
      signature,
      flags,
      method,
      crc,
      compSize,
      uncompSize,
      name,
      localHeaderOffset,
    });
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  return {
    eocdSig,
    diskEntries,
    totalEntries,
    centralDirSize,
    centralDirOffset,
    centralEndCursor: cursor,
    centralHeaders,
  };
}

describe('crc32', () => {
  it('matches standard IEEE 802.3 test vectors', () => {
    expect(crc32(new Uint8Array(0))).toBe(0x00000000);
    expect(crc32(UTF8_ENCODER.encode('123456789'))).toBe(0xcbf43926);
  });
});

describe('createZip', () => {
  it('creates a valid empty ZIP containing only an EOCD record', () => {
    const zip = createZip([]);
    expect(zip.length).toBe(22);
    const parsed = parseZip(zip);
    expect(parsed.eocdSig).toBe(0x06054b50); // PK\x05\x06
    expect(parsed.totalEntries).toBe(0);
    expect(parsed.centralDirSize).toBe(0);
    expect(parsed.centralDirOffset).toBe(0);
  });

  it('writes valid PK signatures, UTF-8 flag, matching CRCs, and exact offsets for multiple files', () => {
    const entries = [
      { name: 'manifest.json', data: UTF8_ENCODER.encode('{"ok":true}') },
      { name: 'shaders/aurora-极光✨.glsl', data: UTF8_ENCODER.encode('#version 300 es\nvoid main(){}') },
      { name: 'empty.bin', data: new Uint8Array(0) },
      { name: 'raw.bin', data: new Uint8Array([0, 1, 2, 253, 254, 255]) },
    ];

    const zip = createZip(entries);
    const parsed = parseZip(zip);

    expect(parsed.eocdSig).toBe(0x06054b50); // PK\x05\x06
    expect(parsed.diskEntries).toBe(entries.length);
    expect(parsed.totalEntries).toBe(entries.length);
    expect(parsed.centralEndCursor).toBe(zip.length - 22);
    expect(parsed.centralEndCursor - parsed.centralDirOffset).toBe(parsed.centralDirSize);

    for (let i = 0; i < entries.length; i++) {
      const expected = entries[i];
      const expectedCrc = crc32(expected.data);
      const ch = parsed.centralHeaders[i];

      expect(ch.signature).toBe(0x02014b50); // PK\x01\x02
      expect(ch.flags & 0x0800).toBe(0x0800); // UTF-8 filename flag
      expect(ch.method).toBe(0); // Store (uncompressed)
      expect(ch.crc).toBe(expectedCrc);
      expect(ch.compSize).toBe(expected.data.length);
      expect(ch.uncompSize).toBe(expected.data.length);
      expect(ch.name).toBe(expected.name);

      const lhOff = ch.localHeaderOffset;
      expect(readUint32LE(zip, lhOff)).toBe(0x04034b50); // PK\x03\x04
      expect(readUint16LE(zip, lhOff + 6) & 0x0800).toBe(0x0800);
      expect(readUint16LE(zip, lhOff + 8)).toBe(0);
      expect(readUint32LE(zip, lhOff + 14)).toBe(expectedCrc);
      expect(readUint32LE(zip, lhOff + 18)).toBe(expected.data.length);
      expect(readUint32LE(zip, lhOff + 22)).toBe(expected.data.length);
      const lhNameLen = readUint16LE(zip, lhOff + 26);
      const lhName = UTF8_DECODER.decode(zip.slice(lhOff + 30, lhOff + 30 + lhNameLen));
      expect(lhName).toBe(expected.name);
      const payloadStart = lhOff + 30 + lhNameLen;
      expect(zip.slice(payloadStart, payloadStart + expected.data.length)).toEqual(expected.data);
    }
  });
});

describe('generateStandaloneHtml', () => {
  it('generates a complete offline viewer with valid inline JavaScript syntax', () => {
    const preset = getPresetById('obsidian-basalt-pbr')!;
    const compiled = compileGraph(preset.graph, 'webgl2');
    expect(compiled.ok).toBe(true);

    const html = generateStandaloneHtml(compiled, preset.name);
    expect(html).toContain('<!DOCTYPE html>');
    expect(html).toContain('<canvas id="gl-canvas"></canvas>');
    expect(html).toContain('<title>Obsidian Basalt PBR</title>');
    expect(html).not.toMatch(/<(?:script|link)\b[^>]+(?:src|href)\s*=\s*["']https?:/i);

    const scriptOpens = html.match(/<script\b[^>]*>/gi) ?? [];
    const scriptCloses = html.match(/<\/script>/gi) ?? [];
    expect(scriptOpens).toHaveLength(1);
    expect(scriptCloses).toHaveLength(1);

    const start = html.indexOf('<script>') + '<script>'.length;
    const end = html.indexOf('</script>');
    const scriptBody = html.slice(start, end);
    expect(() => new Function(scriptBody)).not.toThrow();
    expect(scriptBody).toContain('const SHADER_DATA =');
    expect(scriptBody).toContain(`"displayPassIndex":${compiled.passes[compiled.passes.length - 1].index}`);
  });

  it('escapes HTML entities and neutralizes </script> injection and line separators', () => {
    const preset = getPresetById('bioluminescent-voronoi')!;
    const compiled = compileGraph(preset.graph, 'webgl2');
    const hostileTitle = '</script><img src=x onerror="alert(\'xss\')"> & "\u2028\u2029"';

    const html = generateStandaloneHtml(compiled, hostileTitle);
    expect(html).not.toContain('<img src=x');
    expect(html).toContain('&lt;/script&gt;&lt;img src=x onerror=&quot;alert(&#39;xss&#39;)&quot;&gt; &amp;');
    expect(html.match(/<\/script>/gi)).toHaveLength(1);

    const start = html.indexOf('<script>') + '<script>'.length;
    const end = html.indexOf('</script>');
    const scriptBody = html.slice(start, end);
    expect(scriptBody).toContain('\\u003c/script>');
    expect(scriptBody).toContain('\\u2028');
    expect(scriptBody).toContain('\\u2029');
    expect(() => new Function(scriptBody)).not.toThrow();

    // Blank title falls back cleanly.
    const blankHtml = generateStandaloneHtml(compiled, '   ');
    expect(blankHtml).toContain('<title>ShaderLoom Export</title>');
  });
});

describe('sanitizeFilename', () => {
  it('normalizes whitespace, strips unsafe characters, trims edge punctuation, and falls back', () => {
    expect(sanitizeFilename('  My Cool   Shader!  ')).toBe('My-Cool-Shader');
    expect(sanitizeFilename('a<b>c:d"e/f\\g|h?i*j')).toBe('abcdefghij');
    expect(sanitizeFilename('---.._hello_world_..---')).toBe('hello_world');
    expect(sanitizeFilename('v1.2_final-build')).toBe('v1.2_final-build');
    expect(sanitizeFilename('   ***   ')).toBe('shaderloom-export');
    expect(sanitizeFilename('')).toBe('shaderloom-export');
  });
});

import type { GraphEdge, GraphNode, NodeGroup, ShaderGraph } from './types';

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function utf8Encode(str: string): number[] {
  const bytes: number[] = [];
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i);
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1);
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = 0x10000 + ((code - 0xd800) << 10) + (next - 0xdc00);
        i++;
      }
    }
    if (code <= 0x7f) {
      bytes.push(code);
    } else if (code <= 0x7ff) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code <= 0xffff) {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f)
      );
    }
  }
  return bytes;
}

function utf8Decode(bytes: number[]): string | null {
  let out = '';
  let i = 0;
  while (i < bytes.length) {
    const b0 = bytes[i++];
    if (b0 < 0x80) {
      out += String.fromCharCode(b0);
    } else if ((b0 & 0xe0) === 0xc0) {
      if (i >= bytes.length) return null;
      const b1 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80) return null;
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f));
    } else if ((b0 & 0xf0) === 0xe0) {
      if (i + 1 >= bytes.length) return null;
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      if ((b1 & 0xc0) !== 0x80 || (b2 & 0xc0) !== 0x80) return null;
      out += String.fromCharCode(
        ((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f)
      );
    } else if ((b0 & 0xf8) === 0xf0) {
      if (i + 2 >= bytes.length) return null;
      const b1 = bytes[i++];
      const b2 = bytes[i++];
      const b3 = bytes[i++];
      if (
        (b1 & 0xc0) !== 0x80 ||
        (b2 & 0xc0) !== 0x80 ||
        (b3 & 0xc0) !== 0x80
      ) {
        return null;
      }
      const code =
        ((b0 & 0x07) << 18) |
        ((b1 & 0x3f) << 12) |
        ((b2 & 0x3f) << 6) |
        (b3 & 0x3f);
      const offset = code - 0x10000;
      out += String.fromCharCode(
        0xd800 + (offset >> 10),
        0xdc00 + (offset & 0x3ff)
      );
    } else {
      return null;
    }
  }
  return out;
}

function bytesToBase64Url(bytes: number[]): string {
  let result = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    result += BASE64_ALPHABET[(triplet >> 18) & 63];
    result += BASE64_ALPHABET[(triplet >> 12) & 63];
    if (i + 1 < bytes.length) {
      result += BASE64_ALPHABET[(triplet >> 6) & 63];
    }
    if (i + 2 < bytes.length) {
      result += BASE64_ALPHABET[triplet & 63];
    }
  }
  return result.replace(/\+/g, '-').replace(/\//g, '_');
}

function base64UrlToBytes(input: string): number[] | null {
  const cleaned = input.replace(/-/g, '+').replace(/_/g, '/').replace(/=+$/, '');
  if (!/^[A-Za-z0-9+/]*$/.test(cleaned)) {
    return null;
  }
  const bytes: number[] = [];
  for (let i = 0; i < cleaned.length; i += 4) {
    const c0 = BASE64_ALPHABET.indexOf(cleaned[i]);
    const c1 = i + 1 < cleaned.length ? BASE64_ALPHABET.indexOf(cleaned[i + 1]) : -1;
    const c2 = i + 2 < cleaned.length ? BASE64_ALPHABET.indexOf(cleaned[i + 2]) : -1;
    const c3 = i + 3 < cleaned.length ? BASE64_ALPHABET.indexOf(cleaned[i + 3]) : -1;
    if (c0 < 0 || c1 < 0) {
      return null;
    }
    bytes.push((c0 << 2) | (c1 >> 4));
    if (c2 >= 0) {
      bytes.push(((c1 & 15) << 4) | (c2 >> 2));
      if (c3 >= 0) {
        bytes.push(((c2 & 3) << 6) | c3);
      }
    }
  }
  return bytes;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseNode(raw: unknown): GraphNode | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== 'string' || typeof raw.type !== 'string') return null;
  if (!isRecord(raw.position)) return null;
  if (
    typeof raw.position.x !== 'number' ||
    typeof raw.position.y !== 'number' ||
    !Number.isFinite(raw.position.x) ||
    !Number.isFinite(raw.position.y)
  ) {
    return null;
  }
  const params = isRecord(raw.params) ? { ...raw.params } : {};
  const node: GraphNode = {
    id: raw.id,
    type: raw.type,
    position: { x: raw.position.x, y: raw.position.y },
    params,
  };
  if (typeof raw.label === 'string') {
    node.label = raw.label;
  }
  return node;
}

function parseEdge(raw: unknown): GraphEdge | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.source !== 'string' ||
    typeof raw.sourcePort !== 'string' ||
    typeof raw.target !== 'string' ||
    typeof raw.targetPort !== 'string'
  ) {
    return null;
  }
  return {
    id: raw.id,
    source: raw.source,
    sourcePort: raw.sourcePort,
    target: raw.target,
    targetPort: raw.targetPort,
  };
}

function parseGroup(raw: unknown): NodeGroup | null {
  if (!isRecord(raw)) return null;
  if (
    typeof raw.id !== 'string' ||
    typeof raw.label !== 'string' ||
    typeof raw.color !== 'string'
  ) {
    return null;
  }
  if (
    typeof raw.x !== 'number' ||
    typeof raw.y !== 'number' ||
    typeof raw.width !== 'number' ||
    typeof raw.height !== 'number' ||
    !Number.isFinite(raw.x) ||
    !Number.isFinite(raw.y) ||
    !Number.isFinite(raw.width) ||
    !Number.isFinite(raw.height) ||
    raw.width < 0 ||
    raw.height < 0
  ) {
    return null;
  }
  return {
    id: raw.id,
    label: raw.label,
    color: raw.color,
    x: raw.x,
    y: raw.y,
    width: raw.width,
    height: raw.height,
  };
}

export function serializeGraph(graph: ShaderGraph): string {
  return JSON.stringify(graph, null, 2);
}

export function deserializeGraph(raw: string): ShaderGraph {
  const parsed: unknown = JSON.parse(raw);
  if (!isRecord(parsed)) {
    throw new Error('Shader graph payload must be an object.');
  }
  if (parsed.version !== 1 && parsed.version !== 2) {
    throw new Error(`Unsupported shader graph version: ${String(parsed.version)}`);
  }
  if (typeof parsed.id !== 'string' || typeof parsed.name !== 'string') {
    throw new Error('Shader graph requires string id and name fields.');
  }
  if (!Array.isArray(parsed.nodes) || !Array.isArray(parsed.edges)) {
    throw new Error('Shader graph requires nodes and edges arrays.');
  }

  const nodes: GraphNode[] = [];
  for (let i = 0; i < parsed.nodes.length; i++) {
    const node = parseNode(parsed.nodes[i]);
    if (!node) {
      throw new Error(`Invalid node entry at index ${i}.`);
    }
    nodes.push(node);
  }

  const edges: GraphEdge[] = [];
  for (let i = 0; i < parsed.edges.length; i++) {
    const edge = parseEdge(parsed.edges[i]);
    if (!edge) {
      throw new Error(`Invalid edge entry at index ${i}.`);
    }
    edges.push(edge);
  }

  let groups: NodeGroup[] | undefined;
  if (parsed.groups !== undefined) {
    if (!Array.isArray(parsed.groups)) {
      throw new Error('Shader graph groups field must be an array.');
    }
    groups = [];
    for (let i = 0; i < parsed.groups.length; i++) {
      const group = parseGroup(parsed.groups[i]);
      if (!group) {
        throw new Error(`Invalid group entry at index ${i}.`);
      }
      groups.push(group);
    }
  }

  const graph: ShaderGraph = {
    version: parsed.version,
    id: parsed.id,
    name: parsed.name,
    nodes,
    edges,
  };
  if (typeof parsed.description === 'string') {
    graph.description = parsed.description;
  }
  if (groups !== undefined) {
    graph.groups = groups;
  }
  return graph;
}

const HASH_PREFIX = 'sl=';

export function encodeGraphToHash(graph: ShaderGraph): string {
  const compact = JSON.stringify(graph);
  const encoded = bytesToBase64Url(utf8Encode(compact));
  return `${HASH_PREFIX}${encoded}`;
}

export function decodeGraphFromHash(hash: string): ShaderGraph | null {
  if (!hash) {
    return null;
  }
  const stripped = hash.startsWith('#') ? hash.slice(1) : hash;
  const payload = stripped.startsWith(HASH_PREFIX)
    ? stripped.slice(HASH_PREFIX.length)
    : stripped;
  if (!payload) {
    return null;
  }
  const bytes = base64UrlToBytes(payload);
  if (!bytes) {
    return null;
  }
  const decoded = utf8Decode(bytes);
  if (!decoded) {
    return null;
  }
  try {
    return deserializeGraph(decoded);
  } catch {
    return null;
  }
}

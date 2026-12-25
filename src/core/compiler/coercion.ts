import type { PortSpec, PortType } from '../types';

const NUMERIC_TYPES = new Set<PortType>(['float', 'vec2', 'vec3', 'vec4']);

/**
 * Formats a finite number as a GLSL-safe float literal with a decimal point.
 * Guards against `-0`, `NaN`, `Infinity`, and scientific notation.
 */
export function fmtFloat(n: number): string {
  if (!Number.isFinite(n)) {
    return '0.0';
  }
  const normalized = Object.is(n, -0) || Math.abs(n) < 1e-7 ? 0 : n;
  const clamped = Math.max(-1e9, Math.min(1e9, normalized));
  let s = clamped.toFixed(6);
  // Trim trailing zeros while preserving at least one digit after the decimal point.
  s = s.replace(/(\.\d*?[1-9])0+$/, '$1').replace(/\.0+$/, '.0');
  if (!s.includes('.')) {
    s += '.0';
  }
  return s === '-0.0' ? '0.0' : s;
}

export function fmtInt(n: number): string {
  if (!Number.isFinite(n)) {
    return '0';
  }
  return String(Math.round(n));
}

export function fmtVec2(x: number, y: number): string {
  return `vec2(${fmtFloat(x)}, ${fmtFloat(y)})`;
}

export function fmtVec3(x: number, y: number, z: number): string {
  return `vec3(${fmtFloat(x)}, ${fmtFloat(y)}, ${fmtFloat(z)})`;
}

export function fmtVec4(x: number, y: number, z: number, w: number): string {
  return `vec4(${fmtFloat(x)}, ${fmtFloat(y)}, ${fmtFloat(z)}, ${fmtFloat(w)})`;
}

export function canConnect(sourceType: PortType, targetType: PortType): boolean {
  if (sourceType === targetType) {
    return true;
  }
  return NUMERIC_TYPES.has(sourceType) && NUMERIC_TYPES.has(targetType);
}

/**
 * Wraps a GLSL expression to convert between compatible port types.
 * Converting color vectors to scalar floats uses perceptual Rec. 709 luminance.
 */
export function coerceGlsl(expr: string, from: PortType, to: PortType): string {
  if (from === to) {
    return expr;
  }

  const wrapped = `(${expr})`;

  switch (from) {
    case 'float':
      if (to === 'vec2') return `vec2(${expr})`;
      if (to === 'vec3') return `vec3(${expr})`;
      if (to === 'vec4') return `vec4(vec3(${expr}), 1.0)`;
      break;
    case 'vec2':
      if (to === 'float') return `${wrapped}.x`;
      if (to === 'vec3') return `vec3(${expr}, 0.0)`;
      if (to === 'vec4') return `vec4(${expr}, 0.0, 1.0)`;
      break;
    case 'vec3':
      if (to === 'float') return `dot(${expr}, vec3(0.2126, 0.7152, 0.0722))`;
      if (to === 'vec2') return `${wrapped}.xy`;
      if (to === 'vec4') return `vec4(${expr}, 1.0)`;
      break;
    case 'vec4':
      if (to === 'float') return `dot(${wrapped}.rgb, vec3(0.2126, 0.7152, 0.0722))`;
      if (to === 'vec2') return `${wrapped}.xy`;
      if (to === 'vec3') return `${wrapped}.rgb`;
      break;
    case 'sampler2D':
      return expr;
  }

  return expr;
}

/**
 * Returns the default GLSL literal expression for an unconnected input port.
 */
export function defaultExprForPort(port: PortSpec): string {
  const def = port.defaultValue;
  switch (port.type) {
    case 'float':
      return fmtFloat(typeof def === 'number' ? def : 0);
    case 'vec2': {
      const arr = Array.isArray(def) ? def : [0, 0];
      return fmtVec2(arr[0] ?? 0, arr[1] ?? 0);
    }
    case 'vec3': {
      const arr = Array.isArray(def) ? def : [0, 0, 0];
      return fmtVec3(arr[0] ?? 0, arr[1] ?? 0, arr[2] ?? 0);
    }
    case 'vec4': {
      const arr = Array.isArray(def) ? def : [0, 0, 0, 1];
      return fmtVec4(arr[0] ?? 0, arr[1] ?? 0, arr[2] ?? 0, arr[3] ?? 1);
    }
    case 'sampler2D':
      return '';
  }
}

export function sanitizeGlslIdent(raw: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_]/g, '_');
  if (cleaned.length === 0) {
    return 'v';
  }
  return /^[0-9]/.test(cleaned) ? `v_${cleaned}` : cleaned;
}

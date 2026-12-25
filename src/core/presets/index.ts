import type { PresetDefinition } from '../types';
import { VORONOI_PRESET } from './voronoi';
import { AURORA_PRESET } from './aurora';
import { BASALT_PBR_PRESET } from './basaltPbr';
import { CYBER_CRT_PRESET } from './cyberCrt';
import { SDF_MANDALA_PRESET } from './sdfMandala';
import { VOLCANIC_LAVA_PRESET } from './volcanicLava';
import { HALFTONE_WAVE_PRESET } from './halftoneWave';
import { MARBLE_TILES_PRESET } from './marbleTiles';
import { METABALLS_PRESET } from './metaballs';
import { FRACTAL_PRESET } from './fractal';
import { CANYON_PRESET } from './canyon';
import { AUDIO_PULSE_PRESET } from './audioPulse';
import { AUDIO_SYNTH_EQ_PRESET } from './audioSynthEq';
import { HEX_ARMOR_PBR_PRESET } from './hexArmorPbr';
import { COBBLESTONE_PBR_PRESET } from './cobblestonePbr';
import { WATER_CAUSTICS_PRESET } from './waterCaustics';

export const DEFAULT_PRESET_ID = 'bioluminescent-voronoi';

export const PRESETS: PresetDefinition[] = [
  VORONOI_PRESET,
  AURORA_PRESET,
  BASALT_PBR_PRESET,
  CYBER_CRT_PRESET,
  SDF_MANDALA_PRESET,
  VOLCANIC_LAVA_PRESET,
  HALFTONE_WAVE_PRESET,
  MARBLE_TILES_PRESET,
  METABALLS_PRESET,
  FRACTAL_PRESET,
  CANYON_PRESET,
  AUDIO_PULSE_PRESET,
  AUDIO_SYNTH_EQ_PRESET,
  HEX_ARMOR_PBR_PRESET,
  COBBLESTONE_PBR_PRESET,
  WATER_CAUSTICS_PRESET,
];

export function getPresetById(id: string): PresetDefinition | undefined {
  return PRESETS.find((preset) => preset.id === id);
}

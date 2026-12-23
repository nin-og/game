export type PaintFinish = 'metallic' | 'gloss' | 'matte' | 'pearl';
export type WheelStyle = 'turbine' | 'multis' | 'fivespoke';
export type DecalStyle = 'none' | 'stripes' | 'racing04';

export interface CustomizationState {
  color: string;
  finish: PaintFinish;
  wheelStyle: WheelStyle;
  wheelFinish: 'dark' | 'silver' | 'bronze';
  spoiler: 'stock' | 'gtwing' | 'none';
  headlightColor: string;
  underglowColor: string;
  underglowOn: boolean;
  decal: DecalStyle;
}

export const PAINT_SWATCHES = [
  '#1d4ed8', '#dc2626', '#ea580c', '#6d28d9', '#0284c7',
  '#3f5a36', '#f3efe4', '#b8c0cc', '#171921', '#eab308',
];

export const LIGHT_SWATCHES = ['#e8f6ff', '#38bdf8', '#a855f7', '#fb923c', '#ef4444', '#22c55e'];

export function defaultCustomization(baseColor: string): CustomizationState {
  return {
    color: baseColor,
    finish: 'metallic',
    wheelStyle: 'multis',
    wheelFinish: 'dark',
    spoiler: 'stock',
    headlightColor: '#e8f6ff',
    underglowColor: '#38bdf8',
    underglowOn: true,
    decal: 'stripes',
  };
}

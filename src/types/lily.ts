export type Vec3 = [number, number, number];

export type PaletteId = 'stargazer' | 'ivory' | 'rose' | 'lavender';

export interface BotanicalPalette {
  id: PaletteId;
  name: string;
  subtitle: string;
  accentHex: string;
  backdropInner: string;
  backdropOuter: string;
  crimson: Vec3;
  pink: Vec3;
  pale: Vec3;
  deep: Vec3;
  nectar: Vec3;
  backPink: Vec3;
  backGreen: Vec3;
  wiltY: Vec3;
  wiltP: Vec3;
  leafD: Vec3;
  leafL: Vec3;
  pollen: Vec3;
  hairBase: Vec3;
  hairTip: Vec3;
  callaOuter: Vec3;
  callaInner: Vec3;
  spadix: Vec3;
  bellBase: Vec3;
  bellTip: Vec3;
  starCore: Vec3;
  starTip: Vec3;
}

export interface PetalOptions {
  L: number;
  W: number;
  az: number;
  phi0: number;
  a1: number;
  a2: number;
  tw: number;
  bend: number;
  k: number;
  ruf: number;
  fr: number;
  ph: number;
}

export interface CallaOptions {
  L: number;
  flare: number;
  openAmt: number;
  twist: number;
}

export interface BellOptions {
  L: number;
  R: number;
  openAmt: number;
  lobes: number;
}

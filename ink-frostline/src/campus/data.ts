// IIIT Una, Saloh. Every coordinate is a pixel on the 1902 x 767 satellite image,
// so the plan can be checked and corrected against that picture directly.
export const M_PER_PX = 0.615; // 80 acres inside the boundary; agrees with the 400 m track
export const ORIGIN: [number, number] = [950, 385];
export type Pt = [number, number];
export const wx = (px: number) => (px - ORIGIN[0]) * M_PER_PX;
export const wz = (py: number) => (py - ORIGIN[1]) * M_PER_PX;
export const W = ([x, y]: Pt): Pt => [wx(x), wz(y)];

/** Campus wall. Cars stay inside it. */
export const BOUNDARY: Pt[] = [
  [1262, 516], [1080, 548], [1076, 505], [1090, 459], [965, 395], [812, 304], [771, 324], [718, 422], [656, 495], [560, 456],
  [478, 668], [350, 705], [246, 735], [108, 753], [6, 742], [6, 190], [110, 58], [490, 20], [900, 38], [1150, 46],
  [1600, 24], [1780, 45], [1896, 32], [1892, 188], [1812, 205], [1760, 248], [1700, 236], [1612, 214], [1592, 262],
  [1556, 362], [1500, 424], [1420, 455], [1345, 466], [1342, 516],
];
export const GATE: Pt = [1300, 512];
export const FLAG: Pt = [1293, 426];

export interface RoadDef { name: string; width: number; pts: Pt[]; round?: number; }
const ring: Pt[] = Array.from({ length: 25 }, (_, i) => {
  const a = (i / 24) * Math.PI * 2;
  return [FLAG[0] + Math.cos(a) * 26, FLAG[1] + Math.sin(a) * 26];
});
/** Redrawn from the annotated roads; ends are snapped onto the road they meet. */
export const ROADS: RoadDef[] = [
  { name: 'main', width: 11, pts: [[96, 718], [150, 600], [205, 500], [255, 415], [300, 345], [345, 285], [400, 232], [480, 208], [580, 196], [655, 196], [720, 218], [800, 256], [900, 322], [970, 366], [1045, 402], [1130, 428], [1215, 443], [1256, 450], [1295, 453], [1334, 447], [1400, 425], [1480, 397], [1538, 335], [1572, 255], [1586, 175], [1615, 112], [1655, 74], [1740, 66], [1862, 70]] },
  { name: 'gate', width: 18, pts: [[1299, 500], [1295, 453]] },
  { name: 'forecourt', width: 7, pts: ring, round: 0 },
  { name: 'rearNorth', width: 7, pts: [[590, 196], [584, 100], [588, 68], [612, 57], [700, 55], [800, 60], [878, 66], [954, 68]] },
  { name: 'powerLoop', width: 6, pts: [[878, 66], [878, 150], [894, 166], [942, 160], [954, 146], [954, 68]], round: 6 },
  { name: 'powerYard', width: 5, pts: [[954, 116], [990, 120], [993, 158]] },
  { name: 'middle', width: 8, pts: [[590, 196], [640, 197], [712, 197], [780, 200], [850, 195], [893, 178], [960, 168], [1040, 148], [1100, 126], [1180, 119], [1250, 118], [1420, 108], [1475, 108], [1535, 150], [1584, 181]] },
  { name: 'iravatiLink', width: 6, pts: [[850, 194], [830, 224], [797, 254]] },
  { name: 'gardenLink', width: 6, pts: [[893, 178], [886, 228], [862, 292]] },
  { name: 'academicWest', width: 6, pts: [[1075, 144], [1083, 250], [1089, 292], [1058, 322], [1036, 398]] },
  // End at the east steps, aligned with the building's local +X axis.
  { name: 'academicEntry', width: 8, pts: [[1300, 225], [1267, 223]], round: 0 },
  { name: 'adminEast', width: 6, pts: [[1300, 120], [1300, 232], [1324, 264], [1400, 270], [1448, 297], [1540, 335]] },
  { name: 'courtsLink', width: 7, pts: [[590, 196], [562, 232], [537, 285], [520, 345], [498, 374], [462, 392]] },
  { name: 'trackLink', width: 6, pts: [[260, 408], [300, 432], [345, 436]] },
  { name: 'directorLink', width: 5, pts: [[132, 645], [100, 646], [72, 644]] },
  { name: 'kalindiLink', width: 6, pts: [[1796, 68], [1806, 130], [1804, 185], [1780, 218], [1740, 224], [1700, 216]] },
  // the hostel's gate road, from its porch out to the East Main Road
  { name: 'kalindiGate', width: 7, pts: [[1682, 166], [1650, 167], [1615, 173], [1584, 181]] },
  { name: 'kalindiCourts', width: 4, pts: [[1806, 118], [1821, 123]] },
];

/** The eight checkpoints, in driving order. The circuit never doubles back on itself. */
export const CHECKPOINTS: { name: string; at: Pt }[] = [
  { name: 'Main Gate', at: [1295, 452] },
  { name: 'East Bend', at: [1545, 325] },
  { name: 'Kalindi Turn', at: [1581, 200] },
  { name: 'Academic Block', at: [1265, 118] },
  { name: 'Hostel Row', at: [775, 200] },
  { name: 'Courts', at: [537, 285] },
  { name: 'Athletics Track', at: [349, 612] },
  { name: 'Garden Road', at: [900, 322] },
];
export const SALOH_ROAD: Pt[] = [[-200, 800], [200, 718], [520, 655], [900, 592], [1200, 545], [1300, 528], [1600, 515], [2100, 500]];

/** Buildings from the saved campus layout: position on the image, turn (radians), and scale of the model. */
export const LAYOUT: Record<string, { at: Pt; ry: number; s: [number, number, number]; model?: string }> = {
  MainGate: { at: [1301, 522], ry: Math.atan2(4, 47), s: [0.5, 0.5, 0.5] },
  Roundabout: { at: [1293, 426], ry: 0, s: [0.5, 0.72, 0.5] },
  AdminBlock: { at: [1291, 330], ry: -0.05, s: [0.9, 0.82, 0.86] },
  WalkwayBridge: { at: [1266, 289], ry: -0.05, s: [1, 0.84, 0.87] },
  AcademicBlock: { at: [1185, 219], ry: -0.05, s: [0.9, 1, 1.04] },
  Canteen: { at: [1018, 185], ry: 3.1416, s: [0.4, 1, 0.52] },
  OAT: { at: [1027, 227], ry: -2.93, s: [0.58, 1, 0.58] },
  PowerHouse: { at: [914, 114], ry: 0, s: [0.46, 1, 0.96] },
  PowerHouseAux: { at: [993, 90], ry: 0, s: [1.3, 1, 0.86] },
  WaterSewage: { at: [759, 293], ry: -0.0698, s: [0.86, 1, 0.86] },
  WaterSource: { at: [1236, 499], ry: 0.08, s: [1, 1, 1] },
  Hostel_Bipasha: { at: [660, 125], ry: 0, s: [1, 1, 1] },
  Hostel_Iravati: { at: [811, 133], ry: 0, s: [1, 1, 1], model: 'Hostel_Bipasha' },
  Hostel_Kalindi: { at: [1725, 160], ry: -1.42, s: [0.7, 1, 0.7], model: 'Hostel_Bipasha' },
};
// Kalindi is turned to face the academic block, as the door notes describe.

/** Plain footprints for places without a model: centre and size in image pixels, `turn` clockwise on the image. */
export interface Site { id: string; at: Pt; size: Pt; turn: number; }
const site = (id: string, x: number, y: number, w: number, h: number, turn = 0): Site => ({ id, at: [x, y], size: [w, h], turn });
export const SITES = {
  sportsHouse: site('sportsHouse', 402, 646, 40, 30, -174), // porch faces north, to the track
  director: site('director', 40, 644, 34, 30, 180),
  guestHouse: site('guestHouse', 1588, 690, 70, 34),
};
export const COURTS = [
  { kind: 'tennis', ...site('tennis', 369, 328, 48, 73, 32) },
  { kind: 'volleyball', ...site('volleyball', 433, 287, 34, 51, 32) },
  { kind: 'basketball', ...site('basketball', 482, 301, 41, 62, 32) },
  { kind: 'badminton', ...site('badminton', 277, 475, 31, 47, 23) },
  { kind: 'volleyball', ...site('kVolleyball', 1663, 196, 29, 43, -99) },
  { kind: 'badminton', ...site('kBadminton', 1660, 138, 29, 43, 81) },
  { kind: 'basketball', ...site('kBasketball', 1851, 138, 39, 61, 9) },
];
export const TRACK = { at: [416, 481] as Pt, length: 183, width: 101, turn: 26 }; // metres, long axis leaning right
export const CRICKET: Pt[] = [[597, 222], [686, 208], [744, 252], [744, 268], [722, 300], [754, 322], [654, 478], [514, 372]];
export const PARKING: Site[] = [site('parkWest', 1168, 325, 36, 46), site('parkEast', 1400, 309, 32, 30, 0)];
/** One lap side of the athletics track for route finding: in at the courts, out by the west link. Not paved. */
export const TRACK_ROUTE: Pt[] = (() => {
  const a = (TRACK.turn * Math.PI) / 180, r = (TRACK.width / 2 - 4.7) / M_PER_PX, half = (TRACK.length - TRACK.width) / 2 / M_PER_PX;
  const at = (u: number, v: number): Pt => [TRACK.at[0] + u * Math.cos(a) - v * Math.sin(a), TRACK.at[1] + u * Math.sin(a) + v * Math.cos(a)];
  const out: Pt[] = [[462, 392]];
  for (let i = 1; i <= 6; i++) { const t = -Math.PI / 2 + (i / 6) * (Math.PI / 2); out.push(at(r * Math.cos(t), -half + r * Math.sin(t))); }
  for (let i = 0; i <= 12; i++) { const t = (i / 12) * Math.PI; out.push(at(r * Math.cos(t), half + r * Math.sin(t))); }
  out.push(at(-r, 0), [345, 436]);
  return out;
})();

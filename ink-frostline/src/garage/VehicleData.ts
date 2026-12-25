export type VehicleRarity = 'COMMON' | 'RARE' | 'EPIC' | 'LEGENDARY';

export interface VehicleStats {
  topSpeed: number;
  acceleration: number;
  handling: number;
  durability: number;
  boost: number;
}

export interface VehicleSpec {
  id: number;
  code: string;
  name: string;
  category: string;
  rarity: VehicleRarity;
  description: string;
  defaultColor: string;
  accentColor: string;
  unlocked: boolean;
  price: number;
  raceCarId: number;
  stats: VehicleStats;
}

/** ONLY the 4 hero vehicles generated for FROSTLINE. */
export const SHOWROOM_VEHICLES: VehicleSpec[] = [
  {
    id: 0, code: 'CAR 01', name: 'RAVEN GT', category: 'JDM Street Coupe', rarity: 'EPIC',
    description: 'A low roofline, five-spoke wheels and a short lip spoiler. Balanced for close pursuit.',
    defaultColor: '#1d4ed8', accentColor: '#38bdf8', unlocked: true, price: 0, raceCarId: 0,
    stats: { topSpeed: 84, acceleration: 82, handling: 86, durability: 68, boost: 80 },
  },
  {
    id: 1, code: 'CAR 02', name: 'IRONCLAD', category: 'Muscle Racing Coupe', rarity: 'EPIC',
    description: 'A long hood, twin stripes and a wide stance. Built for fast, committed lines.',
    defaultColor: '#c2410c', accentColor: '#ea580c', unlocked: true, price: 0, raceCarId: 1,
    stats: { topSpeed: 79, acceleration: 88, handling: 66, durability: 90, boost: 76 },
  },
  {
    id: 2, code: 'CAR 03', name: 'POLAR X', category: 'Off-Road SUV', rarity: 'RARE',
    description: 'Raised clearance, protective sills and roof rails for winter terrain.',
    defaultColor: '#eab308', accentColor: '#facc15', unlocked: true, price: 0, raceCarId: 2,
    stats: { topSpeed: 64, acceleration: 60, handling: 62, durability: 98, boost: 65 },
  },
  {
    id: 3, code: 'CAR 04', name: 'VOLT V12', category: 'Electric Hypercar', rarity: 'LEGENDARY',
    description: 'A sweeping glass canopy and instant electric acceleration.',
    defaultColor: '#4c1fb0', accentColor: '#8b5cf6', unlocked: true, price: 0, raceCarId: 3,
    stats: { topSpeed: 93, acceleration: 97, handling: 89, durability: 64, boost: 98 },
  },
  {
    id: 4, code: 'CAR 05', name: 'BLIZZARD RS', category: 'WRC Rally Hatchback', rarity: 'RARE',
    description: 'A compact rally hatch with a high rear wing and quick steering.',
    defaultColor: '#0284c7', accentColor: '#dc2626', unlocked: true, price: 0, raceCarId: 4,
    stats: { topSpeed: 74, acceleration: 86, handling: 94, durability: 75, boost: 78 },
  },
  {
    id: 5, code: 'CAR 06', name: 'FROSTBITE', category: 'Off-Road Rally Buggy', rarity: 'EPIC',
    description: 'A short wheelbase and tall tyres for tight turns on rough ground.',
    defaultColor: '#6fb800', accentColor: '#84cc16', unlocked: true, price: 0, raceCarId: 5,
    stats: { topSpeed: 71, acceleration: 90, handling: 97, durability: 82, boost: 84 },
  },
  {
    id: 6, code: 'CAR 07', name: 'GHOSTLINE', category: 'Stealth Hypercar', rarity: 'LEGENDARY',
    description: 'A low silver canopy and sculpted side intakes with a quiet electric drive.',
    defaultColor: '#c9d4e0', accentColor: '#00f0ff', unlocked: true, price: 0, raceCarId: 6,
    stats: { topSpeed: 99, acceleration: 94, handling: 91, durability: 58, boost: 95 },
  },
  {
    id: 7, code: 'CAR 08', name: 'ICEBREAKER', category: 'Track Hypercar', rarity: 'LEGENDARY',
    description: 'Wide shoulders, a raised track wing and twin exhausts.',
    defaultColor: '#a31018', accentColor: '#d8e0ea', unlocked: true, price: 0, raceCarId: 7,
    stats: { topSpeed: 96, acceleration: 92, handling: 98, durability: 72, boost: 91 },
  },
];

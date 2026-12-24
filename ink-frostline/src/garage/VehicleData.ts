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
    description: 'Low-slung two-door performance coupe with forged 10-spoke wheels, red calipers, and quad titanium afterburners.',
    defaultColor: '#1d4ed8', accentColor: '#38bdf8', unlocked: true, price: 0, raceCarId: 0,
    stats: { topSpeed: 88, acceleration: 86, handling: 88, durability: 72, boost: 86 },
  },
  {
    id: 1, code: 'CAR 02', name: 'IRONCLAD', category: 'Muscle Racing Coupe', rarity: 'EPIC',
    description: 'Burnt-orange American muscle coupe with matte-black power hood, honeycomb grille, 4 LED halos, and quad exhausts.',
    defaultColor: '#c2410c', accentColor: '#ea580c', unlocked: true, price: 0, raceCarId: 1,
    stats: { topSpeed: 90, acceleration: 91, handling: 76, durability: 86, boost: 84 },
  },
  {
    id: 2, code: 'CAR 03', name: 'POLAR X', category: 'Off-Road SUV', rarity: 'RARE',
    description: 'Heavy winter off-road SUV with matte protective cladding, roof LED bar, spare wheel cover, and beadlock wheels.',
    defaultColor: '#eab308', accentColor: '#facc15', unlocked: true, price: 0, raceCarId: 2,
    stats: { topSpeed: 74, acceleration: 72, handling: 74, durability: 96, boost: 72 },
  },
  {
    id: 3, code: 'CAR 04', name: 'VOLT V12', category: 'Electric Hypercar', rarity: 'LEGENDARY',
    description: 'Ultra-low iridescent violet electric hypercar with turbine forged wheels, active wing, and explosive boost.',
    defaultColor: '#4c1fb0', accentColor: '#8b5cf6', unlocked: true, price: 0, raceCarId: 3,
    stats: { topSpeed: 96, acceleration: 95, handling: 90, durability: 76, boost: 97 },
  },
  {
    id: 4, code: 'CAR 05', name: 'BLIZZARD RS', category: 'WRC Rally Hatchback', rarity: 'RARE',
    description: 'Pearl-white WRC rally hatchback with flush racing livery, 4 amber rally lamps, red mud flaps, and sharp turn-in.',
    defaultColor: '#0284c7', accentColor: '#dc2626', unlocked: true, price: 0, raceCarId: 4,
    stats: { topSpeed: 82, acceleration: 89, handling: 94, durability: 74, boost: 84 },
  },
  {
    id: 5, code: 'CAR 06', name: 'FROSTBITE', category: 'Off-Road Rally Buggy', rarity: 'EPIC',
    description: 'Sculpted lime-green rally buggy with exposed helical coilover shocks, tubular roll cage, and bolted beadlock wheels.',
    defaultColor: '#6fb800', accentColor: '#84cc16', unlocked: true, price: 0, raceCarId: 5,
    stats: { topSpeed: 80, acceleration: 90, handling: 95, durability: 82, boost: 88 },
  },
  {
    id: 6, code: 'CAR 07', name: 'GHOSTLINE', category: 'Stealth Hypercar', rarity: 'LEGENDARY',
    description: 'Liquid-silver stealth concept hypercar with cyan V-chevron headlights, carved side tunnels, and hexagonal wheels.',
    defaultColor: '#c9d4e0', accentColor: '#00f0ff', unlocked: true, price: 0, raceCarId: 6,
    stats: { topSpeed: 98, acceleration: 97, handling: 93, durability: 70, boost: 98 },
  },
  {
    id: 7, code: 'CAR 08', name: 'ICEBREAKER', category: 'Track Hypercar', rarity: 'LEGENDARY',
    description: '#63 crimson-and-carbon track hypercar with hexagonal fog pods, roof snorkel scoop, GT wing, and massive central exhaust.',
    defaultColor: '#a31018', accentColor: '#d8e0ea', unlocked: true, price: 0, raceCarId: 7,
    stats: { topSpeed: 97, acceleration: 96, handling: 96, durability: 76, boost: 94 },
  },
];

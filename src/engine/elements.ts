// 원소 정의 — id는 Uint8Array에 저장되므로 0~255
export const E = {
  EMPTY: 0,
  SAND: 1,
  WATER: 2,
  STONE: 3,
  WOOD: 4,
  FIRE: 5,
  OIL: 6,
  GUNPOWDER: 7,
  SMOKE: 8,
  STEAM: 9,
  LAVA: 10,
  ACID: 11,
  SEED: 12,
  PLANT: 13,
} as const

export type ElementId = (typeof E)[keyof typeof E]

// 픽셀마다 미세한 명도 노이즈를 주기 위한 8단계 색 변형
const VARIANTS: Record<number, string[]> = {
  [E.EMPTY]: ['#0a0e18'],
  [E.SAND]: ['#e8c76f', '#dfba5c', '#d4af53', '#ecd07f', '#c9a34a', '#e2c268', '#d8b45a', '#efd48a'],
  [E.WATER]: ['#2f6fdb', '#3a7ce8', '#2861c9', '#4489f0', '#2f6fdb', '#356fd0', '#3d80ea', '#2a67cf'],
  [E.STONE]: ['#6b7280', '#616875', '#757c8a', '#5a6170', '#6f7684', '#666d7a', '#7a8290', '#5f6673'],
  [E.WOOD]: ['#7d5330', '#714a2a', '#8a5c36', '#684426', '#7d5330', '#75502e', '#835733', '#6d482a'],
  [E.FIRE]: ['#ffd23f', '#ffb03a', '#ff9028', '#ff6b1a', '#ff4d12', '#ff8c24', '#ffc338', '#ff5f16'],
  [E.OIL]: ['#524a22', '#5a5228', '#48411c', '#615a2e', '#524a22', '#564e25', '#4c451f', '#5e562b'],
  [E.GUNPOWDER]: ['#3a3a44', '#44444e', '#32323c', '#4b4b56', '#3a3a44', '#3f3f4a', '#36363f', '#474752'],
  [E.SMOKE]: ['#3f434e', '#474b57', '#383c46', '#4e525e', '#434752', '#3b3f49', '#4a4e5a', '#40444f'],
  [E.STEAM]: ['#b7c4ce', '#c3cfd8', '#aebbc6', '#cdd8e0', '#bac7d1', '#c0ccd5', '#b2bfc9', '#c8d3dc'],
  [E.LAVA]: ['#ff6a1a', '#f0501e', '#ff8c1e', '#e33c20', '#ff7522', '#f95c18', '#ffa326', '#e84424'],
  [E.ACID]: ['#7dff2e', '#68e622', '#8cff45', '#5cd41c', '#76f52a', '#83ff38', '#61dd1f', '#71ee26'],
  [E.SEED]: ['#c9d96a', '#bfd05c', '#d2e178', '#b5c750', '#c9d96a', '#c4d563', '#bccd56', '#cfdd71'],
  [E.PLANT]: ['#3dae4d', '#349a42', '#46bd57', '#2c8c39', '#3dae4d', '#38a447', '#42b551', '#309542'],
}

function hexToABGR(hex: string): number {
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return (0xff << 24) | (b << 16) | (g << 8) | r
}

// colorLUT[id * 8 + noise] → ABGR uint32
export const COLOR_LUT = new Uint32Array(256 * 8)
for (const [idStr, list] of Object.entries(VARIANTS)) {
  const id = Number(idStr)
  for (let n = 0; n < 8; n++) {
    COLOR_LUT[id * 8 + n] = hexToABGR(list[n % list.length])
  }
}

// 액체 밀도 (클수록 가라앉음)
export const DENSITY: Record<number, number> = {
  [E.OIL]: 1,
  [E.WATER]: 2,
  [E.ACID]: 2,
  [E.LAVA]: 3,
}

export const isLiquid = (id: number) =>
  id === E.WATER || id === E.OIL || id === E.ACID || id === E.LAVA

export const isGas = (id: number) => id === E.SMOKE || id === E.STEAM

// 파우더/액체가 통과(스왑)할 수 있는 가벼운 것들
export const isDisplaceable = (id: number) => isGas(id) || id === E.FIRE

// 산에 녹는 것들
export const isDissolvable = (id: number) =>
  id === E.SAND || id === E.STONE || id === E.WOOD || id === E.PLANT ||
  id === E.SEED || id === E.GUNPOWDER

// 불이 옮겨붙을 확률 (0이면 불연성)
export const FLAMMABILITY: Record<number, number> = {
  [E.WOOD]: 0.025,
  [E.PLANT]: 0.1,
  [E.OIL]: 0.4,
  [E.SEED]: 0.15,
}

// 불붙었을 때 화염 수명
export const BURN_LIFE: Record<number, number> = {
  [E.WOOD]: 140,
  [E.PLANT]: 45,
  [E.OIL]: 55,
  [E.SEED]: 25,
}

// UI 팔레트 (지우개 포함)
export interface PaletteItem {
  id: number
  name: string
  swatch: string
  desc: string
}

export const PALETTE: PaletteItem[] = [
  { id: E.SAND, name: '모래', swatch: '#e2c268', desc: '흘러내려 쌓임' },
  { id: E.WATER, name: '물', swatch: '#3a7ce8', desc: '수평으로 퍼짐' },
  { id: E.STONE, name: '돌', swatch: '#6b7280', desc: '움직이지 않는 벽' },
  { id: E.WOOD, name: '나무', swatch: '#7d5330', desc: '가연성 구조물' },
  { id: E.FIRE, name: '불', swatch: '#ff8c24', desc: '가연물에 전파' },
  { id: E.OIL, name: '기름', swatch: '#5a5228', desc: '물에 뜨고 잘 탐' },
  { id: E.GUNPOWDER, name: '화약', swatch: '#44444e', desc: '불붙으면 폭발' },
  { id: E.LAVA, name: '용암', swatch: '#ff6a1a', desc: '태우고, 물에 굳음' },
  { id: E.ACID, name: '산', swatch: '#7dff2e', desc: '고체를 녹임' },
  { id: E.SEED, name: '씨앗', swatch: '#c9d96a', desc: '물 근처에서 성장' },
  { id: E.PLANT, name: '식물', swatch: '#3dae4d', desc: '자라나는 초록' },
  { id: E.EMPTY, name: '지우개', swatch: '#0a0e18', desc: '지우기' },
]

export const ELEMENT_NAMES: Record<number, string> = {}
for (const p of PALETTE) ELEMENT_NAMES[p.id] = p.name
ELEMENT_NAMES[E.SMOKE] = '연기'
ELEMENT_NAMES[E.STEAM] = '증기'

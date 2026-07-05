import { E } from './elements'
import { World } from './world'

// 가벼운 해시 노이즈 (지형 표면 질감용)
function jitter(x: number, amp: number): number {
  const s = Math.sin(x * 12.9898) * 43758.5453
  return ((s - Math.floor(s)) - 0.5) * 2 * amp
}

/** 기본 풍경 — 모래 언덕 + 물웅덩이 + 나무. 첫 로드 화면 그 자체가 그림이 되도록 */
export function buildDefaultScene(world: World) {
  world.clear()
  const { w, h } = world

  // 돌 바닥
  const groundY = h - 8
  for (let y = groundY; y < h; y++) {
    for (let x = 0; x < w; x++) world.setXY(x, y, E.STONE)
  }

  // 모래 지형 높이맵 — 왼쪽 큰 언덕, 오른쪽 완만한 언덕, 가운데 골짜기(웅덩이)
  const heights: number[] = []
  for (let x = 0; x < w; x++) {
    const dune1 = 58 * Math.exp(-((x - w * 0.22) ** 2) / (2 * (w * 0.11) ** 2))
    const dune2 = 30 * Math.exp(-((x - w * 0.82) ** 2) / (2 * (w * 0.1) ** 2))
    const base = 8 + 4 * Math.sin(x / 47)
    heights[x] = Math.max(3, base + dune1 + dune2 + jitter(x, 1.5))
  }
  for (let x = 0; x < w; x++) {
    const top = groundY - Math.round(heights[x])
    for (let y = top; y < groundY; y++) world.setXY(x, y, E.SAND)
  }

  // 물웅덩이 — 골짜기(중앙~우측 사이)에 수평으로 채움
  const pondL = Math.round(w * 0.42)
  const pondR = Math.round(w * 0.68)
  let rimMin = Infinity
  for (let x = pondL; x <= pondR; x++) rimMin = Math.min(rimMin, heights[x])
  const waterLevel = groundY - Math.round(rimMin) - 14 // 골 바닥보다 위, 가장 낮은 림보다 아래
  for (let x = pondL; x <= pondR; x++) {
    const top = groundY - Math.round(heights[x])
    for (let y = waterLevel; y < top; y++) world.setXY(x, y, E.WATER)
  }

  // 나무들 — 언덕 위에
  const treeXs = [Math.round(w * 0.17), Math.round(w * 0.28), Math.round(w * 0.8)]
  for (const tx of treeXs) {
    const baseY = groundY - Math.round(heights[tx])
    const trunkH = 13 + Math.round(jitter(tx, 3))
    for (let y = baseY - trunkH; y < baseY; y++) {
      world.setXY(tx, y, E.WOOD)
      world.setXY(tx + 1, y, E.WOOD)
    }
    // 수관 (식물)
    const cy = baseY - trunkH - 3
    const cr = 6
    for (let dy = -cr; dy <= cr; dy++) {
      for (let dx = -cr; dx <= cr; dx++) {
        if (dx * dx + dy * dy * 1.6 <= cr * cr && Math.random() < 0.85) {
          world.setXY(tx + dx, cy + dy, E.PLANT)
        }
      }
    }
  }

  // 웅덩이 위 가랑비 — 첫 화면에 생동감
  world.addEmitter({
    x: pondL - 10, y: 1, w: pondR - pondL + 20,
    element: E.WATER, prob: 0.012, remaining: 400,
  })
  // 씨앗 — 웅덩이 위로 떨어뜨려 수련처럼 발아
  const span = pondR - pondL - 20
  for (let k = 0; k < 6; k++) {
    world.setXY(pondL + 10 + Math.round((span * k) / 5), 8 + (k % 3) * 7, E.SEED)
  }
}

/** 폭발 실험 — 기름 도화선 → 화약 더미 3개 연쇄 폭발 */
export function buildExplosionScene(world: World) {
  world.clear()
  const { w, h } = world

  // 두꺼운 돌 바닥
  const groundY = h - 20
  for (let y = groundY; y < h; y++) {
    for (let x = 0; x < w; x++) world.setXY(x, y, E.STONE)
  }

  // 화약 피라미드 3개
  const piles = [
    { cx: Math.round(w * 0.32), size: 27 },
    { cx: Math.round(w * 0.57), size: 34 },
    { cx: Math.round(w * 0.8), size: 24 },
  ]
  for (const p of piles) {
    for (let dy = 0; dy < p.size; dy++) {
      const halfW = p.size - dy
      for (let dx = -halfW; dx <= halfW; dx++) {
        world.setXY(p.cx + dx, groundY - 1 - dy, E.GUNPOWDER)
      }
    }
  }

  // 기름 도화선 — 왼쪽 끝에서 첫 더미 발치까지 (불이 타고 달려감)
  const fuseY = groundY - 1
  for (let x = 6; x <= piles[0].cx - piles[0].size + 2; x++) {
    world.setXY(x, fuseY, E.OIL)
    world.setXY(x, fuseY - 1, E.OIL)
  }
  // 더미 사이 연결 화약 트레일 (연쇄 폭발 전달)
  for (let x = piles[0].cx + piles[0].size - 2; x < piles[1].cx - piles[1].size + 2; x++) {
    world.setXY(x, fuseY, E.GUNPOWDER)
    world.setXY(x, fuseY - 1, E.GUNPOWDER)
  }
  for (let x = piles[1].cx + piles[1].size - 2; x < piles[2].cx - piles[2].size + 2; x++) {
    world.setXY(x, fuseY, E.GUNPOWDER)
    world.setXY(x, fuseY - 1, E.GUNPOWDER)
  }

  // 관전용 나무 타워 (부서지는 맛)
  const towerX = Math.round(w * 0.45)
  for (let y = groundY - 34; y < groundY; y++) {
    world.setXY(towerX, y, E.WOOD)
    world.setXY(towerX + 1, y, E.WOOD)
  }

  // 불씨 — 도화선에 직접 점화
  for (let k = 0; k < 4; k++) {
    world.setXY(6 + k, fuseY - 1, E.FIRE)
    world.setXY(6 + k, fuseY - 2, E.FIRE)
  }
}

/** 용암 폭포 — 용암이 물웅덩이로 직접 쏟아져 증기 폭발 + 돌기둥 생성 */
export function buildLavaScene(world: World) {
  world.clear()
  const { w, h } = world

  const groundY = h - 10
  for (let y = groundY; y < h; y++) {
    for (let x = 0; x < w; x++) world.setXY(x, y, E.STONE)
  }

  // 넓은 돌 대야 + 물 (화면 중앙~우측)
  const basinL = Math.round(w * 0.3)
  const basinR = w - 5
  const basinTop = groundY - 34
  for (let y = basinTop; y < groundY; y++) {
    world.setXY(basinL, y, E.STONE)
    world.setXY(basinL + 1, y, E.STONE)
    world.setXY(basinR, y, E.STONE)
    world.setXY(basinR + 1, y, E.STONE)
  }
  for (let y = basinTop + 5; y < groundY; y++) {
    for (let x = basinL + 2; x < basinR; x++) world.setXY(x, y, E.WATER)
  }

  // 왼쪽 절벽 (계단 2단)
  const cliff = [
    { x1: Math.round(w * 0.14), y: Math.round(h * 0.4) },
    { x1: Math.round(w * 0.24), y: Math.round(h * 0.62) },
  ]
  for (const s of cliff) {
    for (let y = s.y; y < groundY; y++) {
      for (let x = 0; x <= s.x1; x++) world.setXY(x, y, E.STONE)
    }
  }

  // 절벽 위 나무 한 그루 (불똥에 타는 맛)
  const tx = Math.round(w * 0.07)
  for (let y = cliff[0].y - 14; y < cliff[0].y; y++) {
    world.setXY(tx, y, E.WOOD)
    world.setXY(tx + 1, y, E.WOOD)
  }
  for (let dy = -5; dy <= 3; dy++) {
    for (let dx = -6; dx <= 6; dx++) {
      if (dx * dx + dy * dy * 1.8 <= 34 && Math.random() < 0.85) {
        world.setXY(tx + dx, cliff[0].y - 17 + dy, E.PLANT)
      }
    }
  }

  // 용암 폭포 1 — 물웅덩이 한복판으로 직행 (증기 + 돌기둥)
  world.addEmitter({
    x: Math.round(w * 0.52), y: 2, w: 6,
    element: E.LAVA, prob: 0.55, remaining: 1600,
  })
  // 용암 폭포 2 — 절벽 계단을 타고 흘러내림
  world.addEmitter({
    x: Math.round(w * 0.17), y: 2, w: 4,
    element: E.LAVA, prob: 0.35, remaining: 1600,
  })
}

/** 비 내리기 — 기본 풍경 위로 소나기 */
export function buildRainScene(world: World) {
  buildDefaultScene(world)
  world.emitters = []
  world.addEmitter({
    x: 0, y: 1, w: world.w,
    element: E.WATER, prob: 0.02, remaining: 2000,
  })
}

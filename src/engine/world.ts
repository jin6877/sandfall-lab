import {
  E, COLOR_LUT, DENSITY, isLiquid, isGas, isDisplaceable, isDissolvable,
  FLAMMABILITY, BURN_LIFE,
} from './elements'

export interface Emitter {
  x: number
  y: number
  w: number
  element: number
  prob: number // 셀당 스폰 확률
  remaining: number // 남은 스텝 수
}

// xorshift32 — Math.random보다 빠른 결정적 난수
let rngState = 0x9e3779b9
function rnd(): number {
  let x = rngState
  x ^= x << 13
  x ^= x >>> 17
  x ^= x << 5
  rngState = x >>> 0
  return rngState / 4294967296
}
function rndInt(n: number): number {
  return (rnd() * n) | 0
}

export class World {
  readonly w: number
  readonly h: number
  cells: Uint8Array
  life: Uint16Array
  noise: Uint8Array
  updated: Int32Array
  frame = 0
  emitters: Emitter[] = []
  private pendingExplosions: { idx: number; t: number }[] = []
  private fused: Uint8Array // 화약 연쇄폭발 중복 방지 플래그

  constructor(w: number, h: number) {
    this.w = w
    this.h = h
    const n = w * h
    this.cells = new Uint8Array(n)
    this.life = new Uint16Array(n)
    this.noise = new Uint8Array(n)
    this.updated = new Int32Array(n)
    this.fused = new Uint8Array(n)
    for (let i = 0; i < n; i++) this.noise[i] = rndInt(8)
  }

  clear() {
    this.cells.fill(0)
    this.life.fill(0)
    this.fused.fill(0)
    this.emitters = []
    this.pendingExplosions = []
  }

  // ---- 셀 조작 ----

  set(i: number, id: number, life = 0) {
    this.cells[i] = id
    this.noise[i] = rndInt(8)
    if (life === 0) {
      switch (id) {
        case E.FIRE: life = 20 + rndInt(30); break
        case E.SMOKE: life = 70 + rndInt(90); break
        case E.STEAM: life = 110 + rndInt(120); break
        case E.PLANT: life = 0; break
      }
    }
    this.life[i] = life
    this.fused[i] = 0
  }

  setXY(x: number, y: number, id: number, life = 0) {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return
    this.set(y * this.w + x, id, life)
  }

  get(x: number, y: number): number {
    if (x < 0 || x >= this.w || y < 0 || y >= this.h) return E.STONE
    return this.cells[y * this.w + x]
  }

  paint(cx: number, cy: number, radius: number, id: number) {
    const r2 = radius * radius
    // 파우더/액체/가스는 살짝 성기게 뿌려야 자연스러움
    const solid = id === E.EMPTY || id === E.STONE || id === E.WOOD || id === E.PLANT
    const density = solid ? 1 : id === E.FIRE ? 0.35 : radius <= 2 ? 1 : 0.65
    for (let dy = -radius; dy <= radius; dy++) {
      const y = cy + dy
      if (y < 0 || y >= this.h) continue
      for (let dx = -radius; dx <= radius; dx++) {
        const x = cx + dx
        if (x < 0 || x >= this.w) continue
        if (dx * dx + dy * dy > r2) continue
        if (density < 1 && rnd() > density) continue
        const i = y * this.w + x
        if (id !== E.EMPTY && this.cells[i] !== E.EMPTY && !isGas(this.cells[i])) continue
        this.set(i, id, id === E.FIRE ? 25 + rndInt(20) : 0)
      }
    }
  }

  addEmitter(e: Emitter) {
    this.emitters.push(e)
  }

  // ---- 이동 프리미티브 ----

  private moveTo(src: number, dst: number) {
    const { cells, life, noise, updated, frame } = this
    cells[dst] = cells[src]
    life[dst] = life[src]
    noise[dst] = noise[src]
    cells[src] = E.EMPTY
    life[src] = 0
    updated[src] = frame
    updated[dst] = frame
  }

  private swap(a: number, b: number) {
    const { cells, life, noise, updated, frame } = this
    const c = cells[a]; cells[a] = cells[b]; cells[b] = c
    const l = life[a]; life[a] = life[b]; life[b] = l
    const nz = noise[a]; noise[a] = noise[b]; noise[b] = nz
    updated[a] = frame
    updated[b] = frame
  }

  // ---- 메인 스텝 ----

  step() {
    this.frame++
    const { w, h, cells, updated, frame } = this
    const ltr = (frame & 1) === 0
    for (let y = h - 1; y >= 0; y--) {
      const row = y * w
      if (ltr) {
        for (let x = 0; x < w; x++) {
          const i = row + x
          const id = cells[i]
          if (id === E.EMPTY || id === E.STONE || id === E.WOOD) continue
          if (updated[i] === frame) continue
          this.updateCell(i, x, y, id)
        }
      } else {
        for (let x = w - 1; x >= 0; x--) {
          const i = row + x
          const id = cells[i]
          if (id === E.EMPTY || id === E.STONE || id === E.WOOD) continue
          if (updated[i] === frame) continue
          this.updateCell(i, x, y, id)
        }
      }
    }
    this.processExplosions()
    this.processEmitters()
  }

  private updateCell(i: number, x: number, y: number, id: number) {
    switch (id) {
      case E.SAND: this.updatePowder(i, x, y, 0.9); break
      case E.GUNPOWDER: this.updatePowder(i, x, y, 0.8); break
      case E.SEED: this.updateSeed(i, x, y); break
      case E.WATER: this.updateLiquid(i, x, y, id, 5); break
      case E.OIL: this.updateLiquid(i, x, y, id, 3); break
      case E.ACID: this.updateAcid(i, x, y); break
      case E.LAVA: this.updateLava(i, x, y); break
      case E.FIRE: this.updateFire(i, x, y); break
      case E.SMOKE: this.updateGas(i, x, y, id); break
      case E.STEAM: this.updateGas(i, x, y, id); break
      case E.PLANT: this.updatePlant(i, x, y); break
    }
  }

  // ---- 파우더 (모래/화약) ----

  private updatePowder(i: number, x: number, y: number, sinkProb: number) {
    const { w, h, cells } = this
    if (y + 1 >= h) return
    const below = i + w
    const bid = cells[below]
    if (bid === E.EMPTY || isDisplaceable(bid)) {
      bid === E.EMPTY ? this.moveTo(i, below) : this.swap(i, below)
      return
    }
    if (isLiquid(bid)) {
      if (rnd() < sinkProb) this.swap(i, below)
      return
    }
    // 대각선으로 흘러내림
    const dir = rnd() < 0.5 ? 1 : -1
    for (let k = 0; k < 2; k++) {
      const nx = x + (k === 0 ? dir : -dir)
      if (nx < 0 || nx >= w) continue
      const ni = below + (k === 0 ? dir : -dir)
      const nid = cells[ni]
      if (nid === E.EMPTY) { this.moveTo(i, ni); return }
      if (isLiquid(nid) || isDisplaceable(nid)) { this.swap(i, ni); return }
    }
  }

  // ---- 액체 공통 ----

  private updateLiquid(i: number, x: number, y: number, id: number, dispersion: number) {
    const { w, h, cells } = this
    const myDensity = DENSITY[id] ?? 2
    if (y + 1 < h) {
      const below = i + w
      const bid = cells[below]
      if (bid === E.EMPTY || isDisplaceable(bid)) {
        bid === E.EMPTY ? this.moveTo(i, below) : this.swap(i, below)
        return
      }
      if (isLiquid(bid) && bid !== id && (DENSITY[bid] ?? 2) < myDensity) {
        this.swap(i, below)
        return
      }
      // 대각선
      const dir = rnd() < 0.5 ? 1 : -1
      for (let k = 0; k < 2; k++) {
        const d = k === 0 ? dir : -dir
        const nx = x + d
        if (nx < 0 || nx >= w) continue
        const ni = below + d
        const nid = cells[ni]
        if (nid === E.EMPTY) { this.moveTo(i, ni); return }
      }
    }
    // 수평 확산 — 가장 멀리 갈 수 있는 빈 칸으로
    const dir = rnd() < 0.5 ? 1 : -1
    for (let k = 0; k < 2; k++) {
      const d = k === 0 ? dir : -dir
      let dest = -1
      for (let s = 1; s <= dispersion; s++) {
        const nx = x + d * s
        if (nx < 0 || nx >= w) break
        const ni = y * w + nx
        const nid = cells[ni]
        if (nid === E.EMPTY) { dest = ni; continue }
        break
      }
      if (dest >= 0) { this.moveTo(i, dest); return }
    }
  }

  // ---- 물/불 상호작용은 불 쪽에서, 용암은 여기서 ----

  private updateLava(i: number, x: number, y: number) {
    const { w, h, cells } = this
    // 주변 반응
    const nbs = this.neighbors4(i, x, y)
    for (let k = 0; k < nbs.length; k++) {
      const ni = nbs[k]
      const nid = cells[ni]
      if (nid === E.WATER) {
        // 물 → 증기, 용암 → 돌로 굳음
        this.set(ni, E.STEAM)
        this.set(i, E.STONE)
        return
      }
      const fl = FLAMMABILITY[nid]
      if (fl !== undefined && rnd() < fl * 2) {
        this.set(ni, E.FIRE, BURN_LIFE[nid])
      } else if (nid === E.GUNPOWDER) {
        this.igniteGunpowder(ni)
      }
    }
    // 가끔 불꽃/연기 방출
    if (y > 0 && cells[i - w] === E.EMPTY) {
      const r = rnd()
      if (r < 0.02) this.set(i - w, E.FIRE, 6 + rndInt(8))
      else if (r < 0.028) this.set(i - w, E.SMOKE)
    }
    // 반짝임
    if (rnd() < 0.2) this.noise[i] = rndInt(8)
    // 낙하는 빠르게
    if (y + 1 < h) {
      const below = i + w
      const bid = cells[below]
      if (bid === E.EMPTY || isDisplaceable(bid)) {
        bid === E.EMPTY ? this.moveTo(i, below) : this.swap(i, below)
        return
      }
      if (bid === E.OIL) { this.swap(i, below); return }
      // 대각선/수평 흐름은 끈적하게 (느리게)
      if (rnd() < 0.6) return
      const dir = rnd() < 0.5 ? 1 : -1
      for (let k = 0; k < 2; k++) {
        const d = k === 0 ? dir : -dir
        const nx = x + d
        if (nx < 0 || nx >= w) continue
        const ni = below + d
        if (cells[ni] === E.EMPTY) { this.moveTo(i, ni); return }
      }
    } else if (rnd() < 0.6) return
    // 수평 1칸
    const dir = rnd() < 0.5 ? 1 : -1
    const nx = x + dir
    if (nx >= 0 && nx < w && cells[y * w + nx] === E.EMPTY) {
      this.moveTo(i, y * w + nx)
    }
  }

  // ---- 산 ----

  private updateAcid(i: number, x: number, y: number) {
    const { cells } = this
    const nbs = this.neighbors4(i, x, y)
    for (let k = 0; k < nbs.length; k++) {
      const ni = nbs[k]
      const nid = cells[ni]
      if (isDissolvable(nid) && rnd() < 0.12) {
        this.set(ni, E.EMPTY)
        if (rnd() < 0.4) { this.set(i, E.EMPTY); return } // 자신도 소모
        if (rnd() < 0.3) this.set(ni, E.SMOKE, 20 + rndInt(20)) // 부글거림
      }
    }
    if (cells[i] === E.ACID) this.updateLiquid(i, x, y, E.ACID, 3)
  }

  // ---- 불 ----

  private updateFire(i: number, x: number, y: number) {
    const { w, h, cells, life } = this
    // 수명
    if (life[i] <= 1) {
      this.set(i, rnd() < 0.35 ? E.SMOKE : E.EMPTY)
      return
    }
    life[i]--
    // 깜빡임
    this.noise[i] = rndInt(8)
    // 이웃 점화 / 물과 반응 (8방향)
    for (let dy = -1; dy <= 1; dy++) {
      const ny = y + dy
      if (ny < 0 || ny >= h) continue
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue
        const nx = x + dx
        if (nx < 0 || nx >= w) continue
        const ni = ny * w + nx
        const nid = cells[ni]
        if (nid === E.WATER) {
          // 물이 불을 끔 — 물 일부는 증기로
          if (rnd() < 0.6) this.set(ni, E.STEAM)
          this.set(i, E.SMOKE, 25 + rndInt(25))
          return
        }
        if (nid === E.GUNPOWDER) {
          this.igniteGunpowder(ni)
          continue
        }
        const fl = FLAMMABILITY[nid]
        if (fl !== undefined && rnd() < fl) {
          this.set(ni, E.FIRE, BURN_LIFE[nid] - rndInt(20))
        }
      }
    }
    if (cells[i] !== E.FIRE) return
    // 위로 날름거리는 불꽃 + 연기
    if (y > 0) {
      const up = i - w
      if (cells[up] === E.EMPTY) {
        const r = rnd()
        if (r < 0.22 && life[i] > 8) {
          const jitter = rndInt(3) - 1
          const tx = x + jitter
          if (tx >= 0 && tx < w && cells[up + jitter] === E.EMPTY) {
            this.set(up + jitter, E.FIRE, 3 + rndInt(9))
          }
        } else if (r < 0.3) {
          this.set(up, E.SMOKE)
        }
      }
    }
  }

  // ---- 가스 (연기/증기) ----

  private updateGas(i: number, x: number, y: number, id: number) {
    const { w, cells, life } = this
    if (life[i] <= 1) {
      // 증기는 일부 물방울로 응결
      this.set(i, id === E.STEAM && rnd() < 0.35 ? E.WATER : E.EMPTY)
      return
    }
    life[i]--
    if (y === 0) { // 화면 밖으로 새어나감
      if (rnd() < 0.2) this.set(i, E.EMPTY)
      return
    }
    const up = i - w
    // 천장에 막힌 증기는 응결
    if (id === E.STEAM && cells[up] !== E.EMPTY && !isGas(cells[up]) && rnd() < 0.004) {
      this.set(i, E.WATER)
      return
    }
    // 상승 (흔들리며)
    const j = rndInt(3) - 1
    const tx = x + j
    if (tx >= 0 && tx < w && cells[up + j] === E.EMPTY) {
      this.moveTo(i, up + j)
      return
    }
    if (cells[up] === E.EMPTY) { this.moveTo(i, up); return }
    // 옆으로 스며나감
    const dir = rnd() < 0.5 ? 1 : -1
    const nx = x + dir
    if (nx >= 0 && nx < w && cells[y * w + nx] === E.EMPTY && rnd() < 0.5) {
      this.moveTo(i, y * w + nx)
    }
  }

  // ---- 씨앗 ----

  private updateSeed(i: number, x: number, y: number) {
    const { w, h, cells } = this
    // 낙하 (물 위엔 뜸)
    if (y + 1 < h) {
      const below = i + w
      const bid = cells[below]
      if (bid === E.EMPTY || isDisplaceable(bid)) {
        bid === E.EMPTY ? this.moveTo(i, below) : this.swap(i, below)
        return
      }
    }
    // 정착 상태 — 주변 5x5에 물이 있으면 발아
    if (rnd() < 0.12) {
      for (let dy = -2; dy <= 2; dy++) {
        const ny = y + dy
        if (ny < 0 || ny >= h) continue
        for (let dx = -2; dx <= 2; dx++) {
          const nx = x + dx
          if (nx < 0 || nx >= w) continue
          if (cells[ny * w + nx] === E.WATER) {
            this.set(i, E.PLANT, 14 + rndInt(18))
            return
          }
        }
      }
    }
  }

  // ---- 식물 ----

  private updatePlant(i: number, x: number, y: number) {
    const { w, cells, life } = this
    const energy = life[i]
    if (energy === 0 || y === 0) return
    if (rnd() > 0.18) return
    const j = rnd() < 0.75 ? 0 : rndInt(3) - 1
    const tx = x + j
    if (tx < 0 || tx >= w) return
    const ti = (y - 1) * w + tx
    if (cells[ti] === E.EMPTY || cells[ti] === E.WATER) {
      this.set(ti, E.PLANT, energy - 1)
      // 대부분 외줄기, 가끔 가지
      life[i] = rnd() < 0.15 ? energy - 1 : 0
    }
  }

  // ---- 폭발 ----

  private igniteGunpowder(i: number, delay = 0) {
    if (this.fused[i]) return
    this.fused[i] = 1
    this.pendingExplosions.push({ idx: i, t: delay })
  }

  private processExplosions() {
    // 카운트다운이 끝난 폭발만 터뜨림 — 연쇄가 파동처럼 굴러가도록
    const pending = this.pendingExplosions
    const ready: number[] = []
    for (let k = pending.length - 1; k >= 0; k--) {
      if (pending[k].t <= 0) {
        ready.push(pending[k].idx)
        pending.splice(k, 1)
      } else {
        pending[k].t--
      }
    }
    const { w, h, cells } = this
    for (let q = 0; q < ready.length; q++) {
      const idx = ready[q]
      const cx = idx % w
      const cy = (idx / w) | 0
      this.fused[idx] = 0
      this.set(idx, E.FIRE, 10 + rndInt(15)) // 폭심지 섬광
      const r = 7 + rndInt(5)
      const r2 = r * r
      for (let dy = -r; dy <= r; dy++) {
        const y = cy + dy
        if (y < 0 || y >= h) continue
        for (let dx = -r; dx <= r; dx++) {
          const x = cx + dx
          if (x < 0 || x >= w) continue
          const d2 = dx * dx + dy * dy
          if (d2 > r2) continue
          const i = y * w + x
          const id = cells[i]
          if (id === E.GUNPOWDER) {
            if (this.fused[i]) continue // 이미 도화선 붙음 — 폭발 대기 중
            if (d2 <= 9) {
              // 근접 화약은 즉시 소진 (화염)
              this.set(i, E.FIRE, 8 + rndInt(14))
            } else {
              // 몇 프레임 뒤 연쇄 폭발 — 파동처럼 퍼짐
              this.igniteGunpowder(i, 3 + rndInt(4))
            }
            continue
          }
          if (id === E.STONE) {
            if (rnd() < 0.06 && d2 < r2 * 0.4) this.set(i, E.EMPTY)
            continue
          }
          if (id === E.WATER) {
            if (rnd() < 0.5) this.set(i, E.STEAM)
            continue
          }
          // 파괴 + 화염구
          const t = rnd()
          if (t < 0.45) this.set(i, E.FIRE, 6 + rndInt(20))
          else if (t < 0.62) this.set(i, E.SMOKE, 30 + rndInt(50))
          else this.set(i, E.EMPTY)
        }
      }
    }
  }

  // ---- 이미터 (비/용암 폭포 등) ----

  private processEmitters() {
    const { w } = this
    for (let k = this.emitters.length - 1; k >= 0; k--) {
      const em = this.emitters[k]
      for (let x = em.x; x < em.x + em.w; x++) {
        if (x < 0 || x >= w) continue
        if (rnd() < em.prob) {
          const i = em.y * w + x
          if (this.cells[i] === E.EMPTY) this.set(i, em.element)
        }
      }
      em.remaining--
      if (em.remaining <= 0) this.emitters.splice(k, 1)
    }
  }

  // ---- 렌더링 ----

  /** ImageData 버퍼에 직접 쓰고 활성 파티클 수를 반환 */
  render(buf: Uint32Array): number {
    const { cells, noise } = this
    const n = cells.length
    let count = 0
    for (let i = 0; i < n; i++) {
      const id = cells[i]
      buf[i] = COLOR_LUT[(id << 3) | noise[i]]
      if (id !== E.EMPTY) count++
    }
    return count
  }

  // ---- 유틸 ----

  private neighborBuf = [0, 0, 0, 0]
  private neighbors4(i: number, x: number, y: number): number[] {
    const { w, h } = this
    const buf = this.neighborBuf
    let n = 0
    if (x > 0) buf[n++] = i - 1
    if (x < w - 1) buf[n++] = i + 1
    if (y > 0) buf[n++] = i - w
    if (y < h - 1) buf[n++] = i + w
    buf.length = n
    return buf
  }
}

import { useEffect, useRef, useState, useCallback } from 'react'
import { World } from './engine/world'
import { PALETTE, E } from './engine/elements'
import {
  buildDefaultScene, buildExplosionScene, buildLavaScene, buildRainScene,
} from './engine/scenes'

const GRID_W = 384
const GRID_H = 216

type SpeedOption = 0.5 | 1 | 2

const SCENES = [
  { key: 'default', name: '기본 풍경', icon: '🏜️', build: buildDefaultScene },
  { key: 'explosion', name: '폭발 실험', icon: '💥', build: buildExplosionScene },
  { key: 'lava', name: '용암 폭포', icon: '🌋', build: buildLavaScene },
  { key: 'rain', name: '비 내리기', icon: '🌧️', build: buildRainScene },
]

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const wrapperRef = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const worldRef = useRef<World | null>(null)

  const runningRef = useRef(true)
  const speedRef = useRef<SpeedOption>(1)
  const brushRef = useRef(6)
  const elementRef = useRef<number>(E.SAND)
  const pointerRef = useRef({ down: false, x: 0, y: 0, lastX: 0, lastY: 0, erase: false })
  const scaleRef = useRef(1)

  const [running, setRunning] = useState(true)
  const [speed, setSpeed] = useState<SpeedOption>(1)
  const [brush, setBrush] = useState(6)
  const [element, setElement] = useState<number>(E.SAND)
  const [scanlines, setScanlines] = useState(true)
  const [hud, setHud] = useState({ fps: 0, count: 0 })

  runningRef.current = running
  speedRef.current = speed
  brushRef.current = brush
  elementRef.current = element

  // ---- 시뮬레이션 루프 ----
  useEffect(() => {
    const canvas = canvasRef.current!
    const ctx = canvas.getContext('2d')!
    const world = new World(GRID_W, GRID_H)
    buildDefaultScene(world)
    worldRef.current = world

    const img = ctx.createImageData(GRID_W, GRID_H)
    const buf32 = new Uint32Array(img.data.buffer)

    let raf = 0
    let acc = 0
    let lastT = performance.now()
    let lastHud = 0
    let fpsAvg = 60

    const paintFromPointer = () => {
      const p = pointerRef.current
      if (!p.down) return
      const el = p.erase ? E.EMPTY : elementRef.current
      const r = brushRef.current
      // 선형 보간으로 끊김 없는 드로잉
      const dx = p.x - p.lastX
      const dy = p.y - p.lastY
      const dist = Math.max(Math.abs(dx), Math.abs(dy))
      const steps = Math.max(1, Math.ceil(dist / Math.max(1, r * 0.5)))
      for (let s = 0; s <= steps; s++) {
        const gx = Math.round(p.lastX + (dx * s) / steps)
        const gy = Math.round(p.lastY + (dy * s) / steps)
        world.paint(gx, gy, r, el)
      }
      p.lastX = p.x
      p.lastY = p.y
    }

    const loop = (t: number) => {
      const dt = t - lastT
      lastT = t
      if (dt > 0) fpsAvg = fpsAvg * 0.92 + (1000 / dt) * 0.08

      paintFromPointer()

      if (runningRef.current) {
        acc += speedRef.current
        let guard = 0
        while (acc >= 1 && guard < 4) {
          world.step()
          acc -= 1
          guard++
        }
        if (acc > 4) acc = 0
      }

      const count = world.render(buf32)
      ctx.putImageData(img, 0, 0)

      if (t - lastHud > 300) {
        setHud({ fps: Math.min(999, Math.round(fpsAvg)), count })
        lastHud = t
      }
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  // ---- 정수배 스케일링 ----
  useEffect(() => {
    const wrapper = wrapperRef.current!
    const canvas = canvasRef.current!
    const fit = () => {
      const cw = wrapper.clientWidth - 8
      const ch = wrapper.clientHeight - 8
      let scale = Math.min(cw / GRID_W, ch / GRID_H)
      if (scale >= 1) scale = Math.floor(scale) // 픽셀 아트 정수배
      scaleRef.current = scale
      canvas.style.width = `${Math.floor(GRID_W * scale)}px`
      canvas.style.height = `${Math.floor(GRID_H * scale)}px`
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(wrapper)
    return () => ro.disconnect()
  }, [])

  // ---- 포인터 → 그리드 좌표 ----
  const toGrid = useCallback((e: { clientX: number; clientY: number }) => {
    const rect = canvasRef.current!.getBoundingClientRect()
    return {
      x: Math.floor(((e.clientX - rect.left) / rect.width) * GRID_W),
      y: Math.floor(((e.clientY - rect.top) / rect.height) * GRID_H),
    }
  }, [])

  const moveCursor = useCallback((e: { clientX: number; clientY: number }) => {
    const cur = cursorRef.current
    const canvas = canvasRef.current
    if (!cur || !canvas) return
    const rect = canvas.getBoundingClientRect()
    const d = brushRef.current * 2 * scaleRef.current
    cur.style.width = `${d}px`
    cur.style.height = `${d}px`
    cur.style.left = `${e.clientX - rect.left - d / 2}px`
    cur.style.top = `${e.clientY - rect.top - d / 2}px`
    cur.style.opacity = '1'
  }, [])

  const onPointerDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault()
    canvasRef.current!.setPointerCapture(e.pointerId)
    const g = toGrid(e)
    pointerRef.current = {
      down: true, x: g.x, y: g.y, lastX: g.x, lastY: g.y,
      erase: e.button === 2,
    }
    moveCursor(e)
  }, [toGrid, moveCursor])

  const onPointerMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const g = toGrid(e)
    pointerRef.current.x = g.x
    pointerRef.current.y = g.y
    moveCursor(e)
  }, [toGrid, moveCursor])

  const onPointerUp = useCallback(() => {
    pointerRef.current.down = false
  }, [])

  // ---- 컨트롤 ----
  const handleStep = () => {
    worldRef.current?.step()
  }
  const handleClear = () => {
    worldRef.current?.clear()
  }
  const handleScene = (build: (w: World) => void) => {
    if (worldRef.current) {
      build(worldRef.current)
      setRunning(true)
    }
  }

  // 스페이스바로 일시정지
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault()
        setRunning((r) => !r)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="min-h-dvh bg-[#070a12] text-[#c8d6f0] font-mono flex flex-col">
      {/* 헤더 */}
      <header className="flex items-center justify-between gap-3 px-4 py-2.5 border-b border-[#1c2a45] bg-[#0a0f1d]">
        <div className="flex items-baseline gap-3 min-w-0">
          <h1 className="text-base sm:text-lg font-bold tracking-widest whitespace-nowrap">
            <span className="text-[#7dff2e]">▸</span> SANDFALL<span className="text-[#7dff2e]">_</span>LAB
          </h1>
          <p className="hidden md:block text-xs text-[#5a6d94] truncate">
            픽셀 물리 실험실 — 그려서 실험하세요
          </p>
        </div>
        <div className="flex items-center gap-3 text-[11px] tabular-nums whitespace-nowrap">
          <span className={hud.fps >= 50 ? 'text-[#7dff2e]' : 'text-[#ffb03a]'}>
            {hud.fps} FPS
          </span>
          <span className="text-[#5a6d94]">
            ● {hud.count.toLocaleString()} 파티클
          </span>
        </div>
      </header>

      {/* 본문 */}
      <main className="flex-1 flex flex-col lg:flex-row min-h-0">
        {/* 캔버스 영역 */}
        <div
          ref={wrapperRef}
          className="flex-1 min-h-[52dvh] lg:min-h-0 flex items-center justify-center p-2 lg:p-4 overflow-hidden"
        >
          <div className="relative" style={{ lineHeight: 0 }}>
            <canvas
              ref={canvasRef}
              width={GRID_W}
              height={GRID_H}
              className="pixelated rounded-md border border-[#1c2a45] shadow-[0_0_60px_rgba(20,40,90,0.35)] cursor-none touch-none select-none"
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              onPointerLeave={() => {
                if (cursorRef.current) cursorRef.current.style.opacity = '0'
              }}
              onContextMenu={(e) => e.preventDefault()}
            />
            {/* 브러시 커서 */}
            <div
              ref={cursorRef}
              className="pointer-events-none absolute rounded-full border border-white/60 mix-blend-difference"
              style={{ opacity: 0 }}
            />
            {/* CRT 비네트 */}
            <div className="pointer-events-none absolute inset-0 rounded-md crt-vignette" />
            {scanlines && (
              <div className="pointer-events-none absolute inset-0 rounded-md crt-scanlines" />
            )}
          </div>
        </div>

        {/* 컨트롤 패널 */}
        <aside className="lg:w-[300px] shrink-0 border-t lg:border-t-0 lg:border-l border-[#1c2a45] bg-[#0a0f1d] p-3 flex flex-col gap-4 overflow-y-auto">
          {/* 원소 팔레트 */}
          <section>
            <h2 className="text-[11px] text-[#5a6d94] tracking-widest mb-2">ELEMENTS · 원소</h2>
            <div className="grid grid-cols-4 lg:grid-cols-3 gap-1.5">
              {PALETTE.map((p) => {
                const selected = element === p.id
                return (
                  <button
                    key={p.id}
                    onClick={() => setElement(p.id)}
                    title={p.desc}
                    className={`flex flex-col items-center gap-1 rounded-md px-1 py-1.5 text-[11px] transition-all border ${
                      selected
                        ? 'border-[#7dff2e] bg-[#12244a]/80 text-white shadow-[0_0_12px_rgba(125,255,46,0.25)]'
                        : 'border-[#1c2a45] bg-[#0d1322] text-[#8ba0c8] hover:border-[#31456e] hover:text-white'
                    }`}
                  >
                    <span
                      className="w-6 h-6 rounded-sm border border-black/40"
                      style={{
                        background: p.id === E.EMPTY
                          ? 'repeating-conic-gradient(#1c2a45 0% 25%, #0d1322 0% 50%) 0 0 / 8px 8px'
                          : p.swatch,
                        boxShadow: selected ? `0 0 8px ${p.swatch}` : undefined,
                      }}
                    />
                    {p.name}
                  </button>
                )
              })}
            </div>
          </section>

          {/* 브러시 */}
          <section>
            <h2 className="text-[11px] text-[#5a6d94] tracking-widest mb-2">
              BRUSH · 브러시 <span className="text-[#7dff2e]">{brush}</span>
            </h2>
            <input
              type="range"
              min={1}
              max={30}
              value={brush}
              onChange={(e) => setBrush(Number(e.target.value))}
              className="w-full accent-[#7dff2e]"
            />
            <p className="text-[10px] text-[#43547a] mt-1">드래그로 그리기 · 우클릭 지우개 · Space 일시정지</p>
          </section>

          {/* 컨트롤 */}
          <section>
            <h2 className="text-[11px] text-[#5a6d94] tracking-widest mb-2">CONTROL · 제어</h2>
            <div className="grid grid-cols-3 gap-1.5">
              <button
                onClick={() => setRunning((r) => !r)}
                className={`rounded-md py-1.5 text-xs border transition-colors ${
                  running
                    ? 'border-[#1c2a45] bg-[#0d1322] hover:border-[#31456e]'
                    : 'border-[#7dff2e] bg-[#12244a] text-[#7dff2e]'
                }`}
              >
                {running ? '⏸ 정지' : '▶ 재개'}
              </button>
              <button
                onClick={handleStep}
                className="rounded-md py-1.5 text-xs border border-[#1c2a45] bg-[#0d1322] hover:border-[#31456e] transition-colors"
              >
                ⏭ 스텝
              </button>
              <button
                onClick={handleClear}
                className="rounded-md py-1.5 text-xs border border-[#1c2a45] bg-[#0d1322] hover:border-[#e04444] hover:text-[#ff7b7b] transition-colors"
              >
                🗑 지우기
              </button>
            </div>
            <div className="flex items-center gap-1.5 mt-2">
              <span className="text-[10px] text-[#43547a] mr-1">속도</span>
              {([0.5, 1, 2] as SpeedOption[]).map((s) => (
                <button
                  key={s}
                  onClick={() => setSpeed(s)}
                  className={`flex-1 rounded-md py-1 text-xs border transition-colors ${
                    speed === s
                      ? 'border-[#7dff2e] bg-[#12244a] text-[#7dff2e]'
                      : 'border-[#1c2a45] bg-[#0d1322] text-[#8ba0c8] hover:border-[#31456e]'
                  }`}
                >
                  {s}x
                </button>
              ))}
              <button
                onClick={() => setScanlines((v) => !v)}
                title="CRT 스캔라인"
                className={`rounded-md px-2 py-1 text-xs border transition-colors ${
                  scanlines
                    ? 'border-[#31456e] bg-[#12244a] text-[#c8d6f0]'
                    : 'border-[#1c2a45] bg-[#0d1322] text-[#43547a]'
                }`}
              >
                CRT
              </button>
            </div>
          </section>

          {/* 데모 씬 */}
          <section>
            <h2 className="text-[11px] text-[#5a6d94] tracking-widest mb-2">SCENES · 데모 씬</h2>
            <div className="grid grid-cols-2 gap-1.5">
              {SCENES.map((s) => (
                <button
                  key={s.key}
                  onClick={() => handleScene(s.build)}
                  className="rounded-md py-2 text-xs border border-[#1c2a45] bg-[#0d1322] text-[#8ba0c8] hover:border-[#7dff2e] hover:text-white hover:bg-[#12244a] transition-colors"
                >
                  {s.icon} {s.name}
                </button>
              ))}
            </div>
          </section>

          <footer className="mt-auto pt-2 text-[10px] text-[#31456e] leading-relaxed">
            물+불=증기 · 용암+물=돌 · 씨앗+물=식물<br />
            화약에 불을 붙여보세요 💥
          </footer>
        </aside>
      </main>
    </div>
  )
}

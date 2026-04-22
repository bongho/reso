"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Badge } from "@/components/ui/badge"
import { Slider } from "@/components/ui/slider"
import { PRESETS, PRESET_COLORS, PRESET_RING, type Preset } from "@/lib/presets"
import { getEngine } from "@/lib/audio-engine"

// Pomodoro 상수 (초 단위)
const FOCUS_SECS = 25 * 60
const BREAK_SECS = 5 * 60

function fmt(secs: number) {
  const m = Math.floor(secs / 60).toString().padStart(2, "0")
  const s = (secs % 60).toString().padStart(2, "0")
  return `${m}:${s}`
}

export function BinauralPlayer() {
  const [selected, setSelected] = useState<Preset>(PRESETS[3]) // Beta 기본
  const [playing, setPlaying] = useState(false)
  const [loading, setLoading] = useState(false)
  const [volume, setVolume] = useState(0.5)

  // Pomodoro
  const [pomodoroOn, setPomodoroOn] = useState(false)
  const [phase, setPhase] = useState<"focus" | "break">("focus")
  const [remaining, setRemaining] = useState(FOCUS_SECS)
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  const engine = useRef(getEngine())

  const startAudio = useCallback(async (preset: Preset, vol: number) => {
    setLoading(true)
    await engine.current.play(preset.baseHz, preset.beatHz, vol, preset.name)
    setPlaying(true)
    setLoading(false)
  }, [])

  const stopAudio = useCallback(() => {
    engine.current.stop()
    setPlaying(false)
  }, [])

  const togglePlay = useCallback(async () => {
    if (playing) {
      stopAudio()
    } else {
      await startAudio(selected, volume)
    }
  }, [playing, selected, volume, startAudio, stopAudio])

  const handlePresetChange = useCallback(async (preset: Preset) => {
    setSelected(preset)
    if (playing) {
      await engine.current.fadeStop(200)
      setLoading(true)
      await engine.current.play(preset.baseHz, preset.beatHz, volume, preset.name)
      setPlaying(true)
      setLoading(false)
    }
  }, [playing, volume])

  const handleVolume = useCallback((val: number | readonly number[]) => {
    const v = typeof val === "number" ? val : val[0]
    setVolume(v)
    engine.current.setVolume(v)
  }, [])

  // Pomodoro 타이머
  useEffect(() => {
    if (!pomodoroOn) {
      if (timerRef.current) clearInterval(timerRef.current)
      return
    }

    timerRef.current = setInterval(() => {
      setRemaining((prev) => {
        if (prev <= 1) {
          // 페이즈 전환
          setPhase((p) => {
            const next = p === "focus" ? "break" : "focus"
            const nextPreset = next === "focus"
              ? PRESETS.find((pr) => pr.phase === "focus") ?? PRESETS[3]
              : PRESETS.find((pr) => pr.phase === "break") ?? PRESETS[2]
            setSelected(nextPreset)
            if (engine.current.isPlaying()) {
              engine.current.fadeStop(300).then(async () => {
                setLoading(true)
                await engine.current.play(nextPreset.baseHz, nextPreset.beatHz, volume, nextPreset.name)
                setLoading(false)
              })
            }
            return next
          })
          return phase === "focus" ? BREAK_SECS : FOCUS_SECS
        }
        return prev - 1
      })
    }, 1000)

    return () => { if (timerRef.current) clearInterval(timerRef.current) }
  }, [pomodoroOn, phase, volume])

  // unmount 시 정지
  useEffect(() => () => { engine.current.stop() }, [])

  // iOS audio unlock: 첫 터치/클릭으로 audio session 잠금 해제
  // renderBinauralBuffer() await 이후에도 audio.play()가 차단되지 않도록 사전 unlock
  useEffect(() => {
    const unlock = () => {
      const dummy = new Audio()
      dummy.setAttribute("playsinline", "true")
      dummy.play().catch(() => {})
    }
    document.addEventListener("touchstart", unlock, { once: true })
    document.addEventListener("click", unlock, { once: true })
    return () => {
      document.removeEventListener("touchstart", unlock)
      document.removeEventListener("click", unlock)
    }
  }, [])

  const colors = PRESET_COLORS[selected.id]
  const ring = PRESET_RING[selected.id]

  return (
    <div className="flex flex-col items-center gap-8 w-full max-w-xl mx-auto px-4 py-10">
      {/* 헤더 */}
      <div className="text-center space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Reso</h1>
        <p className="text-sm text-muted-foreground">검증된 바이노럴 비트 · 헤드폰 착용 권장</p>
      </div>

      {/* 프리셋 선택 */}
      <div className="grid grid-cols-5 gap-2 w-full">
        {PRESETS.map((p) => {
          const c = PRESET_COLORS[p.id]
          const isActive = selected.id === p.id
          return (
            <button
              key={p.id}
              onClick={() => handlePresetChange(p)}
              className={`
                rounded-xl border bg-gradient-to-b p-3 text-left transition-all duration-200
                ${c}
                ${isActive ? `ring-2 ${PRESET_RING[p.id]} scale-[1.03]` : "opacity-60 hover:opacity-90"}
              `}
            >
              <div className="text-xs font-semibold truncate">{p.name}</div>
              <div className="text-[10px] text-muted-foreground mt-0.5 leading-tight">{p.description}</div>
            </button>
          )
        })}
      </div>

      {/* 메인 플레이 영역 */}
      <div className="flex flex-col items-center gap-4">
        {/* 주파수 정보 */}
        <div className="flex gap-2 items-center">
          <Badge variant="outline" className="font-mono text-xs">
            {selected.beatHz} Hz
          </Badge>
          <span className="text-muted-foreground text-xs">이중이음 간격</span>
          <Badge variant="outline" className="font-mono text-xs">
            L {selected.baseHz} Hz · R {selected.baseHz + selected.beatHz} Hz
          </Badge>
        </div>

        {/* 플레이 버튼 */}
        <button
          onClick={togglePlay}
          disabled={loading}
          className={`
            w-28 h-28 rounded-full border-2 flex items-center justify-center
            transition-all duration-300 text-4xl
            ${loading
              ? "border-border bg-card opacity-60 cursor-wait"
              : playing
                ? `bg-gradient-to-br ${colors} ring-4 ${ring} scale-105`
                : "border-border bg-card hover:bg-muted"
            }
          `}
          aria-label={playing ? "정지" : "재생"}
        >
          {loading ? "⏳" : playing ? "⏸" : "▶"}
        </button>

        <p className="text-sm text-muted-foreground">
          {loading ? "버퍼 렌더링 중..." : playing ? `${selected.name} 재생 중` : "재생 버튼을 눌러 시작"}
        </p>
      </div>

      {/* 볼륨 */}
      <div className="w-full space-y-2">
        <div className="flex justify-between text-xs text-muted-foreground">
          <span>볼륨</span>
          <span>{Math.round(volume * 100)}%</span>
        </div>
        <Slider
          min={0} max={1} step={0.01}
          value={[volume]}
          onValueChange={handleVolume}
        />
      </div>

      {/* 뽀모도로 */}
      <div className="w-full rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-sm font-medium">뽀모도로 × 뇌파 자동전환</span>
          <button
            onClick={() => {
              if (!pomodoroOn) {
                setPhase("focus")
                setRemaining(FOCUS_SECS)
                if (!playing) startAudio(selected, volume)
              } else {
                setRemaining(FOCUS_SECS)
              }
              setPomodoroOn((v) => !v)
            }}
            className={`
              px-3 py-1 rounded-md text-xs font-medium transition-colors
              ${pomodoroOn ? "bg-destructive/20 text-destructive-foreground hover:bg-destructive/30" : "bg-primary/10 text-primary hover:bg-primary/20"}
            `}
          >
            {pomodoroOn ? "중단" : "시작"}
          </button>
        </div>

        {pomodoroOn && (
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <div className="text-2xl font-mono font-bold">{fmt(remaining)}</div>
              <div className="text-xs text-muted-foreground">
                {phase === "focus"
                  ? "🎯 집중 — Beta/Gamma 자동 선택"
                  : "☕ 휴식 — Alpha/Theta 자동 전환"}
              </div>
            </div>
            <Badge variant={phase === "focus" ? "default" : "secondary"}>
              {phase === "focus" ? "집중" : "휴식"}
            </Badge>
          </div>
        )}

        {!pomodoroOn && (
          <p className="text-xs text-muted-foreground">
            25분 집중(Beta) → 5분 휴식(Alpha)을 자동 반복합니다.
          </p>
        )}
      </div>

      {/* 사용 팁 */}
      <div className="w-full rounded-xl border border-border/50 bg-muted/20 p-4 space-y-1.5">
        <p className="text-xs font-medium text-muted-foreground">사용 팁</p>
        <ul className="text-xs text-muted-foreground space-y-1">
          <li>• 스테레오 헤드폰 또는 이어폰 필수 (모노 스피커 효과 없음)</li>
          <li>• 처음 10분은 적응 시간 — 즉각 효과 기대 금지</li>
          <li>• 하루 최대 2시간 권장, 간질 이력자 사용 금지</li>
        </ul>
      </div>
    </div>
  )
}

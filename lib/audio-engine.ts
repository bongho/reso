// 30초 버퍼를 렌더링해 loop — iOS 백그라운드 재생 지원
const BUFFER_DURATION = 30
const SAMPLE_RATE = 44100

async function renderBinauralBuffer(baseHz: number, beatHz: number): Promise<AudioBuffer> {
  const offlineCtx = new OfflineAudioContext(2, SAMPLE_RATE * BUFFER_DURATION, SAMPLE_RATE)
  const merger = offlineCtx.createChannelMerger(2)
  merger.connect(offlineCtx.destination)

  const leftOsc = offlineCtx.createOscillator()
  leftOsc.type = "sine"
  leftOsc.frequency.value = baseHz
  leftOsc.connect(merger, 0, 0)

  const rightOsc = offlineCtx.createOscillator()
  rightOsc.type = "sine"
  rightOsc.frequency.value = baseHz + beatHz
  rightOsc.connect(merger, 0, 1)

  leftOsc.start()
  rightOsc.start()
  return offlineCtx.startRendering()
}

function audioBufferToWav(buffer: AudioBuffer): ArrayBuffer {
  const ch = buffer.numberOfChannels
  const bytesPerSample = 2
  const blockAlign = ch * bytesPerSample
  const dataSize = buffer.length * blockAlign
  const ab = new ArrayBuffer(44 + dataSize)
  const view = new DataView(ab)

  const str = (s: string, offset: number) => {
    for (let i = 0; i < s.length; i++) view.setUint8(offset + i, s.charCodeAt(i))
  }
  str("RIFF", 0);  view.setUint32(4, 36 + dataSize, true)
  str("WAVE", 8);  str("fmt ", 12)
  view.setUint32(16, 16, true); view.setUint16(20, 1, true)  // PCM
  view.setUint16(22, ch, true); view.setUint32(24, SAMPLE_RATE, true)
  view.setUint32(28, SAMPLE_RATE * blockAlign, true)
  view.setUint16(32, blockAlign, true); view.setUint16(34, 16, true)
  str("data", 36); view.setUint32(40, dataSize, true)

  let offset = 44
  for (let i = 0; i < buffer.length; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, buffer.getChannelData(c)[i]))
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
      offset += 2
    }
  }
  return ab
}

export class BinauralEngine {
  private audio: HTMLAudioElement | null = null
  private blobUrl: string | null = null
  private _visibilityHandler: (() => void) | null = null

  async play(baseHz: number, beatHz: number, volume: number, presetName = "Reso") {
    this.stop()
    const buffer = await renderBinauralBuffer(baseHz, beatHz)
    const blob = new Blob([audioBufferToWav(buffer)], { type: "audio/wav" })

    this.blobUrl = URL.createObjectURL(blob)
    this.audio = new Audio(this.blobUrl)
    this.audio.loop = true
    this.audio.volume = volume
    this.audio.setAttribute("playsinline", "true")

    await this.audio.play()
    this.setupMediaSession(presetName)
    this._setupVisibilityHandler()
  }

  private _setupVisibilityHandler() {
    this._removeVisibilityHandler()
    this._visibilityHandler = () => {
      if (document.visibilityState === "visible" && this.audio?.paused) {
        this.audio.play().catch(() => {})
        if ("mediaSession" in navigator) {
          navigator.mediaSession.playbackState = "playing"
        }
      }
    }
    document.addEventListener("visibilitychange", this._visibilityHandler)
  }

  private _removeVisibilityHandler() {
    if (this._visibilityHandler) {
      document.removeEventListener("visibilitychange", this._visibilityHandler)
      this._visibilityHandler = null
    }
  }

  private setupMediaSession(presetName: string) {
    if (!("mediaSession" in navigator)) return
    navigator.mediaSession.metadata = new MediaMetadata({
      title: presetName,
      artist: "Reso",
      album: "바이노럴 비트",
      artwork: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml" }],
    })
    navigator.mediaSession.playbackState = "playing"
    navigator.mediaSession.setActionHandler("play", () => {
      this.audio?.play()
      navigator.mediaSession.playbackState = "playing"
    })
    navigator.mediaSession.setActionHandler("pause", () => {
      this.audio?.pause()
      navigator.mediaSession.playbackState = "paused"
    })
  }

  stop() {
    this._removeVisibilityHandler()
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = "none"
    }
    if (this.audio) {
      this.audio.pause()
      this.audio.src = ""
      this.audio = null
    }
    if (this.blobUrl) {
      URL.revokeObjectURL(this.blobUrl)
      this.blobUrl = null
    }
  }

  setVolume(volume: number) {
    if (this.audio) this.audio.volume = volume
  }

  isPlaying() {
    return this.audio !== null && !this.audio.paused
  }

  async fadeStop(durationMs = 300) {
    if (!this.audio) { this.stop(); return }
    const audio = this.audio
    const startVol = audio.volume
    const steps = 10
    const interval = durationMs / steps
    for (let i = 1; i <= steps; i++) {
      await new Promise<void>((r) => setTimeout(r, interval))
      audio.volume = Math.max(0, startVol * (1 - i / steps))
    }
    this.stop()
  }
}

let instance: BinauralEngine | null = null
export function getEngine(): BinauralEngine {
  if (!instance) instance = new BinauralEngine()
  return instance
}

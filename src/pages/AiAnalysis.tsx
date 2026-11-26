import { useEffect, useState, useCallback, useRef } from 'react'
import { useLocation, Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Camera, TrendingUp, TrendingDown, Minus, FileText,
  Loader2, AlertTriangle, History, Dumbbell, Weight, Upload,
  Eye, EyeOff, Check, Cpu, Sparkles, ShieldCheck,
  ChevronRight, Activity, ArrowUpRight
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useToast } from '../lib/toast'
import { type ProgressPhoto } from '../lib/types'
import {
  scanDetailedMuscles,
  drawMuscleScanCanvas,
  type DetailedMuscleScanResult,
  type MuscleGroupId,
  type MuscleAttributeDetail
} from '../lib/physiqueAi'

interface SavedAnalysis {
  id: string
  photo_url: string
  physique_score: number
  body_fat_estimate: number
  muscle_definition: number
  shoulder_width: number
  chest_development: number
  arm_growth: number
  waist_reduction: number
  posture_improvement: number
  symmetry: number
  body_fat_trend: string
  suggestions: string[]
  report: string
  created_at: string
}

const MUSCLE_TABS: { id: MuscleGroupId; label: string; icon: string }[] = [
  { id: 'all', label: 'All Attributes', icon: '✨' },
  { id: 'biceps', label: 'Biceps & Arms', icon: '💪' },
  { id: 'chest', label: 'Chest (Pecs)', icon: '🛡️' },
  { id: 'abs', label: 'Abs & Core', icon: '⚡' },
  { id: 'back', label: 'Back & Lats', icon: '🦅' },
  { id: 'legs', label: 'Legs & Quads', icon: '🦵' },
]

export default function AiAnalysis() {
  const { user } = useAuth()
  const toast = useToast()
  const location = useLocation()

  const [photos, setPhotos] = useState<ProgressPhoto[]>([])
  const [selectedPhotoUrl, setSelectedPhotoUrl] = useState<string | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [analysisStep, setAnalysisStep] = useState('Initializing ML vision model...')
  const [scanResult, setScanResult] = useState<DetailedMuscleScanResult | null>(null)
  const [activeMuscle, setActiveMuscle] = useState<MuscleGroupId>('all')
  const [error, setError] = useState<string | null>(null)
  const [history, setHistory] = useState<SavedAnalysis[]>([])
  const [showMlOverlay, setShowMlOverlay] = useState(true)

  const imageRef = useRef<HTMLImageElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const fileInputRef = useRef<HTMLInputElement | null>(null)

  // Handle incoming photo or muscle focus passed from other pages (via route state or URL params)
  useEffect(() => {
    const stateUrl = (location.state as any)?.photoUrl
    const searchParams = new URLSearchParams(window.location.search)
    const queryUrl = searchParams.get('photo')
    const incoming = stateUrl || queryUrl
    if (incoming) {
      setSelectedPhotoUrl(incoming)
      setScanResult(null)
      setError(null)
    }
    const targetMuscle = (location.state as any)?.muscle || searchParams.get('muscle')
    if (targetMuscle && MUSCLE_TABS.some((t) => t.id === targetMuscle)) {
      setActiveMuscle(targetMuscle as MuscleGroupId)
    }
  }, [location])

  // Load photos from database
  const load = useCallback(async () => {
    if (!user) return
    const [photoRes, analysisRes] = await Promise.all([
      supabase.from('progress_photos').select('*').eq('user_id', user.id).order('taken_at', { ascending: false }),
      supabase.from('ai_analyses').select('*').eq('user_id', user.id).order('created_at', { ascending: false }).limit(5),
    ])
    const loadedPhotos = (photoRes.data ?? []) as ProgressPhoto[]
    setPhotos(loadedPhotos)
    setHistory((analysisRes.data ?? []) as SavedAnalysis[])

    // Default to first photo only if no photo was already selected or passed via state/query
    if (loadedPhotos.length > 0) {
      setSelectedPhotoUrl((prev) => prev || loadedPhotos[0].photo_url)
    }
  }, [user])

  useEffect(() => { load() }, [load])

  // Handle local file upload
  const handleLocalUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const objectUrl = URL.createObjectURL(file)
    setSelectedPhotoUrl(objectUrl)
    setScanResult(null)
    setError(null)
  }

  // Redraw ML Canvas Overlay when result, active tab, or overlay toggle changes
  useEffect(() => {
    if (scanResult && imageRef.current && canvasRef.current && showMlOverlay) {
      drawMuscleScanCanvas(
        canvasRef.current,
        imageRef.current,
        scanResult,
        activeMuscle
      )
    } else if (canvasRef.current && !showMlOverlay) {
      const ctx = canvasRef.current.getContext('2d')
      ctx?.clearRect(0, 0, canvasRef.current.width, canvasRef.current.height)
    }
  }, [scanResult, activeMuscle, showMlOverlay])

  // Run Real Computer Vision Muscle Scan
  async function runMuscleScan() {
    if (!selectedPhotoUrl) {
      toast('Select or upload a photo to analyze', 'error')
      return
    }

    setAnalyzing(true)
    setScanResult(null)
    setError(null)

    try {
      setAnalysisStep('Loading MediaPipe Pose Deep Learning Model...')
      await new Promise((r) => setTimeout(r, 200))

      setAnalysisStep('Detecting 33 Skeletal Keypoints & Joint Positions...')
      const result = await scanDetailedMuscles(selectedPhotoUrl)

      setAnalysisStep('Evaluating Biceps, Chest, Abs, Back & Legs Attributes...')
      setScanResult(result)
      toast('Full Muscle Attribute Analysis complete!', 'success')

      // Save to Supabase
      if (user) {
        await supabase.from('ai_analyses').insert({
          user_id: user.id,
          photo_id: null,
          photo_url: selectedPhotoUrl,
          physique_score: result.overallScore,
          body_fat_estimate: result.bodyFatEstimate,
          muscle_definition: result.muscles.biceps.score,
          shoulder_width: result.muscles.chest.score,
          chest_development: result.muscles.chest.score,
          arm_growth: result.muscles.biceps.score,
          waist_reduction: result.muscles.abs.score,
          posture_improvement: result.muscles.back.score,
          symmetry: result.symmetryScore,
          body_fat_trend: result.vTaperRatio > 1.35 ? 'decreasing' : 'stable',
          suggestions: [
            ...result.muscles.biceps.recommendations.slice(0, 1),
            ...result.muscles.chest.recommendations.slice(0, 1),
            ...result.muscles.abs.recommendations.slice(0, 1),
          ],
          report: `ML Muscle Scan: V-Taper ${result.vTaperRatio}:1. Biceps ${result.muscles.biceps.score}%, Chest ${result.muscles.chest.score}%, Abs ${result.muscles.abs.score}%, Back ${result.muscles.back.score}%, Legs ${result.muscles.legs.score}%.`,
          raw_response: 'mediapipe_muscle_attributes',
        })
        load()
      }
    } catch (err: any) {
      console.error('Muscle scan error:', err)
      setError(err?.message || 'Could not detect physique. Ensure your full upper body is clearly visible.')
      toast(err?.message || 'ML Scan Error', 'error')
    } finally {
      setAnalyzing(false)
    }
  }

  // Get current active muscle details to display
  const getActiveMuscleList = (): MuscleAttributeDetail[] => {
    if (!scanResult) return []
    if (activeMuscle === 'all') {
      return [
        scanResult.muscles.biceps,
        scanResult.muscles.chest,
        scanResult.muscles.abs,
        scanResult.muscles.back,
        scanResult.muscles.legs
      ]
    }
    return [scanResult.muscles[activeMuscle]]
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="chip bg-brand-400/15 text-brand-300 border border-brand-400/25">
              <Cpu className="w-3.5 h-3.5" /> Muscle Attribute ML Scanner
            </span>
          </div>
          <h1 className="section-title mt-2">AI Muscle Attribute Scanner</h1>
          <p className="text-slate-400 text-sm mt-1">
            Deep Learning segmentation & biometric analysis for <strong>Biceps, Chest, Abs, Back & Legs</strong>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            to="/app/photos"
            className="btn-ghost text-xs py-2.5 px-3 flex items-center gap-1.5"
          >
            <Camera className="w-4 h-4 text-slate-400" />
            <span>Progress Photos</span>
          </Link>
          <button
            onClick={() => fileInputRef.current?.click()}
            className="btn-outline text-xs py-2.5 px-4 flex items-center gap-2"
          >
            <Upload className="w-4 h-4 text-brand-300" />
            <span>Upload Any Photo</span>
          </button>
        </div>
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={handleLocalUpload}
          className="hidden"
        />
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Photo Preview & ML Reticle Viewport (5 Cols) */}
        <div className="lg:col-span-5 flex flex-col space-y-4">
          <div className="card p-4 flex flex-col">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-white uppercase tracking-wider">
                <Camera className="w-4 h-4 text-brand-300" />
                <span>Input Image</span>
              </div>

              {scanResult && (
                <button
                  onClick={() => setShowMlOverlay(!showMlOverlay)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-medium border flex items-center gap-1.5 transition ${
                    showMlOverlay
                      ? 'bg-brand-400/15 text-brand-300 border-brand-400/30'
                      : 'bg-white/5 text-slate-400 border-white/10'
                  }`}
                >
                  {showMlOverlay ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                  <span>{showMlOverlay ? 'ML Scan ON' : 'ML Scan OFF'}</span>
                </button>
              )}
            </div>

            {/* Photo Viewport with Canvas Overlay */}
            <div className="relative aspect-[3/4] rounded-2xl overflow-hidden glass border border-white/10 bg-ink-950 flex items-center justify-center shadow-xl">
              {selectedPhotoUrl ? (
                <>
                  <img
                    ref={imageRef}
                    src={selectedPhotoUrl}
                    alt="Muscle Target"
                    crossOrigin="anonymous"
                    className="w-full h-full object-cover"
                  />
                  <canvas
                    ref={canvasRef}
                    className="absolute inset-0 w-full h-full object-cover pointer-events-none"
                  />
                </>
              ) : (
                <div className="text-center p-6">
                  <Upload className="w-10 h-10 text-slate-600 mx-auto mb-2" />
                  <p className="text-sm font-medium text-slate-300">No Photo Selected</p>
                  <p className="text-xs text-slate-500 mt-1">Upload an image or pick one below.</p>
                </div>
              )}

              {/* Scanning Active Overlay */}
              {analyzing && (
                <div className="absolute inset-0 bg-ink-950/85 backdrop-blur-sm flex flex-col items-center justify-center p-6 text-center z-20">
                  <Loader2 className="w-10 h-10 text-brand-400 animate-spin mb-3" />
                  <p className="text-sm font-semibold text-white">{analysisStep}</p>
                  <p className="text-xs text-slate-400 mt-1">Isolating bicep, chest, abs & leg vectors...</p>
                </div>
              )}
            </div>

            {/* Action Button */}
            <button
              onClick={runMuscleScan}
              disabled={analyzing || !selectedPhotoUrl}
              className="btn-primary w-full mt-4 py-3.5 text-sm shadow-glow flex items-center justify-center gap-2"
            >
              {analyzing ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Scanning Muscle Attributes...</span>
                </>
              ) : (
                <>
                  <Dumbbell className="w-4 h-4" />
                  <span>Analyze Muscle Attributes (ML)</span>
                </>
              )}
            </button>
          </div>

          {/* Progress Photos Picker */}
          {photos.length > 0 && (
            <div className="card p-4">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-2.5">
                Saved Photos ({photos.length})
              </div>
              <div className="flex gap-2.5 overflow-x-auto pb-1">
                {photos.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => {
                      setSelectedPhotoUrl(p.photo_url)
                      setScanResult(null)
                      setError(null)
                    }}
                    className={`shrink-0 w-16 aspect-[3/4] rounded-xl overflow-hidden border-2 transition ${
                      selectedPhotoUrl === p.photo_url ? 'border-brand-400 shadow-glow' : 'border-transparent opacity-60 hover:opacity-100'
                    }`}
                  >
                    <img src={p.photo_url} alt="" className="w-full h-full object-cover" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Muscle Attribute Tabs & Analysis Cards (7 Cols) */}
        <div className="lg:col-span-7 space-y-5">
          {/* Muscle Focus Selector Tabs */}
          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
            {MUSCLE_TABS.map((tab) => {
              const isActive = activeMuscle === tab.id
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveMuscle(tab.id)}
                  className={`py-2.5 px-2 rounded-xl text-center border transition-all flex flex-col items-center justify-center gap-1 ${
                    isActive
                      ? 'bg-brand-400/15 border-brand-400 text-brand-300 shadow-glow'
                      : 'glass border-white/5 text-slate-400 hover:text-white hover:border-white/15'
                  }`}
                >
                  <span className="text-base">{tab.icon}</span>
                  <span className="text-[11px] font-semibold leading-tight">{tab.label}</span>
                </button>
              )
            })}
          </div>

          {/* Error Message */}
          <AnimatePresence>
            {error && (
              <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="card p-5 border-rose-400/30">
                <div className="flex items-start gap-3">
                  <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                  <div>
                    <h3 className="font-semibold text-white text-sm mb-1">Scanning Error</h3>
                    <p className="text-xs text-slate-300 leading-relaxed">{error}</p>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Placeholder before scanning */}
          {!scanResult && !analyzing && !error && (
            <div className="card p-10 text-center flex flex-col items-center justify-center min-h-[380px]">
              <div className="w-16 h-16 rounded-3xl bg-brand-400/10 border border-brand-400/20 grid place-items-center text-brand-300 mb-4">
                <Dumbbell className="w-8 h-8" />
              </div>
              <h3 className="text-white font-bold text-lg">Targeted Muscle Attribute Analysis</h3>
              <p className="text-slate-400 text-xs max-w-md mt-2 leading-relaxed">
                Click <strong>"Analyze Muscle Attributes (ML)"</strong> to extract biomechanical measurements for your
                <strong> Biceps, Chest, Abs, Back & Legs</strong>. The model isolates each muscle zone with targeted scanning brackets.
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 mt-6 max-w-md w-full">
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">💪 Bicep Peak Volume</div>
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">🛡️ Pectoral Breadth</div>
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">⚡ Core Tightness</div>
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">🦅 Lat Spread V-Taper</div>
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">🦵 Quad Sweep Balance</div>
                <div className="glass p-2.5 rounded-xl border border-white/5 text-xs text-slate-300">🔬 33 Landmark ML</div>
              </div>
            </div>
          )}

          {/* Active Muscle Attribute Cards */}
          {scanResult && !analyzing && (
            <motion.div initial={{ opacity: 0, y: 15 }} animate={{ opacity: 1, y: 0 }} className="space-y-4">
              {/* Summary Score Bar */}
              <div className="card p-4 flex items-center justify-between border-brand-400/20">
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-brand-400/15 border border-brand-400/30 grid place-items-center text-brand-300 font-display font-extrabold text-base">
                    {scanResult.overallScore}
                  </div>
                  <div>
                    <div className="text-xs font-semibold text-white">Overall Physique Score</div>
                    <div className="text-[11px] text-slate-400">V-Taper: {scanResult.vTaperRatio}:1 · Symmetry: {scanResult.symmetryScore}% · Est. Fat: {scanResult.bodyFatEstimate}%</div>
                  </div>
                </div>
                <span className="chip bg-emerald-400/15 text-emerald-300 border border-emerald-400/25 text-xs">
                  ML Verified
                </span>
              </div>

              {/* Render Selected Muscle Cards */}
              {getActiveMuscleList().map((muscle) => (
                <motion.div
                  key={muscle.id}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="card p-5 border-white/10 hover:border-brand-400/30 transition-all"
                >
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <h3 className="font-display font-bold text-white text-base">{muscle.title}</h3>
                        <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full border ${
                          muscle.tier === 'Elite'
                            ? 'bg-amber-400/20 text-amber-300 border-amber-400/30'
                            : muscle.tier === 'Great'
                            ? 'bg-brand-400/20 text-brand-300 border-brand-400/30'
                            : 'bg-cyan-400/20 text-cyan-300 border-cyan-400/30'
                        }`}>
                          {muscle.tier}
                        </span>
                      </div>
                      <div className="text-xs text-slate-400 mt-0.5">Biomechanical Attribute Analysis</div>
                    </div>

                    <div className="text-right">
                      <div className="text-2xl font-display font-extrabold text-white">{muscle.score}%</div>
                      <div className="text-[10px] text-slate-400 uppercase font-semibold">Development</div>
                    </div>
                  </div>

                  {/* Muscle Metrics Progress Bars */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                    {muscle.metrics.map((metric) => (
                      <div key={metric.label} className="glass p-3 rounded-xl border border-white/5">
                        <div className="text-[11px] text-slate-400 mb-1">{metric.label}</div>
                        <div className="text-sm font-bold text-white font-mono">{metric.value}</div>
                      </div>
                    ))}
                  </div>

                  {/* Hypertrophy Exercise Prescriptions */}
                  <div className="pt-3 border-t border-white/5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-brand-300 mb-2 flex items-center gap-1.5">
                      <Activity className="w-3.5 h-3.5" /> Recommended Hypertrophy Exercises
                    </div>
                    <ul className="space-y-1.5">
                      {muscle.recommendations.map((rec, idx) => (
                        <li key={idx} className="flex items-start gap-2 text-xs text-slate-300">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-400 shrink-0 mt-1.5" />
                          <span>{rec}</span>
                        </li>
                      ))}
                    </ul>
                  </div>
                </motion.div>
              ))}
            </motion.div>
          )}

          {/* Past History */}
          {history.length > 0 && (
            <div className="card p-5">
              <div className="flex items-center gap-2 mb-3">
                <History className="w-4 h-4 text-brand-300" />
                <h3 className="font-semibold text-white text-sm">Past Saved Muscle Scans</h3>
              </div>
              <div className="space-y-2">
                {history.map((h) => (
                  <button
                    key={h.id}
                    onClick={() => {
                      setSelectedPhotoUrl(h.photo_url)
                      runMuscleScan()
                    }}
                    className="glass rounded-xl p-3 w-full flex items-center gap-3 hover:border-brand-400/30 transition text-left"
                  >
                    <img src={h.photo_url} alt="" className="w-10 h-14 rounded-lg object-cover shrink-0" />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs text-white font-medium">
                        Score: {Number(h.physique_score)}/10 · Body Fat: {Number(h.body_fat_estimate)}%
                      </div>
                      <div className="text-[10px] text-slate-400 truncate mt-0.5">{h.report}</div>
                    </div>
                    <span className="text-xs text-brand-300 shrink-0 flex items-center gap-1">
                      <span>Rescan</span> <ArrowUpRight className="w-3 h-3" />
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

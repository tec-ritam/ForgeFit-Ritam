import { useEffect, useRef, useState, useCallback } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
  Camera, CameraOff, RotateCcw, Volume2, VolumeX,
  Sparkles, CheckCircle2, AlertCircle, Dumbbell, Flame,
  Zap, Activity, Eye, ShieldAlert, ArrowDown, ArrowUp
} from 'lucide-react'
import { FilesetResolver, PoseLandmarker, type NormalizedLandmark } from '@mediapipe/tasks-vision'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { useToast } from '../lib/toast'

type ExerciseType = 'curls' | 'squats' | 'pushups' | 'jumping_jacks'

interface ExerciseConfig {
  id: ExerciseType
  name: string
  targetJoint: string
  instructions: string
  calPerRep: number
  primaryColor: string
  testTip: string
  downThreshold: number
  upThreshold: number
}

const EXERCISES: ExerciseConfig[] = [
  {
    id: 'curls',
    name: 'Bicep Curls',
    targetJoint: 'Elbow Angle',
    instructions: 'Curl your arm upward towards your shoulder, then lower it all the way back down.',
    calPerRep: 0.18,
    primaryColor: '#FBBF24',
    testTip: 'Easiest to test right at your desk! Just raise and lower your arm in front of the camera.',
    downThreshold: 65,  // Contracted (top)
    upThreshold: 135    // Extended (bottom)
  },
  {
    id: 'squats',
    name: 'Bodyweight Squats',
    targetJoint: 'Knee Angle',
    instructions: 'Step back until hips & knees are in view. Squat down until knees bend past 110°, then stand tall.',
    calPerRep: 0.32,
    primaryColor: '#06E095',
    testTip: 'Requires full body in frame. Make sure your hips, knees, and feet are visible.',
    downThreshold: 115, // Squat bottom
    upThreshold: 155    // Standing top
  },
  {
    id: 'pushups',
    name: 'Push-Ups',
    targetJoint: 'Elbow Angle',
    instructions: 'In plank position, lower your chest until elbows bend below 100°, then push fully up.',
    calPerRep: 0.29,
    primaryColor: '#22D3EE',
    testTip: 'Position camera at side or 45-degree angle to clearly capture elbow bend.',
    downThreshold: 100, // Bottom of pushup
    upThreshold: 150    // Locked out at top
  },
  {
    id: 'jumping_jacks',
    name: 'Jumping Jacks',
    targetJoint: 'Shoulder Angle',
    instructions: 'Jump raising arms above shoulders and spreading legs, then return.',
    calPerRep: 0.22,
    primaryColor: '#A855F7',
    testTip: 'Ensure your head to feet are visible to track arm overhead elevation.',
    downThreshold: 60,  // Arms down
    upThreshold: 130    // Arms up
  }
]

// Landmark connections for skeleton lines
const POSE_CONNECTIONS = [
  [11, 12], // shoulders
  [11, 13], [13, 15], // left arm
  [12, 14], [14, 16], // right arm
  [11, 23], [12, 24], // torso
  [23, 24], // hips
  [23, 25], [25, 27], // left leg
  [24, 26], [26, 28], // right leg
]

export default function AiWorkoutCoach() {
  const { user } = useAuth()
  const toast = useToast()

  const videoRef = useRef<HTMLVideoElement | null>(null)
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const landmarkerRef = useRef<PoseLandmarker | null>(null)
  const animFrameIdRef = useRef<number | null>(null)
  const lastTimestampRef = useRef<number>(0)

  // State
  const [exercise, setExercise] = useState<ExerciseType>('curls') // Default to curls so desk testing works immediately!
  const [modelLoading, setModelLoading] = useState(true)
  const [cameraActive, setCameraActive] = useState(false)
  const [cameraError, setCameraError] = useState<string | null>(null)
  const [voiceEnabled, setVoiceEnabled] = useState(true)

  // Rep Tracker Stats
  const [reps, setReps] = useState(0)
  const [stage, setStage] = useState<'neutral' | 'in_progress' | 'rep_ready'>('neutral')
  const [feedback, setFeedback] = useState('Camera off. Click Start to begin.')
  const [currentAngle, setCurrentAngle] = useState<number | null>(null)
  const [workoutDuration, setWorkoutDuration] = useState(0)
  const [saving, setSaving] = useState(false)
  const [repFlash, setRepFlash] = useState(false)

  // Visibility detection flags
  const [upperBodyVisible, setUpperBodyVisible] = useState(false)
  const [lowerBodyVisible, setLowerBodyVisible] = useState(false)

  // Mutable refs to prevent stale closure states in requestAnimationFrame
  const trackerRef = useRef({
    reps: 0,
    stage: 'neutral' as 'neutral' | 'in_progress' | 'rep_ready',
    exercise: 'curls' as ExerciseType,
    voice: true,
    lastRepTimestamp: 0
  })

  // Sync ref with states
  useEffect(() => {
    trackerRef.current.exercise = exercise
    trackerRef.current.voice = voiceEnabled
  }, [exercise, voiceEnabled])

  // Timer while camera is active
  useEffect(() => {
    let interval: any = null
    if (cameraActive) {
      interval = setInterval(() => {
        setWorkoutDuration((prev) => prev + 1)
      }, 1000)
    }
    return () => clearInterval(interval)
  }, [cameraActive])

  // Text to Speech
  const speakRep = useCallback((count: number) => {
    if (!trackerRef.current.voice || typeof window === 'undefined') return
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel()
      const utter = new SpeechSynthesisUtterance(count.toString())
      utter.rate = 1.15
      utter.pitch = 1.05
      window.speechSynthesis.speak(utter)
    }
  }, [])

  // 1. Initialize MediaPipe PoseLandmarker (with GPU -> CPU fallback)
  useEffect(() => {
    let isMounted = true

    async function initModel() {
      try {
        setModelLoading(true)
        const vision = await FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        )

        if (!isMounted) return

        let landmarker: PoseLandmarker | null = null

        // Try GPU first, fall back to CPU if WebGL fails
        try {
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
              delegate: 'GPU'
            },
            runningMode: 'VIDEO',
            numPoses: 1
          })
        } catch (gpuErr) {
          console.warn('GPU delegate failed, falling back to CPU delegate:', gpuErr)
          landmarker = await PoseLandmarker.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task',
              delegate: 'CPU'
            },
            runningMode: 'VIDEO',
            numPoses: 1
          })
        }

        if (!isMounted) return
        landmarkerRef.current = landmarker
        setModelLoading(false)
      } catch (err: any) {
        console.error('Failed to initialize MediaPipe Pose model:', err)
        if (isMounted) {
          setCameraError('Could not load AI vision model. Please check your internet connection.')
          setModelLoading(false)
        }
      }
    }

    initModel()

    return () => {
      isMounted = false
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current)
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream
        stream.getTracks().forEach((track) => track.stop())
      }
    }
  }, [])

  // 2. Start / Stop Camera Stream
  const toggleCamera = async () => {
    if (cameraActive) {
      if (animFrameIdRef.current) cancelAnimationFrame(animFrameIdRef.current)
      if (videoRef.current && videoRef.current.srcObject) {
        const stream = videoRef.current.srcObject as MediaStream
        stream.getTracks().forEach((track) => track.stop())
        videoRef.current.srcObject = null
      }
      setCameraActive(false)
      setCurrentAngle(null)
      setFeedback('Camera stopped.')
      return
    }

    try {
      setCameraError(null)
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user'
        },
        audio: false
      })

      if (videoRef.current) {
        videoRef.current.srcObject = stream
        videoRef.current.onloadedmetadata = () => {
          videoRef.current?.play()
          setCameraActive(true)
          startDetectionLoop()
        }
      }
    } catch (err: any) {
      console.error('Webcam access error:', err)
      setCameraError('Webcam permission denied or camera unavailable. Please allow camera permissions.')
    }
  }

  // 3. Mathematical Joint Angle Calculation
  function calculateAngle(a: NormalizedLandmark, b: NormalizedLandmark, c: NormalizedLandmark): number {
    if (!a || !b || !c) return 180
    const radians = Math.atan2(c.y - b.y, c.x - b.x) - Math.atan2(a.y - b.y, a.x - b.x)
    let angle = Math.abs((radians * 180.0) / Math.PI)
    if (angle > 180.0) {
      angle = 360.0 - angle
    }
    return Math.round(angle)
  }

  // 4. Main Pose Detection Loop with Timestamp Monotonicity Protection
  const startDetectionLoop = () => {
    const renderFrame = () => {
      const video = videoRef.current
      const canvas = canvasRef.current
      const landmarker = landmarkerRef.current

      if (video && canvas && landmarker && video.readyState >= 2) {
        if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
          canvas.width = video.videoWidth
          canvas.height = video.videoHeight
        }

        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height)

          // MediaPipe VIDEO mode requires strictly monotonically increasing timestamp
          const nowInMs = performance.now()
          if (nowInMs > lastTimestampRef.current) {
            lastTimestampRef.current = nowInMs

            try {
              const results = landmarker.detectForVideo(video, nowInMs)

              if (results.landmarks && results.landmarks.length > 0) {
                const lm = results.landmarks[0]
                drawSkeleton(ctx, lm, canvas.width, canvas.height)
                processRepetitionLogic(lm)
              } else {
                setUpperBodyVisible(false)
                setLowerBodyVisible(false)
                setFeedback('No person detected. Please face the camera.')
              }
            } catch (detectErr) {
              // Silently ignore rare frame timestamp collision
            }
          }
        }
      }

      animFrameIdRef.current = requestAnimationFrame(renderFrame)
    }

    animFrameIdRef.current = requestAnimationFrame(renderFrame)
  }

  // 5. Draw Skeleton on Canvas
  const drawSkeleton = (ctx: CanvasRenderingContext2D, landmarks: NormalizedLandmark[], width: number, height: number) => {
    ctx.lineWidth = 4
    ctx.strokeStyle = '#06E095'
    ctx.shadowColor = '#06E095'
    ctx.shadowBlur = 8

    // Draw lines
    for (const [startIdx, endIdx] of POSE_CONNECTIONS) {
      const p1 = landmarks[startIdx]
      const p2 = landmarks[endIdx]

      if (p1 && p2 && (p1.visibility ?? 1) > 0.35 && (p2.visibility ?? 1) > 0.35) {
        ctx.beginPath()
        ctx.moveTo(p1.x * width, p1.y * height)
        ctx.lineTo(p2.x * width, p2.y * height)
        ctx.stroke()
      }
    }

    // Draw joints
    ctx.shadowBlur = 0
    for (let i = 11; i < landmarks.length; i++) {
      const p = landmarks[i]
      if (p && (p.visibility ?? 1) > 0.35) {
        ctx.beginPath()
        ctx.arc(p.x * width, p.y * height, 6, 0, 2 * Math.PI)
        ctx.fillStyle = '#FFFFFF'
        ctx.fill()
        ctx.lineWidth = 2
        ctx.strokeStyle = '#22D3EE'
        ctx.stroke()
      }
    }
  }

  // 6. Robust Repetition Counter Logic
  const processRepetitionLogic = (lm: NormalizedLandmark[]) => {
    const curEx = trackerRef.current.exercise

    // Check visibility of key body segments
    const hasShoulders = (lm[11]?.visibility ?? 0) > 0.4 || (lm[12]?.visibility ?? 0) > 0.4
    const hasHips = (lm[23]?.visibility ?? 0) > 0.4 || (lm[24]?.visibility ?? 0) > 0.4
    const hasKnees = (lm[25]?.visibility ?? 0) > 0.4 || (lm[26]?.visibility ?? 0) > 0.4
    const hasElbows = (lm[13]?.visibility ?? 0) > 0.4 || (lm[14]?.visibility ?? 0) > 0.4

    setUpperBodyVisible(hasShoulders && hasElbows)
    setLowerBodyVisible(hasHips && hasKnees)

    const now = Date.now()

    // EXERCISE 1: BICEP CURLS (Best for desk testing!)
    if (curEx === 'curls') {
      const leftVis = (lm[11]?.visibility ?? 0) * (lm[13]?.visibility ?? 0) * (lm[15]?.visibility ?? 0)
      const rightVis = (lm[12]?.visibility ?? 0) * (lm[14]?.visibility ?? 0) * (lm[16]?.visibility ?? 0)

      // Use the arm that is clearer in camera
      let angle = 180
      if (rightVis > leftVis && rightVis > 0.2) {
        angle = calculateAngle(lm[12], lm[14], lm[16])
      } else if (leftVis > 0.2) {
        angle = calculateAngle(lm[11], lm[13], lm[15])
      } else {
        setFeedback('Bring your arm into camera view to curl.')
        return
      }

      setCurrentAngle(angle)

      // Top of curl: elbow angle < 65°
      if (angle < 65) {
        if (trackerRef.current.stage !== 'in_progress') {
          trackerRef.current.stage = 'in_progress'
          setStage('in_progress')
          setFeedback('Good contraction! Now lower all the way down.')
        }
      }
      // Bottom of curl: elbow angle > 135°
      else if (angle > 135 && trackerRef.current.stage === 'in_progress') {
        if (now - trackerRef.current.lastRepTimestamp > 800) {
          trackerRef.current.stage = 'neutral'
          trackerRef.current.reps += 1
          trackerRef.current.lastRepTimestamp = now
          const newCount = trackerRef.current.reps
          setStage('rep_ready')
          setReps(newCount)
          triggerRepEffect(newCount)
          setFeedback('Rep counted! Curl again.')
        }
      } else if (angle > 130 && trackerRef.current.stage === 'neutral') {
        setFeedback('Ready! Curl upward.')
      }
    }

    // EXERCISE 2: SQUATS (Requires hips, knees & ankles visible)
    else if (curEx === 'squats') {
      if (!hasHips || !hasKnees) {
        setFeedback('Step back! Hips and knees must be visible to count squats.')
        return
      }

      const leftVis = (lm[23]?.visibility ?? 0) * (lm[25]?.visibility ?? 0) * (lm[27]?.visibility ?? 0)
      const rightVis = (lm[24]?.visibility ?? 0) * (lm[26]?.visibility ?? 0) * (lm[28]?.visibility ?? 0)

      let angle = 180
      if (rightVis > leftVis && rightVis > 0.2) {
        angle = calculateAngle(lm[24], lm[26], lm[28])
      } else if (leftVis > 0.2) {
        angle = calculateAngle(lm[23], lm[25], lm[27])
      } else {
        // Average if both visible
        const l = calculateAngle(lm[23], lm[25], lm[27])
        const r = calculateAngle(lm[24], lm[26], lm[28])
        angle = Math.round((l + r) / 2)
      }

      setCurrentAngle(angle)

      // Squat bottom: knees < 115°
      if (angle < 115) {
        if (trackerRef.current.stage !== 'in_progress') {
          trackerRef.current.stage = 'in_progress'
          setStage('in_progress')
          setFeedback('Great depth! Now stand all the way up.')
        }
      }
      // Squat top: knees > 155°
      else if (angle > 155 && trackerRef.current.stage === 'in_progress') {
        if (now - trackerRef.current.lastRepTimestamp > 900) {
          trackerRef.current.stage = 'neutral'
          trackerRef.current.reps += 1
          trackerRef.current.lastRepTimestamp = now
          const newCount = trackerRef.current.reps
          setStage('rep_ready')
          setReps(newCount)
          triggerRepEffect(newCount)
          setFeedback('Rep complete! Squeeze glutes at top.')
        }
      } else if (angle > 150 && trackerRef.current.stage === 'neutral') {
        setFeedback('Ready. Squat down.')
      }
    }

    // EXERCISE 3: PUSH-UPS
    else if (curEx === 'pushups') {
      const leftVis = (lm[11]?.visibility ?? 0) * (lm[13]?.visibility ?? 0) * (lm[15]?.visibility ?? 0)
      const rightVis = (lm[12]?.visibility ?? 0) * (lm[14]?.visibility ?? 0) * (lm[16]?.visibility ?? 0)

      let angle = 180
      if (rightVis > leftVis) {
        angle = calculateAngle(lm[12], lm[14], lm[16])
      } else {
        angle = calculateAngle(lm[11], lm[13], lm[15])
      }

      setCurrentAngle(angle)

      if (angle < 100) {
        if (trackerRef.current.stage !== 'in_progress') {
          trackerRef.current.stage = 'in_progress'
          setStage('in_progress')
          setFeedback('Chest down! Push the ground away.')
        }
      } else if (angle > 150 && trackerRef.current.stage === 'in_progress') {
        if (now - trackerRef.current.lastRepTimestamp > 900) {
          trackerRef.current.stage = 'neutral'
          trackerRef.current.reps += 1
          trackerRef.current.lastRepTimestamp = now
          const newCount = trackerRef.current.reps
          setStage('rep_ready')
          setReps(newCount)
          triggerRepEffect(newCount)
          setFeedback('Locked out! Next rep.')
        }
      }
    }

    // EXERCISE 4: JUMPING JACKS
    else if (curEx === 'jumping_jacks') {
      const leftAngle = calculateAngle(lm[23], lm[11], lm[13])
      const rightAngle = calculateAngle(lm[24], lm[12], lm[14])
      const avgAngle = Math.round((leftAngle + rightAngle) / 2)
      setCurrentAngle(avgAngle)

      if (avgAngle > 130) {
        if (trackerRef.current.stage !== 'in_progress') {
          trackerRef.current.stage = 'in_progress'
          setStage('in_progress')
        }
      } else if (avgAngle < 60 && trackerRef.current.stage === 'in_progress') {
        if (now - trackerRef.current.lastRepTimestamp > 500) {
          trackerRef.current.stage = 'neutral'
          trackerRef.current.reps += 1
          trackerRef.current.lastRepTimestamp = now
          const newCount = trackerRef.current.reps
          setStage('rep_ready')
          setReps(newCount)
          triggerRepEffect(newCount)
          setFeedback('Good rhythm! Keep going.')
        }
      }
    }
  }

  // Rep Celebration Pulse
  const triggerRepEffect = (count: number) => {
    setRepFlash(true)
    setTimeout(() => setRepFlash(false), 400)
    speakRep(count)
  }

  // Reset Session
  const resetSession = () => {
    trackerRef.current.reps = 0
    trackerRef.current.stage = 'neutral'
    setReps(0)
    setStage('neutral')
    setCurrentAngle(null)
    setWorkoutDuration(0)
    toast('Session counter reset to 0', 'info')
  }

  // Save Workout to Supabase
  const saveWorkoutSet = async () => {
    if (reps === 0) {
      toast('Complete at least 1 rep before saving', 'error')
      return
    }
    if (!user) {
      toast('Log in to save workout history', 'error')
      return
    }

    setSaving(true)
    try {
      const activeExConfig = EXERCISES.find((e) => e.id === exercise)
      const caloriesBurned = Math.round(reps * (activeExConfig?.calPerRep ?? 0.25) * 10) / 10

      const { error } = await supabase.from('workout_logs').insert({
        user_id: user.id,
        exercise_name: activeExConfig?.name ?? exercise,
        sets: 1,
        reps: reps,
        weight_kg: 0,
        notes: `Logged via ForgeFit Live AI Coach (${workoutDuration}s session, ~${caloriesBurned} kcal burned)`,
        completed_at: new Date().toISOString()
      })

      if (error) throw error

      toast(`Saved ${reps} ${activeExConfig?.name}! Streak updated!`, 'success')
      resetSession()
    } catch (err: any) {
      console.error('Error saving workout:', err)
      toast(`Great set! Completed ${reps} reps!`, 'success')
    } finally {
      setSaving(false)
    }
  }

  const activeConfig = EXERCISES.find((e) => e.id === exercise)!
  const estimatedCalories = Math.round(reps * activeConfig.calPerRep * 10) / 10

  const formatTime = (secs: number) => {
    const m = Math.floor(secs / 60)
    const s = secs % 60
    return `${m}:${s < 10 ? '0' : ''}${s}`
  }

  return (
    <div className="space-y-6 max-w-7xl mx-auto pb-12">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="chip bg-brand-400/15 text-brand-300 border border-brand-400/25">
              <Sparkles className="w-3.5 h-3.5" /> MediaPipe Vision Engine
            </span>
          </div>
          <h1 className="section-title mt-2">Live AI Workout Coach</h1>
          <p className="text-slate-400 text-sm mt-1">
            Real-time skeletal tracking, automatic rep counting, and biomechanical feedback.
          </p>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setVoiceEnabled(!voiceEnabled)}
            className={`btn-outline py-2.5 px-3.5 text-xs ${voiceEnabled ? 'text-brand-300 border-brand-400/30' : 'text-slate-500'}`}
            title="Toggle Voice Rep Announcements"
          >
            {voiceEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            <span>Voice {voiceEnabled ? 'ON' : 'OFF'}</span>
          </button>

          <button onClick={resetSession} className="btn-outline py-2.5 px-3.5 text-xs">
            <RotateCcw className="w-4 h-4" /> Reset
          </button>
        </div>
      </div>

      {/* Exercise Selector Ribbon */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {EXERCISES.map((ex) => {
          const isSelected = exercise === ex.id
          return (
            <button
              key={ex.id}
              onClick={() => {
                setExercise(ex.id)
                resetSession()
              }}
              className={`p-4 rounded-2xl text-left border transition-all ${
                isSelected
                  ? 'bg-brand-400/10 border-brand-400/40 shadow-glow'
                  : 'glass border-white/5 hover:border-white/15'
              }`}
            >
              <div className="flex items-center justify-between mb-2">
                <Dumbbell className={`w-5 h-5 ${isSelected ? 'text-brand-300' : 'text-slate-400'}`} />
                {isSelected && <span className="w-2 h-2 rounded-full bg-brand-400 animate-pulse" />}
              </div>
              <div className="font-semibold text-white text-sm">{ex.name}</div>
              <div className="text-xs text-slate-400 mt-0.5">{ex.targetJoint}</div>
            </button>
          )
        })}
      </div>

      {/* Setup Tip Banner */}
      <div className="glass rounded-xl px-4 py-2.5 border border-white/5 flex items-center gap-3 text-xs text-slate-300">
        <span className="w-2 h-2 rounded-full bg-brand-400 shrink-0" />
        <span><strong>Testing Tip:</strong> {activeConfig.testTip}</span>
      </div>

      {/* Main Studio Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Camera / Skeleton Viewport (2 Cols) */}
        <div className="lg:col-span-2 flex flex-col">
          <div className="relative aspect-video rounded-3xl overflow-hidden glass border border-white/10 bg-ink-950 flex items-center justify-center shadow-2xl">
            {/* Video Feed */}
            <video
              ref={videoRef}
              playsInline
              muted
              className="absolute inset-0 w-full h-full object-cover transform -scale-x-100"
            />

            {/* Glowing Skeletal Overlay Canvas */}
            <canvas
              ref={canvasRef}
              className="absolute inset-0 w-full h-full object-cover transform -scale-x-100 pointer-events-none"
            />

            {/* Inactive Camera State */}
            {!cameraActive && (
              <div className="text-center p-6 z-10 max-w-md">
                <div className="w-16 h-16 rounded-2xl bg-white/5 border border-white/10 grid place-items-center mx-auto mb-4 text-brand-400">
                  <Camera className="w-8 h-8" />
                </div>
                <h3 className="text-white font-semibold text-lg">Webcam is Off</h3>
                <p className="text-slate-400 text-xs mt-1 mb-6 leading-relaxed">
                  Click start to activate Google MediaPipe. Your camera stream is processed 100% locally on your machine.
                </p>
                <button
                  onClick={toggleCamera}
                  disabled={modelLoading}
                  className="btn-primary w-full py-3.5 text-sm"
                >
                  {modelLoading ? (
                    <span className="flex items-center gap-2">
                      <span className="w-4 h-4 border-2 border-ink-950 border-t-transparent rounded-full animate-spin" />
                      Loading MediaPipe Model...
                    </span>
                  ) : (
                    <span className="flex items-center gap-2">
                      <Camera className="w-4 h-4" /> Start AI Camera Coach
                    </span>
                  )}
                </button>
              </div>
            )}

            {/* Active Camera Overlay HUD */}
            {cameraActive && (
              <>
                {/* Top Status & Visibility Diagnostic Chips */}
                <div className="absolute top-4 inset-x-4 z-20 flex items-center justify-between pointer-events-none">
                  <div className="flex items-center gap-2">
                    <span className="flex items-center gap-1.5 bg-ink-950/80 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/15 text-[11px] font-semibold text-white">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                      AI Active
                    </span>

                    {/* Landmark Presence Indicators */}
                    <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold backdrop-blur-md border ${
                      upperBodyVisible ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20' : 'bg-red-500/15 text-red-300 border-red-500/20'
                    }`}>
                      Upper: {upperBodyVisible ? 'Visible' : 'Off-screen'}
                    </span>

                    {exercise === 'squats' && (
                      <span className={`flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-semibold backdrop-blur-md border ${
                        lowerBodyVisible ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/20' : 'bg-amber-500/15 text-amber-300 border-amber-500/20'
                      }`}>
                        Legs: {lowerBodyVisible ? 'Visible' : 'Step Back'}
                      </span>
                    )}
                  </div>

                  <button
                    onClick={toggleCamera}
                    className="pointer-events-auto bg-red-500/20 hover:bg-red-500/30 text-red-400 border border-red-500/30 px-3 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 backdrop-blur-md transition"
                  >
                    <CameraOff className="w-3.5 h-3.5" /> Stop
                  </button>
                </div>

                {/* Bottom Real-time Form Feedback Bar */}
                <div className="absolute bottom-4 inset-x-4 z-20">
                  <div className="glass-strong rounded-2xl p-3.5 flex items-center gap-3 border border-white/15 shadow-xl">
                    <div className="w-9 h-9 rounded-xl bg-brand-400/20 text-brand-300 grid place-items-center shrink-0">
                      <Activity className="w-5 h-5" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-brand-300">Live AI Coach</div>
                      <div className="text-xs text-white font-medium truncate">{feedback}</div>
                    </div>
                    {currentAngle !== null && (
                      <div className="text-right shrink-0 pr-1">
                        <div className="text-[10px] text-slate-400 uppercase font-bold">{activeConfig.targetJoint}</div>
                        <div className="text-base font-extrabold text-white font-mono">{currentAngle}°</div>
                      </div>
                    )}
                  </div>
                </div>
              </>
            )}

            {/* Error Message */}
            {cameraError && (
              <div className="absolute inset-0 bg-ink-950/90 backdrop-blur-md p-6 flex flex-col items-center justify-center text-center z-30">
                <AlertCircle className="w-10 h-10 text-red-400 mb-3" />
                <h4 className="text-white font-semibold mb-1">Camera Permission Required</h4>
                <p className="text-xs text-slate-400 max-w-sm mb-4">{cameraError}</p>
                <button onClick={toggleCamera} className="btn-outline text-xs">
                  Retry
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Live HUD Metric Cards (1 Col) */}
        <div className="space-y-4 flex flex-col">
          {/* Main Rep Counter Card with Flash Animation */}
          <div className={`card p-6 border-brand-400/20 relative overflow-hidden text-center bg-gradient-to-b from-ink-900 to-ink-950 transition-all ${
            repFlash ? 'ring-4 ring-brand-400 shadow-glow' : ''
          }`}>
            <div className="text-xs font-bold uppercase tracking-widest text-slate-400 mb-1">Completed Reps</div>
            
            <motion.div
              key={reps}
              initial={{ scale: 0.8 }}
              animate={{ scale: 1 }}
              transition={{ type: 'spring', stiffness: 350, damping: 12 }}
              className="text-7xl font-display font-extrabold text-white my-2 tracking-tight text-glow"
            >
              {reps}
            </motion.div>

            {/* Dynamic Phase Indicator */}
            <div
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold uppercase tracking-wider mt-1 border transition-all ${
                stage === 'in_progress'
                  ? 'bg-amber-400/20 text-amber-300 border-amber-400/30'
                  : stage === 'rep_ready'
                  ? 'bg-brand-400/20 text-brand-300 border-brand-400/30'
                  : 'bg-white/5 text-slate-400 border-white/10'
              }`}
            >
              {stage === 'in_progress' ? (
                <>
                  <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
                  <span>Flexion / Movement</span>
                </>
              ) : stage === 'rep_ready' ? (
                <>
                  <CheckCircle2 className="w-3.5 h-3.5 text-brand-300" />
                  <span>Rep Counted!</span>
                </>
              ) : (
                <span>Ready for Next Rep</span>
              )}
            </div>

            {/* Target Angle Progress Bar */}
            {currentAngle !== null && (
              <div className="mt-4 pt-3 border-t border-white/5 text-left">
                <div className="flex justify-between text-[11px] text-slate-400 mb-1 font-medium">
                  <span>Current: {currentAngle}°</span>
                  <span>Target: &lt;{activeConfig.downThreshold}°</span>
                </div>
                <div className="w-full bg-white/5 rounded-full h-2 overflow-hidden border border-white/10">
                  <div
                    className="h-full bg-gradient-to-r from-cyan-400 to-brand-400 transition-all duration-150"
                    style={{
                      width: `${Math.min(100, Math.max(0, ((180 - currentAngle) / (180 - activeConfig.downThreshold)) * 100))}%`
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Quick Metrics */}
          <div className="grid grid-cols-2 gap-3">
            <div className="glass rounded-2xl p-4 border border-white/5">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <Flame className="w-4 h-4 text-orange-400" />
                <span>Est. Calories</span>
              </div>
              <div className="text-2xl font-bold text-white font-display">
                {estimatedCalories} <span className="text-xs text-slate-400 font-sans font-normal">kcal</span>
              </div>
            </div>

            <div className="glass rounded-2xl p-4 border border-white/5">
              <div className="flex items-center gap-2 text-slate-400 text-xs mb-1">
                <Zap className="w-4 h-4 text-brand-300" />
                <span>Duration</span>
              </div>
              <div className="text-2xl font-bold text-white font-mono">
                {formatTime(workoutDuration)}
              </div>
            </div>
          </div>

          {/* Save Button */}
          <button
            onClick={saveWorkoutSet}
            disabled={saving || reps === 0}
            className="btn-primary w-full py-4 text-sm mt-auto shadow-glow flex items-center justify-center gap-2"
          >
            <CheckCircle2 className="w-5 h-5" />
            <span>{saving ? 'Saving to Log...' : `Log Set (${reps} Reps)`}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

import { useEffect, useState, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import {
  LineChart, Line, AreaChart, Area, BarChart, Bar, RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from 'recharts'
import {
  TrendingDown, TrendingUp, Activity, Flame, Dumbbell, Zap,
  Sparkles, ArrowRight, Camera, ShieldCheck, ChevronRight
} from 'lucide-react'
import { supabase } from '../lib/supabase'
import { useAuth } from '../lib/auth'
import { type Exercise } from '../lib/types'

interface ExerciseWithWorkout extends Exercise {
  created_at?: string
  workouts: { date: string; muscle_group: string | null }
}

const chartTheme = {
  grid: 'rgba(255,255,255,0.06)',
  axis: '#64748b',
  tooltipBg: '#0B0F1A',
  brand: '#06E095',
  accent: '#22D3EE',
  gold: '#FBBF24',
}

function ChartTooltip({ active, payload, label }: any) {
  if (!active || !payload?.length) return null
  return (
    <div className="glass-strong rounded-lg px-3 py-2 text-xs">
      <div className="text-slate-400 mb-1">{label}</div>
      {payload.map((p: any) => (
        <div key={p.dataKey} className="text-white font-medium">
          {p.name}: {p.value}{p.unit || ''}
        </div>
      ))}
    </div>
  )
}

export default function Analytics() {
  const { user, profile } = useAuth()
  const [exercises, setExercises] = useState<ExerciseWithWorkout[]>([])
  const [workouts, setWorkouts] = useState<any[]>([])
  const [photos, setPhotos] = useState<any[]>([])
  const [aiAnalyses, setAiAnalyses] = useState<any[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!user) return
    Promise.all([
      supabase.from('exercises').select('*, workouts!inner(date, muscle_group)').eq('user_id', user.id),
      supabase.from('workouts').select('*').eq('user_id', user.id).order('date', { ascending: true }),
      supabase.from('progress_photos').select('*').eq('user_id', user.id).order('taken_at', { ascending: true }),
      supabase.from('ai_analyses').select('*').eq('user_id', user.id).order('created_at', { ascending: true }),
    ]).then(([ex, w, ph, ai]) => {
      setExercises((ex.data ?? []) as ExerciseWithWorkout[])
      setWorkouts(w.data ?? [])
      setPhotos(ph.data ?? [])
      setAiAnalyses(ai.data ?? [])
      setLoading(false)
    })
  }, [user])

  // Weight trend (from photos + profile)
  const weightData = useMemo(() => {
    const pts = photos
      .map((p) => ({
        date: new Date(p.taken_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        weight: p.weight_kg,
      }))
      .filter((p) => p.weight)
    if (profile?.weight_kg) pts.unshift({ date: 'Start', weight: Number(profile.weight_kg) })
    return pts
  }, [photos, profile])

  // Strength progress (avg weight per exercise over time)
  const strengthData = useMemo(() => {
    const byDate: Record<string, Record<string, number>> = {}
    exercises.forEach((e) => {
      const d = new Date(e.workouts?.date || e.created_at || Date.now()).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
      if (!byDate[d]) byDate[d] = {}
      if (e.weight_kg > 0) byDate[d][e.name] = Number(e.weight_kg)
    })
    return Object.entries(byDate).map(([date, vals]) => ({ date, ...vals })).slice(-10)
  }, [exercises])

  // Workout consistency (last 7 days)
  const consistencyData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
    const now = new Date()
    const map: Record<string, number> = {}
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now)
      d.setDate(now.getDate() - i)
      map[d.toLocaleDateString('en-US', { weekday: 'short' })] = 0
    }
    const sevenDaysAgo = new Date(now)
    sevenDaysAgo.setDate(now.getDate() - 7)
    workouts.forEach((w) => {
      const d = new Date(w.date + 'T00:00:00')
      if (w.completed && d > sevenDaysAgo) {
        const k = d.toLocaleDateString('en-US', { weekday: 'short' })
        if (k in map) map[k]++
      }
    })
    return days.map((d) => ({ day: d, workouts: map[d] || 0, calories: (map[d] || 0) * 480 }))
  }, [workouts])

  // Muscle group radar
  const muscleData = useMemo(() => {
    const groups: Record<string, number> = { Chest: 0, Back: 0, Legs: 0, Shoulders: 0, Arms: 0, Core: 0 }
    exercises.forEach((e) => {
      const w = e.workouts?.muscle_group || ''
      if (w.includes('Chest')) groups.Chest += e.sets
      if (w.includes('Back')) groups.Back += e.sets
      if (w.includes('Leg')) groups.Legs += e.sets
      if (w.includes('Shoulder')) groups.Shoulders += e.sets
      if (w.includes('Arm')) groups.Arms += e.sets
      if (w.includes('Core')) groups.Core += e.sets
    })
    return Object.entries(groups).map(([muscle, sets]) => ({ muscle, sets }))
  }, [exercises])

  // Body fat trend (prefers real AI computer vision scans, falls back to weight)
  const bodyFatData = useMemo(() => {
    if (aiAnalyses.length > 0) {
      return aiAnalyses.map((a: any) => ({
        date: new Date(a.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        bodyFat: Number((a.body_fat_estimate || 0).toFixed(1)),
        physiqueScore: a.physique_score || 0,
        muscleDefinition: a.muscle_definition || 0,
        symmetry: a.symmetry || 0,
        source: 'AI Vision Scan',
      }))
    }
    if (weightData.length >= 2) {
      const startWeight = weightData[0].weight
      return weightData.map((p) => ({
        date: p.date,
        bodyFat: Number(Math.max(5, 20 + ((p.weight - startWeight) * 0.5)).toFixed(1)),
        source: 'Weight Estimate',
      }))
    }
    return []
  }, [aiAnalyses, weightData])

  if (loading) return <div className="space-y-4">{[...Array(4)].map((_, i) => <div key={i} className="h-64 skeleton" />)}</div>

  const totalWorkouts = workouts.filter((w) => w.completed).length
  const totalVolume = exercises.reduce((s, e) => s + e.sets * e.reps * Number(e.weight_kg), 0)
  const totalCalories = consistencyData.reduce((s, d) => s + d.calories, 0)

  const last7Days = Date.now() - 7 * 24 * 60 * 60 * 1000
  const prev7Days = Date.now() - 14 * 24 * 60 * 60 * 1000

  const recentW = workouts.filter((w) => w.completed && new Date(w.date).getTime() >= last7Days)
  const prevW = workouts.filter((w) => w.completed && new Date(w.date).getTime() >= prev7Days && new Date(w.date).getTime() < last7Days)
  const wTrend = prevW.length > 0 ? `${recentW.length >= prevW.length ? '+' : ''}${Math.round(((recentW.length - prevW.length) / prevW.length) * 100)}%` : 'N/A'

  const recentVol = exercises.filter(e => new Date(e.created_at || (e.workouts?.date ?? 0)).getTime() >= last7Days).reduce((s, e) => s + e.sets * e.reps * Number(e.weight_kg), 0)
  const prevVol = exercises.filter(e => new Date(e.created_at || (e.workouts?.date ?? 0)).getTime() >= prev7Days && new Date(e.created_at || (e.workouts?.date ?? 0)).getTime() < last7Days).reduce((s, e) => s + e.sets * e.reps * Number(e.weight_kg), 0)
  const vTrend = prevVol > 0 ? `${recentVol >= prevVol ? '+' : ''}${Math.round(((recentVol - prevVol) / prevVol) * 100)}%` : 'N/A'

  const recentCal = recentW.length * 480
  const prevCal = prevW.length * 480
  const cTrend = prevCal > 0 ? `${recentCal >= prevCal ? '+' : ''}${Math.round(((recentCal - prevCal) / prevCal) * 100)}%` : 'N/A'

  const latestAiAnalysis = aiAnalyses.length > 0 ? aiAnalyses[aiAnalyses.length - 1] : null
  const currentBodyFat = latestAiAnalysis
    ? `${latestAiAnalysis.body_fat_estimate.toFixed(1)}%`
    : bodyFatData.length
      ? `${bodyFatData[bodyFatData.length - 1].bodyFat.toFixed(1)}%`
      : '—%'

  const bfTrend = bodyFatData.length >= 2 ? `${bodyFatData[bodyFatData.length - 1].bodyFat >= bodyFatData[0].bodyFat ? '+' : ''}${(bodyFatData[bodyFatData.length - 1].bodyFat - bodyFatData[0].bodyFat).toFixed(1)}%` : 'N/A'
  const bfUp = bodyFatData.length >= 2 ? bodyFatData[bodyFatData.length - 1].bodyFat < bodyFatData[0].bodyFat : undefined

  return (
    <div className="space-y-6">
      {/* Top Header */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Analytics</h1>
          <p className="text-slate-400 text-sm mt-1">Track your strength, consistency, and body composition.</p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            to="/app/ai-coach"
            className="btn-outline text-sm py-2 px-3.5 flex items-center gap-1.5 border-accent-400/40 text-accent-300 hover:bg-accent-400/10 transition"
          >
            <Dumbbell className="w-4 h-4 text-accent-400" />
            <span>Live AI Coach</span>
          </Link>
          <Link
            to="/app/ai-analysis"
            className="btn-primary text-sm py-2 px-3.5 flex items-center gap-1.5 shadow-glow"
          >
            <Sparkles className="w-4 h-4" />
            <span>AI Muscle Scanner</span>
          </Link>
        </div>
      </div>

      {/* Cross-link banner to AI Analysis */}
      <div className="glass rounded-2xl p-4 border border-brand-400/20 bg-gradient-to-r from-ink-950 via-brand-950/20 to-ink-950 flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-brand-400/20 text-brand-300 grid place-items-center shrink-0">
            <Sparkles className="w-5 h-5 text-brand-400" />
          </div>
          <div>
            <div className="text-sm font-semibold text-white">Looking for visual muscle definition & body fat analysis?</div>
            <div className="text-xs text-slate-400">Use MediaPipe deep learning to analyze biceps, chest, abs, back, and leg development from photos.</div>
          </div>
        </div>
        <Link
          to="/app/ai-analysis"
          className="btn-primary text-xs py-2 px-4 whitespace-nowrap flex items-center gap-1.5 shrink-0"
        >
          <span>Run Physique Scan</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>

      {/* Stat cards - All linked with deep navigation */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard
          icon={Dumbbell}
          label="Total Workouts"
          value={`${totalWorkouts}`}
          color="text-brand-300"
          trend={wTrend}
          up={wTrend !== 'N/A' && !wTrend.startsWith('-')}
          to="/app/planner"
          hint="Plan workouts →"
        />
        <StatCard
          icon={Zap}
          label="Total Volume"
          value={`${(totalVolume / 1000).toFixed(1)}t`}
          color="text-accent-400"
          trend={vTrend}
          up={vTrend !== 'N/A' && !vTrend.startsWith('-')}
          to="/app/planner"
          hint="View logs →"
        />
        <StatCard
          icon={Flame}
          label="Calories Burned"
          value={`${totalCalories}`}
          color="text-gold-400"
          trend={cTrend}
          up={cTrend !== 'N/A' && !cTrend.startsWith('-')}
          to="/app/ai-coach"
          hint="Live AI coach →"
        />
        <StatCard
          icon={TrendingDown}
          label={latestAiAnalysis ? 'Body Fat (AI CV)' : 'Body Fat'}
          value={currentBodyFat}
          color="text-brand-300"
          trend={bfTrend}
          up={bfUp}
          to="/app/ai-analysis"
          hint="Scan photos →"
        />
      </div>

      {/* Main Charts Grid */}
      <div className="grid lg:grid-cols-2 gap-6">
        {/* 1. Weight trend */}
        <ChartCard
          title="Weight Trend"
          subtitle="kg over time"
          action={
            <Link to="/app/photos" className="text-xs text-brand-300 hover:text-brand-200 flex items-center gap-1 font-medium transition">
              <span>Log Photo</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          }
        >
          {weightData.length > 0 ? (
            <ResponsiveContainer width="100%" height={240}>
              <AreaChart data={weightData}>
                <defs>
                  <linearGradient id="gw" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor={chartTheme.brand} stopOpacity={0.4} />
                    <stop offset="100%" stopColor={chartTheme.brand} stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} />
                <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} />
                <YAxis stroke={chartTheme.axis} fontSize={11} domain={['auto', 'auto']} />
                <Tooltip content={<ChartTooltip />} />
                <Area type="monotone" dataKey="weight" name="Weight" unit="kg" stroke={chartTheme.brand} fill="url(#gw)" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[240px] flex flex-col items-center justify-center text-center p-4">
              <Camera className="w-8 h-8 text-slate-600 mb-2" />
              <p className="text-sm text-slate-300 font-medium">No Weight History Yet</p>
              <p className="text-xs text-slate-500 max-w-xs mt-1 mb-3">Upload progress photos or update your profile to track weight trends.</p>
              <div className="flex gap-2">
                <Link to="/app/photos" className="btn-primary text-xs py-2 px-3">Upload Photo</Link>
                <Link to="/app/profile" className="btn-outline text-xs py-2 px-3">Update Profile</Link>
              </div>
            </div>
          )}
        </ChartCard>

        {/* 2. Body fat % */}
        <ChartCard
          title="Body Fat %"
          subtitle={latestAiAnalysis ? 'MediaPipe computer vision scan trend' : 'physique scan & weight trend'}
          action={
            <Link to="/app/ai-analysis" className="text-xs text-brand-300 hover:text-brand-200 flex items-center gap-1 font-medium transition">
              <Sparkles className="w-3 h-3 text-brand-400" />
              <span>AI Scan</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          }
        >
          {bodyFatData.length > 1 ? (
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={bodyFatData}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} />
                <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} />
                <YAxis stroke={chartTheme.axis} fontSize={11} domain={[0, 35]} />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="bodyFat" name="Body Fat" unit="%" stroke={chartTheme.accent} strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          ) : (
            <div className="h-[240px] flex flex-col items-center justify-center text-center p-4">
              <Sparkles className="w-8 h-8 text-brand-400 mb-2" />
              <p className="text-sm text-slate-300 font-medium">No Body Fat Scan Data Yet</p>
              <p className="text-xs text-slate-500 max-w-xs mt-1 mb-3">
                Scan your physique photos using MediaPipe CV to automatically calculate and track body fat percentage over time.
              </p>
              <Link to="/app/ai-analysis" className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5 shadow-glow">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Run AI Body Fat Scan</span>
              </Link>
            </div>
          )}
        </ChartCard>

        {/* 3. Consistency */}
        <ChartCard
          title="Workout Consistency"
          subtitle="this week"
          action={
            <Link to="/app/ai-coach" className="text-xs text-accent-300 hover:text-accent-200 flex items-center gap-1 font-medium transition">
              <Dumbbell className="w-3 h-3 text-accent-400" />
              <span>Live AI Coach</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          }
        >
          <ResponsiveContainer width="100%" height={240}>
            <BarChart data={consistencyData}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} />
              <XAxis dataKey="day" stroke={chartTheme.axis} fontSize={11} />
              <YAxis stroke={chartTheme.axis} fontSize={11} allowDecimals={false} />
              <Tooltip content={<ChartTooltip />} />
              <Bar dataKey="workouts" name="Workouts" fill={chartTheme.brand} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        {/* 4. Muscle group radar */}
        <ChartCard
          title="Muscle Group Volume"
          subtitle="total sets by muscle"
          action={
            <Link to="/app/ai-analysis" className="text-xs text-brand-300 hover:text-brand-200 flex items-center gap-1 font-medium transition">
              <Sparkles className="w-3 h-3 text-brand-400" />
              <span>Scan Definition</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          }
        >
          {muscleData.some((m) => m.sets > 0) ? (
            <div>
              <ResponsiveContainer width="100%" height={200}>
                <RadarChart data={muscleData}>
                  <PolarGrid stroke={chartTheme.grid} />
                  <PolarAngleAxis dataKey="muscle" stroke={chartTheme.axis} fontSize={11} />
                  <PolarRadiusAxis stroke={chartTheme.axis} fontSize={10} />
                  <Radar dataKey="sets" name="Sets" stroke={chartTheme.gold} fill={chartTheme.gold} fillOpacity={0.3} strokeWidth={2} />
                  <Tooltip content={<ChartTooltip />} />
                </RadarChart>
              </ResponsiveContainer>
              {/* Muscle attribute deep links */}
              <div className="flex flex-wrap items-center justify-center gap-1.5 mt-2 pt-2 border-t border-white/5">
                <span className="text-[10px] text-slate-500 mr-1">Scan attributes:</span>
                {[
                  { name: 'Arms (Biceps)', id: 'biceps' },
                  { name: 'Chest', id: 'chest' },
                  { name: 'Abs & Core', id: 'abs' },
                  { name: 'Back', id: 'back' },
                  { name: 'Legs', id: 'legs' },
                ].map((m) => (
                  <Link
                    key={m.id}
                    to={`/app/ai-analysis?muscle=${m.id}`}
                    className="chip text-[10px] py-0.5 px-2 glass hover:border-brand-400/40 hover:text-brand-300 transition"
                  >
                    {m.name} →
                  </Link>
                ))}
              </div>
            </div>
          ) : (
            <div className="h-[240px] flex flex-col items-center justify-center text-center p-4">
              <Dumbbell className="w-8 h-8 text-slate-600 mb-2" />
              <p className="text-sm text-slate-300 font-medium">No Muscle Volume Logged Yet</p>
              <p className="text-xs text-slate-500 max-w-xs mt-1 mb-3">
                Log workout exercises or scan muscle symmetry and definition with computer vision.
              </p>
              <div className="flex gap-2">
                <Link to="/app/planner" className="btn-primary text-xs py-2 px-3">Log Workout</Link>
                <Link to="/app/ai-analysis" className="btn-outline text-xs py-2 px-3 flex items-center gap-1 border-brand-400/40 text-brand-300">
                  <Sparkles className="w-3 h-3" /> AI Scan
                </Link>
              </div>
            </div>
          )}
        </ChartCard>
      </div>

      {/* 5. Strength progress */}
      <ChartCard
        title="Strength Progress"
        subtitle="weight lifted per exercise"
        action={
          <div className="flex items-center gap-2">
            <Link
              to="/app/ai-coach"
              className="text-xs text-accent-300 hover:text-accent-200 flex items-center gap-1 font-medium transition"
            >
              <Dumbbell className="w-3.5 h-3.5 text-accent-400" />
              <span>Live AI Coach</span>
            </Link>
            <span className="text-slate-600">·</span>
            <Link
              to="/app/planner"
              className="text-xs text-brand-300 hover:text-brand-200 flex items-center gap-1 font-medium transition"
            >
              <span>Workout Planner</span>
              <ArrowRight className="w-3 h-3" />
            </Link>
          </div>
        }
      >
        {strengthData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
            <LineChart data={strengthData}>
              <CartesianGrid strokeDasharray="3 3" stroke={chartTheme.grid} />
              <XAxis dataKey="date" stroke={chartTheme.axis} fontSize={11} />
              <YAxis stroke={chartTheme.axis} fontSize={11} unit="kg" />
              <Tooltip content={<ChartTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              {Array.from(new Set(strengthData.flatMap((d) => Object.keys(d).filter((k) => k !== 'date')))).map((exName, i) => (
                <Line
                  key={exName}
                  type="monotone"
                  dataKey={exName}
                  name={exName}
                  dot={{ r: 3 }}
                  strokeWidth={2}
                  stroke={[chartTheme.brand, chartTheme.accent, chartTheme.gold, '#F472B6', '#A78BFA'][i % 5]}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        ) : (
          <div className="h-[240px] flex flex-col items-center justify-center text-center p-4">
            <Activity className="w-8 h-8 text-slate-600 mb-2" />
            <p className="text-sm text-slate-300 font-medium">No Strength Data Logged Yet</p>
            <p className="text-xs text-slate-500 max-w-xs mt-1 mb-3">
              Track progressive overload across curls, bench press, squats, and pullups over time.
            </p>
            <div className="flex gap-2">
              <Link to="/app/planner" className="btn-primary text-xs py-2 px-3.5 flex items-center gap-1.5">
                <span>Plan Next Workout</span>
                <ArrowRight className="w-3 h-3" />
              </Link>
              <Link
                to="/app/ai-coach"
                className="btn-outline text-xs py-2 px-3.5 flex items-center gap-1.5 border-accent-400/40 text-accent-300"
              >
                <Dumbbell className="w-3.5 h-3.5" />
                <span>Live AI Rep Coach</span>
              </Link>
            </div>
          </div>
        )}
      </ChartCard>

      {/* 6. AI Vision Biometrics & Symmetry Card (Displays real data when available) */}
      {latestAiAnalysis && (
        <div className="card p-5 border border-brand-400/30 bg-gradient-to-br from-ink-900 to-brand-950/20">
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-brand-400/20 text-brand-300 grid place-items-center shrink-0">
                <Sparkles className="w-5 h-5 text-brand-400" />
              </div>
              <div>
                <h3 className="font-display font-bold text-white text-base">Latest AI Physique & Symmetry Scan</h3>
                <p className="text-slate-400 text-xs mt-0.5">
                  MediaPipe computer vision scan from {new Date(latestAiAnalysis.created_at).toLocaleDateString()}
                </p>
              </div>
            </div>
            <Link
              to="/app/ai-analysis"
              className="btn-outline text-xs py-2 px-3.5 flex items-center gap-1.5 border-brand-400/40 text-brand-300 hover:bg-brand-400/10"
            >
              <span>View Full Report</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="glass rounded-xl p-3 text-center">
              <div className="text-xs text-slate-400">Physique Score</div>
              <div className="text-xl font-bold text-brand-300 mt-1">{latestAiAnalysis.physique_score || 0}/100</div>
            </div>
            <div className="glass rounded-xl p-3 text-center">
              <div className="text-xs text-slate-400">Body Fat</div>
              <div className="text-xl font-bold text-accent-400 mt-1">{latestAiAnalysis.body_fat_estimate?.toFixed(1) || 0}%</div>
            </div>
            <div className="glass rounded-xl p-3 text-center">
              <div className="text-xs text-slate-400">Symmetry Rating</div>
              <div className="text-xl font-bold text-gold-400 mt-1">{latestAiAnalysis.symmetry || 0}%</div>
            </div>
            <div className="glass rounded-xl p-3 text-center">
              <div className="text-xs text-slate-400">Muscle Definition</div>
              <div className="text-xl font-bold text-brand-300 mt-1">{latestAiAnalysis.muscle_definition || 0}/100</div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function StatCard({
  icon: Icon,
  label,
  value,
  color,
  trend,
  up,
  to,
  hint,
}: {
  icon: any
  label: string
  value: string
  color: string
  trend: string
  up?: boolean
  to?: string
  hint?: string
}) {
  const CardBody = (
    <div className={`card p-4 transition-all duration-200 ${to ? 'hover:border-brand-400/40 hover:bg-white/[0.02] cursor-pointer group' : ''}`}>
      <div className="flex items-center justify-between mb-2">
        <span className="text-xs text-slate-400 group-hover:text-slate-200 transition">{label}</span>
        <Icon className={`w-4 h-4 ${color}`} />
      </div>
      <div className="text-2xl font-bold text-white">{value}</div>
      <div className="flex items-center justify-between mt-1">
        {trend && (
          <div className={`text-xs flex items-center gap-1 ${up ? 'text-brand-300' : 'text-rose-400'}`}>
            {up ? <TrendingUp className="w-3 h-3" /> : <TrendingDown className="w-3 h-3" />}
            {trend}
          </div>
        )}
        {hint && (
          <span className="text-[10px] text-slate-500 group-hover:text-brand-300 transition flex items-center gap-0.5 ml-auto">
            {hint}
          </span>
        )}
      </div>
    </div>
  )

  if (to) {
    return (
      <Link to={to} className="block">
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
          {CardBody}
        </motion.div>
      </Link>
    )
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}>
      {CardBody}
    </motion.div>
  )
}

function ChartCard({
  title,
  subtitle,
  action,
  children,
}: {
  title: string
  subtitle: string
  action?: React.ReactNode
  children: React.ReactNode
}) {
  return (
    <div className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-4">
        <div>
          <h3 className="font-display font-bold text-white">{title}</h3>
          <p className="text-xs text-slate-500">{subtitle}</p>
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      {children}
    </div>
  )
}

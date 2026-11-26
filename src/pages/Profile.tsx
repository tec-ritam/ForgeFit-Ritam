import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { User, Ruler, Weight, Calendar, Target, Award, Flame, Save, Camera, Trash2, Upload, Sparkles, Cpu, ChevronRight, Dumbbell } from 'lucide-react'
import { useAuth } from '../lib/auth'
import { useToast } from '../lib/toast'
import { supabase } from '../lib/supabase'
import { bmi, ACHIEVEMENT_DEFS } from '../lib/types'

// Helper to resize and compress avatars client-side to 300x300 JPEG
function resizeAndCompressImage(file: File, maxSize: number = 300, quality: number = 0.85): Promise<{ blob: Blob; dataUrl: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const canvas = document.createElement('canvas')
        let width = img.width
        let height = img.height

        if (width > height) {
          if (width > maxSize) {
            height = Math.round((height * maxSize) / width)
            width = maxSize
          }
        } else {
          if (height > maxSize) {
            width = Math.round((width * maxSize) / height)
            height = maxSize
          }
        }

        canvas.width = width
        canvas.height = height
        const ctx = canvas.getContext('2d')
        if (!ctx) {
          reject(new Error('Canvas context unavailable'))
          return
        }

        ctx.drawImage(img, 0, 0, width, height)
        const dataUrl = canvas.toDataURL('image/jpeg', quality)
        canvas.toBlob(
          (blob) => {
            if (blob) {
              resolve({ blob, dataUrl })
            } else {
              reject(new Error('Image compression failed'))
            }
          },
          'image/jpeg',
          quality
        )
      }
      img.onerror = () => reject(new Error('Failed to load image file'))
      img.src = e.target?.result as string
    }
    reader.onerror = () => reject(new Error('Failed to read image file'))
    reader.readAsDataURL(file)
  })
}

export default function Profile() {
  const { user, profile, refreshProfile } = useAuth()
  const toast = useToast()
  const fileInputRef = useRef<HTMLInputElement>(null)
  
  const [form, setForm] = useState({
    full_name: '', height_cm: '', weight_kg: '', age: '', goal: '', experience: '',
  })
  const [saving, setSaving] = useState(false)
  const [uploadingAvatar, setUploadingAvatar] = useState(false)
  const [imgError, setImgError] = useState(false)
  const [achievements, setAchievements] = useState<any[]>([])

  useEffect(() => {
    if (profile) {
      setForm({
        full_name: profile.full_name || '',
        height_cm: profile.height_cm?.toString() || '',
        weight_kg: profile.weight_kg?.toString() || '',
        age: profile.age?.toString() || '',
        goal: profile.goal || '',
        experience: profile.experience || '',
      })
      setImgError(false)
    }
  }, [profile])

  useEffect(() => {
    if (user) supabase.from('achievements').select('*').eq('user_id', user.id).then(({ data }) => setAchievements(data ?? []))
  }, [user])

  async function save() {
    if (!user) return
    setSaving(true)
    const { error } = await supabase.from('profiles').update({
      full_name: form.full_name || null,
      height_cm: form.height_cm ? Number(form.height_cm) : null,
      weight_kg: form.weight_kg ? Number(form.weight_kg) : null,
      age: form.age ? Number(form.age) : null,
      goal: form.goal || null,
      experience: form.experience || null,
    }).eq('id', user.id)
    setSaving(false)
    if (error) toast('Could not save profile', 'error')
    else { toast('Profile updated!', 'success'); refreshProfile() }
  }

  // Bulletproof avatar upload with compression and fallback
  async function uploadAvatar(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !user) return
    
    try {
      setUploadingAvatar(true)
      
      // 1. Client-side compress image to fast 300x300 format
      const { blob, dataUrl } = await resizeAndCompressImage(file, 300, 0.85)

      let finalUrl = dataUrl

      // 2. Try uploading to Supabase Storage 'avatars' bucket
      try {
        const path = `${user.id}/avatar_${Date.now()}.jpg`
        const { error: uploadError } = await supabase.storage
          .from('avatars')
          .upload(path, blob, { contentType: 'image/jpeg', upsert: true })

        if (!uploadError) {
          const { data: { publicUrl } } = supabase.storage.from('avatars').getPublicUrl(path)
          // Add timestamp query parameter to bypass aggressive browser image caching
          finalUrl = `${publicUrl}?t=${Date.now()}`
        } else {
          console.warn('Storage bucket upload notice (falling back to direct optimized avatar):', uploadError.message)
        }
      } catch (storageErr) {
        console.warn('Storage unavailable, saving optimized avatar data directly:', storageErr)
      }

      // 3. Update profile record
      const { error: dbError } = await supabase
        .from('profiles')
        .update({ avatar_url: finalUrl })
        .eq('id', user.id)

      if (dbError) throw dbError

      setImgError(false)
      toast('Profile photo updated successfully!', 'success')
      await refreshProfile()
    } catch (error: any) {
      console.error('Avatar upload error:', error)
      toast(error.message || 'Error uploading photo', 'error')
    } finally {
      setUploadingAvatar(false)
      if (fileInputRef.current) fileInputRef.current.value = ''
    }
  }

  // Remove avatar
  async function removeAvatar() {
    if (!user) return
    try {
      setUploadingAvatar(true)
      const { error } = await supabase.from('profiles').update({ avatar_url: null }).eq('id', user.id)
      if (error) throw error
      setImgError(false)
      toast('Profile photo removed', 'info')
      await refreshProfile()
    } catch (err: any) {
      toast(err.message || 'Error removing photo', 'error')
    } finally {
      setUploadingAvatar(false)
    }
  }

  const userBmi = bmi(profile?.height_cm ? Number(profile.height_cm) : null, profile?.weight_kg ? Number(profile.weight_kg) : null)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">Profile</h1>
        <p className="text-slate-400 text-sm mt-1">Manage your personal information and fitness goals.</p>
      </div>

      {/* Profile header */}
      <div className="card p-6 flex flex-col sm:flex-row items-center gap-5">
        <div className="flex flex-col items-center gap-2 shrink-0">
          <div 
            onClick={() => !uploadingAvatar && fileInputRef.current?.click()}
            className={`w-20 h-20 rounded-2xl bg-gradient-to-br from-brand-400 to-accent-400 grid place-items-center text-ink-950 font-bold text-3xl relative group overflow-hidden border border-white/10 shadow-lg ${uploadingAvatar ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            title="Click to change profile photo"
          >
            {profile?.avatar_url && !imgError ? (
              <img 
                src={profile.avatar_url} 
                alt="Profile" 
                className="w-full h-full object-cover" 
                onError={() => setImgError(true)} 
              />
            ) : (
              (profile?.full_name || profile?.email || 'U').charAt(0).toUpperCase()
            )}
            
            <div className="absolute inset-0 bg-ink-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white backdrop-blur-sm">
              <Camera className="w-6 h-6" />
            </div>
            
            {uploadingAvatar && (
              <div className="absolute inset-0 bg-ink-950/80 flex items-center justify-center">
                <div className="w-5 h-5 border-2 border-brand-400 border-t-transparent rounded-full animate-spin" />
              </div>
            )}
            
            <input type="file" ref={fileInputRef} className="hidden" accept="image/*" onChange={uploadAvatar} />
          </div>

          {/* Quick actions for avatar */}
          <div className="flex items-center gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingAvatar}
              className="text-[11px] text-brand-300 hover:text-brand-200 underline font-medium"
            >
              Change
            </button>
            {profile?.avatar_url && (
              <>
                <span className="text-slate-600 text-xs">·</span>
                <button
                  onClick={removeAvatar}
                  disabled={uploadingAvatar}
                  className="text-[11px] text-rose-400 hover:text-rose-300 font-medium"
                >
                  Remove
                </button>
              </>
            )}
          </div>
        </div>
        
        <div className="flex-1 text-center sm:text-left">
          <h2 className="font-display text-xl font-bold text-white">{profile?.full_name || 'Athlete'}</h2>
          <p className="text-slate-400 text-sm">{profile?.email}</p>
          <div className="flex flex-wrap gap-2 justify-center sm:justify-start mt-3">
            <div className="chip bg-brand-400/10 text-brand-300 border border-brand-400/20"><Flame className="w-3.5 h-3.5" /> {profile?.streak ?? 0} day streak</div>
            {userBmi && <div className="chip glass text-slate-300">BMI: {userBmi}</div>}
            {profile?.experience && <div className="chip glass text-slate-300 capitalize">{profile.experience}</div>}
            <Link
              to="/app/ai-analysis"
              className="chip bg-brand-400/15 text-brand-300 border border-brand-400/30 hover:bg-brand-400/25 transition flex items-center gap-1.5 font-medium"
            >
              <Sparkles className="w-3.5 h-3.5 text-brand-400" /> AI Physique Scan
            </Link>
          </div>
        </div>
      </div>

      {/* AI Features Quick Access */}
      <div className="grid sm:grid-cols-2 gap-4">
        <Link
          to="/app/ai-analysis"
          className="card p-5 group hover:border-brand-400/40 transition flex items-start gap-4 relative overflow-hidden"
        >
          <div className="w-12 h-12 rounded-xl bg-brand-400/10 border border-brand-400/20 grid place-items-center text-brand-300 shrink-0 group-hover:scale-105 transition">
            <Sparkles className="w-6 h-6 text-brand-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-white text-base group-hover:text-brand-300 transition">AI Physique Analysis</h3>
              <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-brand-300 group-hover:translate-x-1 transition" />
            </div>
            <p className="text-slate-400 text-xs mt-1 leading-relaxed">
              Scan Biceps, Chest, Abs, Back & Legs using MediaPipe Computer Vision with real keypoint skeletal tracking.
            </p>
          </div>
        </Link>

        <Link
          to="/app/ai-coach"
          className="card p-5 group hover:border-accent-400/40 transition flex items-start gap-4 relative overflow-hidden"
        >
          <div className="w-12 h-12 rounded-xl bg-accent-400/10 border border-accent-400/20 grid place-items-center text-accent-300 shrink-0 group-hover:scale-105 transition">
            <Dumbbell className="w-6 h-6 text-accent-400" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <h3 className="font-display font-bold text-white text-base group-hover:text-accent-300 transition">Live AI Workout Coach</h3>
              <ChevronRight className="w-4 h-4 text-slate-500 group-hover:text-accent-300 group-hover:translate-x-1 transition" />
            </div>
            <p className="text-slate-400 text-xs mt-1 leading-relaxed">
              Real-time webcam rep tracking, joint angles, and voice coaching for Bicep Curls, Squats, and Pushups.
            </p>
          </div>
        </Link>
      </div>

      {/* Edit form */}
      <div className="card p-5">
        <h2 className="font-display font-bold text-white mb-4">Edit Information</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <Field icon={User} label="Full Name" value={form.full_name} onChange={(v) => setForm({ ...form, full_name: v })} />
          <Field icon={Calendar} label="Age" type="number" value={form.age} onChange={(v) => setForm({ ...form, age: v })} />
          <Field icon={Ruler} label="Height (cm)" type="number" value={form.height_cm} onChange={(v) => setForm({ ...form, height_cm: v })} />
          <Field icon={Weight} label="Weight (kg)" type="number" value={form.weight_kg} onChange={(v) => setForm({ ...form, weight_kg: v })} />
          <div>
            <label className="label"><Target className="w-3.5 h-3.5 inline mr-1" />Goal</label>
            <select className="input" value={form.goal} onChange={(e) => setForm({ ...form, goal: e.target.value })}>
              <option value="">Select goal</option>
              <option value="lose_weight">Lose Weight</option>
              <option value="build_muscle">Build Muscle</option>
              <option value="maintain">Maintain</option>
              <option value="get_stronger">Get Stronger</option>
              <option value="improve_endurance">Improve Endurance</option>
            </select>
          </div>
          <div>
            <label className="label"><Award className="w-3.5 h-3.5 inline mr-1" />Experience Level</label>
            <select className="input" value={form.experience} onChange={(e) => setForm({ ...form, experience: e.target.value })}>
              <option value="">Select level</option>
              <option value="beginner">Beginner</option>
              <option value="intermediate">Intermediate</option>
              <option value="advanced">Advanced</option>
              <option value="expert">Expert</option>
            </select>
          </div>
        </div>
        <div className="mt-5 flex justify-end">
          <button onClick={save} disabled={saving} className="btn-primary">
            <Save className="w-4 h-4" /> {saving ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>

      {/* Achievements */}
      <div className="card p-5">
        <h2 className="font-display font-bold text-white mb-4 flex items-center gap-2">
          <Award className="w-5 h-5 text-gold-400" /> Achievements ({achievements.length}/{ACHIEVEMENT_DEFS.length})
        </h2>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {ACHIEVEMENT_DEFS.map((def) => {
            const unlocked = achievements.some((a) => a.badge_key === def.key)
            return (
              <div key={def.key} className={`p-4 rounded-xl border text-center transition ${unlocked ? 'glass border-gold-400/30' : 'bg-white/2 border-white/5 opacity-40'}`}>
                <div className="text-3xl mb-2">{def.emoji}</div>
                <div className="text-white text-xs font-semibold">{def.title}</div>
                <div className="text-slate-400 text-[11px] mt-1 leading-tight">{def.desc}</div>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

function Field({ icon: Icon, label, value, onChange, type = 'text' }: {
  icon: any; label: string; value: string; onChange: (v: string) => void; type?: string
}) {
  return (
    <div>
      <label className="label"><Icon className="w-3.5 h-3.5 inline mr-1" />{label}</label>
      <input type={type} className="input" value={value} onChange={(e) => onChange(e.target.value)} />
    </div>
  )
}

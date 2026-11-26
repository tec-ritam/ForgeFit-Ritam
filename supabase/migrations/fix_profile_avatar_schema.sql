-- ==============================================================
-- FORGEFIT: COMPLETE DATABASE SCHEMA FOR PROFILE PHOTOS & AVATARS
-- ==============================================================
-- Run this script in your Supabase Dashboard -> SQL Editor
-- It ensures:
-- 1. The profiles table has the avatar_url column.
-- 2. The public 'avatars' storage bucket is created.
-- 3. Row Level Security (RLS) policies are configured correctly.
-- ==============================================================

-- 1. Add avatar_url column to profiles table if missing
ALTER TABLE IF EXISTS public.profiles 
ADD COLUMN IF NOT EXISTS avatar_url text;

-- 2. Create the public 'avatars' storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'avatars',
  'avatars',
  true,
  5242880, -- 5 MB limit
  ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']
)
ON CONFLICT (id) DO UPDATE SET 
  public = true,
  file_size_limit = 5242880,
  allowed_mime_types = ARRAY['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif'];

-- 3. Configure Storage Row Level Security (RLS) Policies

-- A. Allow anyone to view avatar photos publicly (so avatars load on pages)
DROP POLICY IF EXISTS "public_read_avatars" ON storage.objects;
CREATE POLICY "public_read_avatars" ON storage.objects 
FOR SELECT 
USING (bucket_id = 'avatars');

-- B. Allow authenticated users to upload an avatar into their own user folder: avatars/<user_id>/...
DROP POLICY IF EXISTS "users_upload_own_avatars" ON storage.objects;
CREATE POLICY "users_upload_own_avatars" ON storage.objects 
FOR INSERT 
TO authenticated 
WITH CHECK (
  bucket_id = 'avatars' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- C. Allow authenticated users to update/overwrite their own avatar
DROP POLICY IF EXISTS "users_update_own_avatars" ON storage.objects;
CREATE POLICY "users_update_own_avatars" ON storage.objects 
FOR UPDATE 
TO authenticated 
USING (
  bucket_id = 'avatars' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- D. Allow authenticated users to delete their own avatar
DROP POLICY IF EXISTS "users_delete_own_avatars" ON storage.objects;
CREATE POLICY "users_delete_own_avatars" ON storage.objects 
FOR DELETE 
TO authenticated 
USING (
  bucket_id = 'avatars' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

-- Verification Query (optional: checks that table & bucket exist)
SELECT 'profiles.avatar_url exists' AS status
FROM information_schema.columns 
WHERE table_name = 'profiles' AND column_name = 'avatar_url';

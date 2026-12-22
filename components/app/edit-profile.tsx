'use client'

import { useRef, useState } from 'react'
import { Check, Loader2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Avatar } from '@/components/app/ui'
import { themes } from '@/components/app/data'
import { CropDialog } from '@/components/app/crop-dialog'
import { useDialogFocus } from '@/components/app/use-dialog-focus'

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp']
const MAX_IMAGE_BYTES = 5 * 1024 * 1024

async function imageFileError(file: File, kind: 'avatar' | 'banner'): Promise<string | null> {
  if (!IMAGE_TYPES.includes(file.type.toLowerCase())) {
    return 'Please choose a PNG, JPEG or WebP image.'
  }
  if (file.size > MAX_IMAGE_BYTES) {
    return `File too large. Max ${kind} size is 5MB`
  }
  try {
    const bitmap = await createImageBitmap(file)
    bitmap.close()
  } catch {
    return 'Could not read this image. Please choose another file.'
  }
  return null
}

/**
 * Edit Profile modal. Saves bio, theme (id or custom JSON string), avatar
 * (object key) and banner (object key) through PATCH /api/profile — replacing
 * the old data-URL banner that was lost on reload. Images are cropped on the
 * client before uploading; the replaced file is deleted from storage by the
 * profile route when swapped.
 */
export function EditProfile({
  theme,
  setTheme,
  banner,
  setBanner,
  bio,
  setBio,
  avatar,
  avatarText,
  setAvatar,
  onClose,
}: {
  theme: { id: string; accent: string; bg: string; text: string }
  setTheme: (t: { id: string; accent: string; bg: string; text: string }) => void
  banner: string
  setBanner: (b: string) => void
  bio: string
  setBio: (b: string) => void
  avatar: string | null
  avatarText: string
  setAvatar: (a: string | null) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState(theme)
  const [draftBanner, setDraftBanner] = useState(banner)
  const [draftBio, setDraftBio] = useState(bio)
  const [draftAvatar, setDraftAvatar] = useState<string | null>(avatar)

  const [bannerCrop, setBannerCrop] = useState<File | null>(null)
  const [avatarCrop, setAvatarCrop] = useState<File | null>(null)

  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const dialogRef = useRef<HTMLDivElement>(null)
  const avatarInputRef = useRef<HTMLInputElement>(null)
  const bannerInputRef = useRef<HTMLInputElement>(null)
  useDialogFocus(dialogRef, onClose)

  function resetToDefault() {
    setDraft(themes[0])
    setDraftBanner(banner)
    setDraftBio(bio)
    setDraftAvatar(avatar)
    setAvatarCrop(null)
    setBannerCrop(null)
    avatarTmp = null
    bannerTmp = null
    setError('')
  }

  async function save() {
    if (draftBio.trim().length > 500) {
      setError('Bio is too long (max 500 characters)')
      return
    }
    setSaving(true)
    setError('')
    try {
      // uploads: presign → PUT → return the object key
      const presign = async (kind: 'avatar' | 'banner', file: File) => {
        const res = await fetch('/api/uploads/sign', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ kind, contentType: file.type || 'image/webp', size: file.size }),
        })
        const data = await res.json()
        if (!res.ok) throw new Error(data.error ?? 'Could not prepare upload')
        await fetch(data.uploadUrl, {
          method: 'PUT',
          headers: { 'Content-Type': file.type || 'image/webp' },
          body: file,
        })
        return data.key as string
      }

      const patch: { bio: string; theme: string; avatar?: string; banner?: string } = {
        bio: draftBio,
        theme: draft.id === 'custom' ? JSON.stringify(draft) : draft.id,
      }

      if (avatarTmp) patch.avatar = await presign('avatar', avatarTmp)
      if (bannerTmp) patch.banner = await presign('banner', bannerTmp)
      const res = await fetch('/api/profile', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error ?? 'Could not save profile')

      // update the parent state so the page reflects the change without reload.
      // The API returns storage keys; keep the local object URL for immediate
      // rendering (a bare key becomes a relative /avatars/... 404 until reload).
      setBio(draftBio)
      setTheme(draft)
      if (patch.avatar) setAvatar(draftAvatar)
      if (patch.banner) setBanner(draftBanner)
      onClose()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save profile')
      setSaving(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-background/75 p-3 backdrop-blur-sm sm:p-5">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="edit-profile-title"
        tabIndex={-1}
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-border bg-surface p-4 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="break-words text-xs font-bold uppercase tracking-widest text-brand">Profile customization</p>
            <h2 id="edit-profile-title" className="mt-1 break-words text-2xl font-black">Edit Profile</h2>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="grid size-9 place-items-center rounded-full hover:bg-surface-2"
            >
              <X />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-border px-3 py-1.5 text-xs font-bold hover:bg-surface-2"
            >
              Cancel
            </button>
          </div>
        </div>

        <div
          className="mt-5 overflow-hidden rounded-2xl border border-border"
          style={{ background: draft.bg, color: draft.text }}
        >
          <div className="aspect-[3/1] bg-cover bg-center" style={{ backgroundImage: `url(${draftBanner})` }} />
          <div className="p-4">
            <Avatar text={avatarText} src={draftAvatar} size="size-16" />
            <p className="mt-2 text-xl font-black">Live preview</p>
            <p className="break-words text-xs opacity-70">{draftBio}</p>
          </div>
        </div>

        <label className="mt-6 block text-xs font-bold text-muted-foreground">
          Bio
          <textarea
            aria-label="Profile bio"
            value={draftBio}
            onChange={e => {
              setDraftBio(e.target.value)
              if (error) setError('')
            }}
            className="input mt-2 min-h-24 resize-y"
            placeholder="Tell people about yourself"
          />
        </label>

        {/* avatar upload (crop on select) */}
        <p className="mt-6 text-xs font-bold uppercase tracking-widest text-muted-foreground">Profile picture</p>
        <div className="mt-2 flex flex-wrap items-center gap-3">
          <Avatar text={avatarText} src={draftAvatar} size="size-14" />
          <button
            type="button"
            onClick={() => avatarInputRef.current?.click()}
            className="min-w-0 flex-1 basis-32 break-words rounded-xl border border-dashed border-border bg-surface p-3 text-left text-xs text-muted-foreground hover:bg-surface-2"
          >
            {avatarCrop ? 'New picture cropped — click to replace' : 'Click to choose a picture (1:1 crop)'}
          </button>
          <input
            ref={avatarInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            tabIndex={-1}
            onChange={async e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              setError('')
              const message = await imageFileError(file, 'avatar')
              if (message) {
                setError(message)
                return
              }
              setAvatarCrop(file)
            }}
          />
        </div>

        <p className="mt-6 text-xs font-bold uppercase tracking-widest text-muted-foreground">Theme colors</p>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
          {themes.map(t => (
            <button
              key={t.id}
              onClick={() => {
                setDraft(t)
                if (error) setError('')
              }}
              className={`min-w-0 rounded-2xl border p-2 text-left sm:p-3 ${
                draft.id === t.id ? 'border-brand' : 'border-border'
              }`}
            >
              <span className="mb-2 block size-6 rounded-full sm:size-8" style={{ background: t.accent }} />
              <span className="text-xs font-bold">{t.id}</span>
            </button>
          ))}
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-3 sm:gap-4">
          <div
            className="relative size-24 shrink-0 rounded-full focus-within:ring-2 focus-within:ring-brand focus-within:ring-offset-2"
            style={{ background: 'conic-gradient(#ff3344, #ffe600, #32e875, #18c8ff, #684cff, #ed3cff, #ff3344)' }}
          >
            <input
              aria-label="Choose profile accent color"
              type="color"
              value={draft.accent}
              onChange={e => {
                setDraft({ ...draft, id: 'custom', accent: e.target.value })
                if (error) setError('')
              }}
              className="absolute inset-6 size-12 cursor-pointer appearance-none rounded-full border-0 bg-transparent p-0 focus-visible:outline-none"
            />
            <div className="pointer-events-none absolute inset-4 rounded-full border-4 border-border" />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-muted-foreground">RGB theme wheel</p>
            <p className="mt-1 text-xs text-muted-foreground">Choose your accent color</p>
            <span className="mt-2 inline-block text-xs font-black uppercase" style={{ color: draft.accent }}>
              {draft.accent}
            </span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2 sm:gap-3">
          <label className="min-w-0 break-words rounded-xl border border-border bg-surface p-2 text-xs font-bold text-muted-foreground focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 sm:p-3">
            Background
            <input
              type="color"
              value={draft.bg}
              onChange={e => {
                setDraft({ ...draft, id: 'custom', bg: e.target.value })
                if (error) setError('')
              }}
              className="mt-2 block size-6 cursor-pointer rounded focus-visible:outline-none sm:size-8"
            />
          </label>
          <label className="min-w-0 break-words rounded-xl border border-border bg-surface p-2 text-xs font-bold text-muted-foreground focus-within:border-brand focus-within:ring-2 focus-within:ring-brand/40 sm:p-3">
            Text color
            <input
              type="color"
              value={draft.text}
              onChange={e => {
                setDraft({ ...draft, id: 'custom', text: e.target.value })
                if (error) setError('')
              }}
              className="mt-2 block size-6 cursor-pointer rounded focus-visible:outline-none sm:size-8"
            />
          </label>
        </div>

        <p className="mt-6 text-xs font-bold uppercase tracking-widest text-muted-foreground">Banner image</p>
        <div className="mt-2">
          <button
            type="button"
            onClick={() => bannerInputRef.current?.click()}
            className="block w-full break-words rounded-xl border border-dashed border-border bg-surface p-3 text-left text-xs text-muted-foreground hover:bg-surface-2"
          >
            {bannerCrop ? 'New banner cropped — click to replace' : 'Click to choose a banner (3:1 crop)'}
          </button>
          <input
            ref={bannerInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="hidden"
            tabIndex={-1}
            onChange={async e => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              setError('')
              const message = await imageFileError(file, 'banner')
              if (message) {
                setError(message)
                return
              }
              setBannerCrop(file)
            }}
          />
        </div>

        {error && <p className="mt-4 break-words text-sm font-semibold text-error">{error}</p>}

        <div className="mt-6 flex flex-col gap-2 sm:flex-row sm:gap-3">
          <Button
            variant="outline"
            onClick={resetToDefault}
            className="h-auto min-h-9 w-full whitespace-normal border-border py-2 sm:flex-1"
          >
            Reset to Default
          </Button>
          <Button
            onClick={() => void save()}
            disabled={saving}
            className="h-auto min-h-9 w-full whitespace-normal bg-brand py-2 font-black text-brand-foreground disabled:opacity-50 sm:flex-1"
          >
            {saving ? <Loader2 size={16} className="mr-2 animate-spin" /> : <Check size={16} className="mr-2" />}
            {saving ? 'Saving…' : 'Save changes'}
          </Button>
        </div>

        {avatarCrop && (
          <CropDialog
            file={avatarCrop}
            shape="circle"
            title="Crop profile picture"
            onCancel={() => setAvatarCrop(null)}
            onDone={cropped => {
              setAvatarCrop(null)
              // the cropped file is held until save; preview it immediately
              const url = URL.createObjectURL(cropped)
              setDraftAvatar(url)
              // stash the file for the presign path
              avatarTmp = cropped
            }}
          />
        )}
        {bannerCrop && (
          <CropDialog
            file={bannerCrop}
            shape="rect"
            title="Crop banner"
            onCancel={() => setBannerCrop(null)}
            onDone={cropped => {
              setBannerCrop(null)
              const url = URL.createObjectURL(cropped)
              setDraftBanner(url)
              bannerTmp = cropped
            }}
          />
        )}
      </div>
    </div>
  )
}

// files held after crop, uploaded on save
let avatarTmp: File | null = null
let bannerTmp: File | null = null


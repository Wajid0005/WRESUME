'use client';

import { useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { Basics, ProfileLink } from '@/types/vault';
import { SectionFrame, VaultInput } from './VaultUI';

async function resizeImageToDataUrl(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable.');

  const minSide = Math.min(bitmap.width, bitmap.height);
  const sx = (bitmap.width - minSide) / 2;
  const sy = (bitmap.height - minSide) / 2;
  ctx.drawImage(bitmap, sx, sy, minSide, minSide, 0, 0, size, size);
  bitmap.close();
  return canvas.toDataURL('image/jpeg', 0.82);
}

export function BasicsSection() {
  const { vault, saveBasics } = useVault();
  const [form, setForm] = useState<Basics>(vault.basics);
  const [savedNotice, setSavedNotice] = useState(false);
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const updateLink = (id: string, patch: Partial<ProfileLink>) => {
    setForm((prev) => ({
      ...prev,
      links: prev.links.map((link) =>
        link.id === id ? { ...link, ...patch } : link,
      ),
    }));
  };

  const addLink = () => {
    setForm((prev) => ({
      ...prev,
      links: [...prev.links, { id: createClientId(), label: '', url: '' }],
    }));
  };

  const removeLink = (id: string) => {
    setForm((prev) => ({
      ...prev,
      links: prev.links.filter((link) => link.id !== id),
    }));
  };

  const handleAvatarUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setAvatarError(null);
    try {
      const dataUrl = await resizeImageToDataUrl(file);
      const next = { ...form, avatarUrl: dataUrl };
      setForm(next);
      await saveBasics(next);
      setSavedNotice(true);
      window.setTimeout(() => setSavedNotice(false), 2500);
    } catch {
      setAvatarError('Could not process that image. Try a PNG or JPG.');
    } finally {
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleRemoveAvatar = async () => {
    const next = { ...form, avatarUrl: '' };
    setForm(next);
    await saveBasics(next);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanedLinks = form.links.filter(
      (l) => l.label.trim() || l.url.trim(),
    );
    await saveBasics({ ...form, links: cleanedLinks });
    setSavedNotice(true);
    window.setTimeout(() => setSavedNotice(false), 2500);
  };

  const initial = form.fullName.trim().charAt(0).toUpperCase() || 'W';

  return (
    <SectionFrame
      title="Basics"
      subtitle="Your photo, contact header, and links."
    >
      <form
        onSubmit={handleSubmit}
        className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7]/60 flex flex-col gap-5"
      >
        {/* Profile photo uploader */}
        <div className="flex flex-wrap items-center gap-4 pb-4 border-b border-[#E4E0D7]">
          <div className="w-[64px] h-[64px] rounded-[16px] bg-[#B7341F] text-[#F7F5F0] font-heading text-[26px] font-semibold flex items-center justify-center overflow-hidden shrink-0">
            {form.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={form.avatarUrl}
                alt="Your profile"
                className="w-full h-full object-cover"
              />
            ) : (
              initial
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-[13px] font-medium text-[#5F5E5A]">
              Profile picture (shown on the top-right badge)
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <input
                ref={fileRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleAvatarUpload}
                className="sr-only"
                id="avatar-upload-input"
              />
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="min-h-[40px] px-4 rounded-[12px] border border-[#D8D4CA] text-[13px] font-semibold text-[#1C1C1E] hover:border-[#1C1C1E] cursor-pointer"
              >
                {form.avatarUrl ? 'Change photo' : 'Upload photo'}
              </button>
              {form.avatarUrl ? (
                <button
                  type="button"
                  onClick={handleRemoveAvatar}
                  className="min-h-[40px] px-3 rounded-[12px] text-[13px] text-[#B7341F] hover:bg-[#B7341F]/5 cursor-pointer"
                >
                  Remove
                </button>
              ) : null}
            </div>
            {avatarError ? (
              <span className="text-[12px] text-[#B7341F]">{avatarError}</span>
            ) : null}
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <VaultInput
            id="basics-name"
            label="Full name"
            placeholder="e.g. Wajid Iqbal"
            value={form.fullName}
            onChange={(e) => setForm({ ...form, fullName: e.target.value })}
          />
          <VaultInput
            id="basics-headline"
            label="Headline / target role"
            placeholder="e.g. Data Science & AI Student"
            value={form.headline}
            onChange={(e) => setForm({ ...form, headline: e.target.value })}
          />
          <VaultInput
            id="basics-city"
            label="City"
            placeholder="e.g. Kolkata, India"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
          />
          <VaultInput
            id="basics-email"
            label="Email"
            type="email"
            placeholder="you@example.com"
            value={form.email}
            onChange={(e) => setForm({ ...form, email: e.target.value })}
          />
          <VaultInput
            id="basics-phone"
            label="Phone"
            type="tel"
            placeholder="+91 98765 43210"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
        </div>

        <div className="pt-2 border-t border-[#E4E0D7] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <span className="text-[13px] font-medium text-[#5F5E5A]">
              Links (GitHub, LinkedIn, Portfolio)
            </span>
            <button
              type="button"
              onClick={addLink}
              className="min-h-[44px] px-3 rounded-[14px] text-[14px] font-medium text-[#B7341F] hover:bg-[#B7341F]/5 transition-colors cursor-pointer"
            >
              + Add link
            </button>
          </div>

          {form.links.length === 0 ? (
            <p className="text-[13px] text-[#5F5E5A]">No links added yet.</p>
          ) : (
            <div className="flex flex-col gap-3">
              {form.links.map((link, index) => (
                <div
                  key={link.id}
                  className="grid grid-cols-1 sm:grid-cols-[160px_1fr_auto] gap-2.5 items-end"
                >
                  <VaultInput
                    id={`link-label-${index}`}
                    label="Label"
                    placeholder="GitHub"
                    value={link.label}
                    onChange={(e) =>
                      updateLink(link.id, { label: e.target.value })
                    }
                  />
                  <VaultInput
                    id={`link-url-${index}`}
                    label="URL"
                    placeholder="github.com/username"
                    value={link.url}
                    onChange={(e) =>
                      updateLink(link.id, { url: e.target.value })
                    }
                  />
                  <button
                    type="button"
                    onClick={() => removeLink(link.id)}
                    className="min-h-[48px] px-3.5 rounded-[14px] text-[14px] text-[#B7341F] border border-[#E4E0D7] hover:bg-[#B7341F]/5 transition-colors cursor-pointer"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 flex items-center justify-between gap-3">
          <span
            className={`text-[13px] ${
              savedNotice ? 'text-[#3D6B45] font-medium' : 'text-transparent'
            }`}
          >
            Saved to Personal info
          </span>
          <button
            type="submit"
            className="min-h-[48px] px-6 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[15px] font-semibold hover:bg-[#1C1C1E]/90 transition-colors cursor-pointer"
          >
            Save basics
          </button>
        </div>
      </form>
    </SectionFrame>
  );
}

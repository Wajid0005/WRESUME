'use client';

import { useState, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { AchievementItem } from '@/types/vault';
import {
  EmptySectionState,
  SectionFrame,
  VaultInput,
  VaultTextArea,
} from './VaultUI';

const BLANK_FORM: Omit<AchievementItem, 'id'> = {
  title: '',
  issuer: '',
  date: '',
  description: '',
};

export function AchievementsSection() {
  const { vault, upsertAchievement, deleteAchievement } = useVault();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<Omit<AchievementItem, 'id'>>(BLANK_FORM);

  const openNew = () => {
    setEditingId(null);
    setForm(BLANK_FORM);
    setIsOpen(true);
  };

  const openEdit = (item: AchievementItem) => {
    setEditingId(item.id);
    setForm({
      title: item.title,
      issuer: item.issuer,
      date: item.date,
      description: item.description,
    });
    setIsOpen(true);
  };

  const closeForm = () => {
    setIsOpen(false);
    setEditingId(null);
    setForm(BLANK_FORM);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!form.title.trim()) return;
    await upsertAchievement({
      id: editingId ?? createClientId(),
      ...form,
    });
    closeForm();
  };

  return (
    <SectionFrame
      title="Achievements"
      subtitle="Awards, certifications, hackathons, and milestones."
      actionLabel={isOpen ? undefined : '+ Add achievement'}
      onAction={isOpen ? undefined : openNew}
    >
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7] flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <VaultInput
              id="ach-title"
              label="Title"
              placeholder="e.g. Kaggle Bronze Medal"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <VaultInput
              id="ach-issuer"
              label="Issuer / Event (optional)"
              placeholder="e.g. Kaggle / University"
              value={form.issuer}
              onChange={(e) => setForm({ ...form, issuer: e.target.value })}
            />
            <VaultInput
              id="ach-date"
              label="Date / Year (optional)"
              placeholder="e.g. 2025"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>
          <VaultTextArea
            id="ach-desc"
            label="Details (optional)"
            placeholder="Brief 1-line summary of the achievement"
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
          />
          <div className="flex justify-end gap-2.5 pt-1">
            <button
              type="button"
              onClick={closeForm}
              className="min-h-[44px] px-4 rounded-[14px] border border-[#D8D4CA] text-[14px] font-medium text-[#1C1C1E] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="min-h-[44px] px-5 rounded-[14px] bg-[#1C1C1E] text-[#F7F5F0] text-[14px] font-semibold cursor-pointer"
            >
              {editingId ? 'Save changes' : 'Add achievement'}
            </button>
          </div>
        </form>
      ) : null}

      {vault.achievements.length === 0 && !isOpen ? (
        <EmptySectionState
          message="No achievements added yet."
          actionLabel="Add an achievement"
          onAction={openNew}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {vault.achievements.map((item) => (
            <div
              key={item.id}
              className="rounded-[20px] bg-[#FFFFFF] p-5 border border-[#E4E0D7]/60 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  {item.title}
                </div>
                {item.issuer || item.date ? (
                  <div className="text-[14px] text-[#5F5E5A]">
                    {[item.issuer, item.date].filter(Boolean).join(' · ')}
                  </div>
                ) : null}
                {item.description ? (
                  <p className="text-[14px] text-[#1C1C1E] pt-1">
                    {item.description}
                  </p>
                ) : null}
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(item)}
                  className="min-h-[44px] px-3.5 rounded-[14px] border border-[#E4E0D7] text-[14px] font-medium text-[#1C1C1E] hover:border-[#1C1C1E] cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteAchievement(item.id)}
                  className="min-h-[44px] px-3.5 rounded-[14px] text-[14px] font-medium text-[#B7341F] hover:bg-[#B7341F]/5 cursor-pointer"
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionFrame>
  );
}

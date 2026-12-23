'use client';

import { useState, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { SkillGroup } from '@/types/vault';
import { EmptySectionState, SectionFrame, VaultInput } from './VaultUI';

interface FormState {
  category: string;
  itemsRaw: string;
}

const BLANK_FORM: FormState = {
  category: '',
  itemsRaw: '',
};

export function SkillsSection() {
  const { vault, upsertSkillGroup, deleteSkillGroup } = useVault();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<FormState>(BLANK_FORM);

  const openNew = () => {
    setEditingId(null);
    setForm(BLANK_FORM);
    setIsOpen(true);
  };

  const openEdit = (item: SkillGroup) => {
    setEditingId(item.id);
    setForm({
      category: item.category,
      itemsRaw: item.items.join(', '),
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
    const items = form.itemsRaw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (!form.category.trim() && items.length === 0) return;
    await upsertSkillGroup({
      id: editingId ?? createClientId(),
      category: form.category.trim() || 'Skills',
      items,
    });
    closeForm();
  };

  return (
    <SectionFrame
      title="Skills"
      subtitle="Group skills cleanly for ATS scanning."
      actionLabel={isOpen ? undefined : '+ Add skill group'}
      onAction={isOpen ? undefined : openNew}
    >
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7] flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <VaultInput
              id="skill-category"
              label="Category"
              placeholder="e.g. Languages, Data & ML, Tools"
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
              required
            />
            <VaultInput
              id="skill-items"
              label="Skills (comma-separated)"
              placeholder="Python, SQL, pandas, scikit-learn"
              value={form.itemsRaw}
              onChange={(e) => setForm({ ...form, itemsRaw: e.target.value })}
              required
            />
          </div>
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
              {editingId ? 'Save changes' : 'Add skill group'}
            </button>
          </div>
        </form>
      ) : null}

      {vault.skills.length === 0 && !isOpen ? (
        <EmptySectionState
          message="No skill groups added yet."
          actionLabel="Add your skills"
          onAction={openNew}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {vault.skills.map((group) => (
            <div
              key={group.id}
              className="rounded-[20px] bg-[#FFFFFF] p-5 border border-[#E4E0D7]/60 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-1.5">
                <div className="font-semibold text-[15px] text-[#1C1C1E]">
                  {group.category}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {group.items.map((skill, i) => (
                    <span
                      key={i}
                      className="rounded-full bg-[#F7F5F0] border border-[#E4E0D7] px-3 py-1 text-[13px] text-[#1C1C1E]"
                    >
                      {skill}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => openEdit(group)}
                  className="min-h-[44px] px-3.5 rounded-[14px] border border-[#E4E0D7] text-[14px] font-medium text-[#1C1C1E] hover:border-[#1C1C1E] cursor-pointer"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => deleteSkillGroup(group.id)}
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

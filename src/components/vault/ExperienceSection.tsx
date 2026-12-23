'use client';

import { useState, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { ExperienceItem } from '@/types/vault';
import {
  EmptySectionState,
  SectionFrame,
  VaultInput,
  VaultTextArea,
  formatBulletLines,
  parseBulletLines,
} from './VaultUI';

interface FormState {
  role: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bulletsRaw: string;
}

const BLANK_FORM: FormState = {
  role: '',
  company: '',
  location: '',
  startDate: '',
  endDate: '',
  isCurrent: false,
  bulletsRaw: '',
};

export function ExperienceSection() {
  const { vault, upsertExperience, deleteExperience } = useVault();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<FormState>(BLANK_FORM);

  const openNew = () => {
    setEditingId(null);
    setForm(BLANK_FORM);
    setIsOpen(true);
  };

  const openEdit = (item: ExperienceItem) => {
    setEditingId(item.id);
    setForm({
      role: item.role,
      company: item.company,
      location: item.location,
      startDate: item.startDate,
      endDate: item.endDate,
      isCurrent: item.isCurrent,
      bulletsRaw: formatBulletLines(item.bullets),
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
    if (!form.role.trim() && !form.company.trim()) return;
    await upsertExperience({
      id: editingId ?? createClientId(),
      role: form.role,
      company: form.company,
      location: form.location,
      startDate: form.startDate,
      endDate: form.isCurrent ? 'Present' : form.endDate,
      isCurrent: form.isCurrent,
      bullets: parseBulletLines(form.bulletsRaw),
    });
    closeForm();
  };

  return (
    <SectionFrame
      title="Experience"
      subtitle="Internships, part-time roles, and work history."
      actionLabel={isOpen ? undefined : '+ Add experience'}
      onAction={isOpen ? undefined : openNew}
    >
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7] flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <VaultInput
              id="exp-role"
              label="Role / Title"
              placeholder="e.g. Data Science Intern"
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              required
            />
            <VaultInput
              id="exp-company"
              label="Company / Organization"
              placeholder="e.g. Acme Analytics"
              value={form.company}
              onChange={(e) => setForm({ ...form, company: e.target.value })}
              required
            />
            <VaultInput
              id="exp-location"
              label="Location (optional)"
              placeholder="Remote / Kolkata"
              value={form.location}
              onChange={(e) => setForm({ ...form, location: e.target.value })}
            />
            <div className="flex items-end pb-1">
              <label className="min-h-[44px] inline-flex items-center gap-2.5 text-[14px] text-[#1C1C1E] cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isCurrent}
                  onChange={(e) =>
                    setForm({ ...form, isCurrent: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#B7341F]"
                />
                <span>Currently working here</span>
              </label>
            </div>
            <VaultInput
              id="exp-start"
              label="Start date"
              placeholder="e.g. May 2025"
              value={form.startDate}
              onChange={(e) => setForm({ ...form, startDate: e.target.value })}
            />
            {!form.isCurrent ? (
              <VaultInput
                id="exp-end"
                label="End date"
                placeholder="e.g. Aug 2025"
                value={form.endDate}
                onChange={(e) => setForm({ ...form, endDate: e.target.value })}
              />
            ) : null}
          </div>

          <VaultTextArea
            id="exp-bullets"
            label="Key contributions"
            hint="One bullet per line"
            placeholder={
              'Built ETL pipeline in Python reducing prep time by 35%\nEvaluated model accuracy across 10k samples'
            }
            value={form.bulletsRaw}
            onChange={(e) => setForm({ ...form, bulletsRaw: e.target.value })}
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
              {editingId ? 'Save changes' : 'Add experience'}
            </button>
          </div>
        </form>
      ) : null}

      {vault.experience.length === 0 && !isOpen ? (
        <EmptySectionState
          message="No experience entries yet."
          actionLabel="Add work or internship"
          onAction={openNew}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {vault.experience.map((item) => (
            <div
              key={item.id}
              className="rounded-[20px] bg-[#FFFFFF] p-5 border border-[#E4E0D7]/60 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  {item.role}
                </div>
                <div className="text-[14px] text-[#5F5E5A]">
                  {[item.company, item.location].filter(Boolean).join(' · ')}
                </div>
                {item.startDate || item.endDate ? (
                  <div className="text-[13px] text-[#5F5E5A]">
                    {[
                      item.startDate,
                      item.isCurrent ? 'Present' : item.endDate,
                    ]
                      .filter(Boolean)
                      .join(' – ')}
                  </div>
                ) : null}
                {item.bullets.length > 0 ? (
                  <ul className="list-disc pl-5 pt-1 text-[14px] text-[#1C1C1E] space-y-1">
                    {item.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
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
                  onClick={() => deleteExperience(item.id)}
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

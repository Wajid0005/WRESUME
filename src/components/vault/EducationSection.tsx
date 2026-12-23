'use client';

import { useState, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { EducationItem } from '@/types/vault';
import {
  EmptySectionState,
  SectionFrame,
  VaultInput,
  VaultTextArea,
} from './VaultUI';

const BLANK_FORM: Omit<EducationItem, 'id'> = {
  institution: '',
  degree: '',
  field: '',
  startYear: '',
  endYear: '',
  grade: '',
  notes: '',
};

export function EducationSection() {
  const { vault, upsertEducation, deleteEducation } = useVault();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<Omit<EducationItem, 'id'>>(BLANK_FORM);

  const openNew = () => {
    setEditingId(null);
    setForm(BLANK_FORM);
    setIsOpen(true);
  };

  const openEdit = (item: EducationItem) => {
    setEditingId(item.id);
    setForm({
      institution: item.institution,
      degree: item.degree,
      field: item.field,
      startYear: item.startYear,
      endYear: item.endYear,
      grade: item.grade,
      notes: item.notes,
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
    if (!form.institution.trim() && !form.degree.trim()) return;
    await upsertEducation({
      id: editingId ?? createClientId(),
      ...form,
    });
    closeForm();
  };

  return (
    <SectionFrame
      title="Education"
      subtitle="Degrees, institutions, grades, and key coursework."
      actionLabel={isOpen ? undefined : '+ Add education'}
      onAction={isOpen ? undefined : openNew}
    >
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7] flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <VaultInput
              id="edu-institution"
              label="Institution"
              placeholder="e.g. IIT Guwahati"
              value={form.institution}
              onChange={(e) =>
                setForm({ ...form, institution: e.target.value })
              }
              required
            />
            <VaultInput
              id="edu-degree"
              label="Degree"
              placeholder="e.g. B.Sc. (Hons.)"
              value={form.degree}
              onChange={(e) => setForm({ ...form, degree: e.target.value })}
            />
            <VaultInput
              id="edu-field"
              label="Field of study"
              placeholder="e.g. Data Science & AI"
              value={form.field}
              onChange={(e) => setForm({ ...form, field: e.target.value })}
            />
            <VaultInput
              id="edu-grade"
              label="CGPA / Grade"
              placeholder="e.g. 8.2 / 10"
              value={form.grade}
              onChange={(e) => setForm({ ...form, grade: e.target.value })}
            />
            <VaultInput
              id="edu-start"
              label="Start year"
              placeholder="e.g. 2024"
              value={form.startYear}
              onChange={(e) => setForm({ ...form, startYear: e.target.value })}
            />
            <VaultInput
              id="edu-end"
              label="End year (or Expected)"
              placeholder="e.g. 2028"
              value={form.endYear}
              onChange={(e) => setForm({ ...form, endYear: e.target.value })}
            />
          </div>
          <VaultTextArea
            id="edu-notes"
            label="Relevant coursework or notes (optional)"
            placeholder="Linear Algebra, Probability, Machine Learning"
            value={form.notes}
            onChange={(e) => setForm({ ...form, notes: e.target.value })}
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
              {editingId ? 'Save changes' : 'Add education'}
            </button>
          </div>
        </form>
      ) : null}

      {vault.education.length === 0 && !isOpen ? (
        <EmptySectionState
          message="No education entries yet."
          actionLabel="Add your first degree"
          onAction={openNew}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {vault.education.map((item) => (
            <div
              key={item.id}
              className="rounded-[20px] bg-[#FFFFFF] p-5 border border-[#E4E0D7]/60 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  {item.institution}
                </div>
                <div className="text-[14px] text-[#5F5E5A]">
                  {[item.degree, item.field].filter(Boolean).join(' · ')}
                  {item.grade ? ` · ${item.grade}` : ''}
                </div>
                {item.startYear || item.endYear ? (
                  <div className="text-[13px] text-[#5F5E5A]">
                    {[item.startYear, item.endYear].filter(Boolean).join(' – ')}
                  </div>
                ) : null}
                {item.notes ? (
                  <p className="text-[13px] text-[#5F5E5A] pt-1">
                    {item.notes}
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
                  onClick={() => deleteEducation(item.id)}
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

'use client';

import { useState, type FormEvent } from 'react';
import { useVault } from '@/components/VaultProvider';
import { createClientId } from '@/lib/vault/repository';
import type { ProjectItem } from '@/types/vault';
import {
  EmptySectionState,
  SectionFrame,
  VaultInput,
  VaultTextArea,
  formatBulletLines,
  parseBulletLines,
} from './VaultUI';

interface FormState {
  title: string;
  stack: string;
  link: string;
  period: string;
  bulletsRaw: string;
}

const BLANK_FORM: FormState = {
  title: '',
  stack: '',
  link: '',
  period: '',
  bulletsRaw: '',
};

export function ProjectsSection() {
  const { vault, upsertProject, deleteProject } = useVault();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [form, setForm] = useState<FormState>(BLANK_FORM);

  const openNew = () => {
    setEditingId(null);
    setForm(BLANK_FORM);
    setIsOpen(true);
  };

  const openEdit = (item: ProjectItem) => {
    setEditingId(item.id);
    setForm({
      title: item.title,
      stack: item.stack,
      link: item.link,
      period: item.period,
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
    if (!form.title.trim()) return;
    await upsertProject({
      id: editingId ?? createClientId(),
      title: form.title,
      stack: form.stack,
      link: form.link,
      period: form.period,
      bullets: parseBulletLines(form.bulletsRaw),
    });
    closeForm();
  };

  return (
    <SectionFrame
      title="Projects"
      subtitle="Data science builds, research, and engineering projects."
      actionLabel={isOpen ? undefined : '+ Add project'}
      onAction={isOpen ? undefined : openNew}
    >
      {isOpen ? (
        <form
          onSubmit={handleSubmit}
          className="rounded-[20px] bg-[#FFFFFF] p-5 sm:p-6 border border-[#E4E0D7] flex flex-col gap-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <VaultInput
              id="proj-title"
              label="Project title"
              placeholder="e.g. Customer Churn Predictor"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              required
            />
            <VaultInput
              id="proj-stack"
              label="Tools / Tech stack"
              placeholder="e.g. Python, XGBoost, SQL"
              value={form.stack}
              onChange={(e) => setForm({ ...form, stack: e.target.value })}
            />
            <VaultInput
              id="proj-link"
              label="Link (optional)"
              placeholder="github.com/username/project"
              value={form.link}
              onChange={(e) => setForm({ ...form, link: e.target.value })}
            />
            <VaultInput
              id="proj-period"
              label="Date / Period (optional)"
              placeholder="e.g. Oct 2025"
              value={form.period}
              onChange={(e) => setForm({ ...form, period: e.target.value })}
            />
          </div>

          <VaultTextArea
            id="proj-bullets"
            label="What you built and results"
            hint="One bullet per line"
            placeholder={
              'Trained gradient-boosted classifier achieving 0.89 ROC-AUC\nDeployed interactive evaluation dashboard with Streamlit'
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
              {editingId ? 'Save changes' : 'Add project'}
            </button>
          </div>
        </form>
      ) : null}

      {vault.projects.length === 0 && !isOpen ? (
        <EmptySectionState
          message="No projects added yet."
          actionLabel="Add your first project"
          onAction={openNew}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {vault.projects.map((item) => (
            <div
              key={item.id}
              className="rounded-[20px] bg-[#FFFFFF] p-5 border border-[#E4E0D7]/60 flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3"
            >
              <div className="flex flex-col gap-1">
                <div className="font-semibold text-[16px] text-[#1C1C1E]">
                  {item.title}
                </div>
                {item.stack || item.period ? (
                  <div className="text-[14px] text-[#5F5E5A]">
                    {[item.stack, item.period].filter(Boolean).join(' · ')}
                  </div>
                ) : null}
                {item.link ? (
                  <div className="text-[13px] text-[#264A73] break-all">
                    {item.link}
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
                  onClick={() => deleteProject(item.id)}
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

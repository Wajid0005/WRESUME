'use client';

import { useState } from 'react';
import Link from 'next/link';
import { AppShell, WBadge } from '@/components/AppShell';
import { ResumePdfImporter } from '@/components/ResumePdfImporter';
import { useVault } from '@/components/VaultProvider';
import { AchievementsSection } from '@/components/vault/AchievementsSection';
import { BasicsSection } from '@/components/vault/BasicsSection';
import { EducationSection } from '@/components/vault/EducationSection';
import { ExperienceSection } from '@/components/vault/ExperienceSection';
import { ProjectsSection } from '@/components/vault/ProjectsSection';
import { SkillsSection } from '@/components/vault/SkillsSection';
import type { VaultSectionKey } from '@/types/vault';

const SECTION_DESCRIPTIONS: Record<VaultSectionKey, string> = {
  basics: 'Photo, contact & links',
  education: 'Degrees & courses',
  experience: 'Work & internships',
  projects: 'Code & builds',
  skills: 'Tools & languages',
  achievements: 'Awards & proof',
};

export default function PersonalInfoPage() {
  const { completeness, isLoaded, error } = useVault();
  const [activeTab, setActiveTab] = useState<VaultSectionKey>('basics');

  return (
    <AppShell>
      <div className="flex flex-col gap-6">
        <header className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-heading text-[32px] md:text-[40px] font-semibold leading-tight text-[#1C1C1E]">
                Personal info
              </h1>
              <p className="text-[15px] text-[#5F5E5A] mt-1">
                Your verified profile and photo. Everything on your resume comes from here.
              </p>
            </div>
            <div className="sm:hidden">
              <WBadge />
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <Link
              href="/resume"
              className="min-h-[44px] px-5 rounded-[14px] border border-[#1C1C1E] text-[14px] font-semibold text-[#1C1C1E] inline-flex items-center justify-center hover:bg-[#1C1C1E] hover:text-[#F7F5F0] transition-colors"
            >
              Preview resume →
            </Link>
            <div className="hidden sm:block">
              <WBadge />
            </div>
          </div>
        </header>

        <ResumePdfImporter compact />

        {error ? (
          <div className="rounded-[20px] bg-[#FFFFFF] border border-[#B7341F]/30 p-5 text-[14px] text-[#B7341F]">
            {error}
          </div>
        ) : null}

        <div
          role="tablist"
          aria-label="Personal info sections"
          className="grid grid-cols-2 sm:grid-cols-3 gap-3"
        >
          {completeness.sections.map((section) => {
            const active = activeTab === section.key;
            const statusText =
              section.key === 'basics'
                ? section.complete
                  ? 'Ready'
                  : 'Incomplete'
                : `${section.count} ${section.count === 1 ? 'item' : 'items'}`;

            return (
              <button
                key={section.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(section.key)}
                className={`min-h-[68px] rounded-[16px] p-3.5 text-left transition-colors cursor-pointer border ${
                  active
                    ? 'bg-[#1C1C1E] text-[#F7F5F0] border-[#1C1C1E]'
                    : 'bg-[#FFFFFF] text-[#1C1C1E] border-[#E4E0D7]/80 hover:border-[#1C1C1E]/40'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[14px]">
                    {section.label}
                  </span>
                  <span
                    className={`text-[11px] font-medium whitespace-nowrap shrink-0 ${
                      active
                        ? 'text-[#CFCBC2]'
                        : section.complete
                          ? 'text-[#3D6B45]'
                          : 'text-[#5F5E5A]'
                    }`}
                  >
                    {statusText}
                  </span>
                </div>
                <div
                  className={`text-[12px] mt-1 ${
                    active ? 'text-[#CFCBC2]' : 'text-[#5F5E5A]'
                  }`}
                >
                  {SECTION_DESCRIPTIONS[section.key]}
                </div>
              </button>
            );
          })}
        </div>

        {!isLoaded ? (
          <div className="rounded-[20px] bg-[#FFFFFF] p-8 text-[14px] text-[#5F5E5A]">
            Loading your personal info from Supabase...
          </div>
        ) : (
          <div role="tabpanel">
            {activeTab === 'basics' && <BasicsSection />}
            {activeTab === 'education' && <EducationSection />}
            {activeTab === 'experience' && <ExperienceSection />}
            {activeTab === 'projects' && <ProjectsSection />}
            {activeTab === 'skills' && <SkillsSection />}
            {activeTab === 'achievements' && <AchievementsSection />}
          </div>
        )}
      </div>
    </AppShell>
  );
}

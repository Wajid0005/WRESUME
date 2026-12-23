export interface ProfileLink {
  id: string;
  label: string;
  url: string;
}

export interface Basics {
  fullName: string;
  headline: string;
  city: string;
  email: string;
  phone: string;
  avatarUrl: string;
  links: ProfileLink[];
}

export interface EducationItem {
  id: string;
  institution: string;
  degree: string;
  field: string;
  startYear: string;
  endYear: string;
  grade: string;
  notes: string;
}

export interface ExperienceItem {
  id: string;
  role: string;
  company: string;
  location: string;
  startDate: string;
  endDate: string;
  isCurrent: boolean;
  bullets: string[];
}

export interface ProjectItem {
  id: string;
  title: string;
  stack: string;
  link: string;
  period: string;
  bullets: string[];
}

export interface SkillGroup {
  id: string;
  category: string;
  items: string[];
}

export interface AchievementItem {
  id: string;
  title: string;
  issuer: string;
  date: string;
  description: string;
}

export interface VaultData {
  basics: Basics;
  education: EducationItem[];
  experience: ExperienceItem[];
  projects: ProjectItem[];
  skills: SkillGroup[];
  achievements: AchievementItem[];
}

export type VaultSectionKey =
  | 'basics'
  | 'education'
  | 'experience'
  | 'projects'
  | 'skills'
  | 'achievements';

export const EMPTY_BASICS: Basics = {
  fullName: '',
  headline: '',
  city: '',
  email: '',
  phone: '',
  avatarUrl: '',
  links: [],
};

export const EMPTY_VAULT: VaultData = {
  basics: EMPTY_BASICS,
  education: [],
  experience: [],
  projects: [],
  skills: [],
  achievements: [],
};

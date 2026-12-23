import { redirect } from 'next/navigation';

export default function LegacyProjectsRedirect() {
  redirect('/work?tab=projects');
}

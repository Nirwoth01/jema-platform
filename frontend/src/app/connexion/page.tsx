import type { Metadata } from 'next';
import { AuthExperience } from '@/components/AuthExperience';

export const metadata: Metadata = { title: 'Connexion' };

export default function SignInPage() {
  return <AuthExperience initialMode="login" />;
}

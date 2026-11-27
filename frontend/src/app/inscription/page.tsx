import type { Metadata } from 'next';
import { AuthExperience } from '@/components/AuthExperience';

export const metadata: Metadata = { title: 'Créer un compte' };

export default function SignUpPage() {
  return <AuthExperience initialMode="register" />;
}

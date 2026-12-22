import type { Metadata } from 'next';
import { LegalPageView } from '@/components/LegalPageView';
import { TERMS_SECTIONS } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Terms of service - Luminova Love',
  description:
    'The rules for using Luminova: who can use it, your content, acceptable use, third-party media and availability.',
};

export default function TermsPage() {
  return (
    <LegalPageView
      eyebrow="the house rules"
      title="Terms of service"
      intro="The short rules for sharing a space for two - written like a person, not a law firm."
      chips={['For two people', 'Your content stays yours', 'Official media embeds only']}
      sections={TERMS_SECTIONS}
    />
  );
}

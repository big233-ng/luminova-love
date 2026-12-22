import type { Metadata } from 'next';
import { LegalPageView } from '@/components/LegalPageView';
import { PRIVACY_SECTIONS, TERMS_SECTIONS } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Privacy & terms - Luminova Love',
  description:
    'How Luminova keeps your room private: end-to-end encrypted messages, device-held keys, official media embeds and the data you control.',
};

export default function LegalPage() {
  return (
    <LegalPageView
      eyebrow="the fine print, softly"
      title="Privacy & terms"
      intro="Plain-language notes on what a room remembers, what stays encrypted on your own device, and where the films and songs actually come from."
      chips={['End-to-end encrypted messages', 'No ad trackers', 'Official media embeds only']}
      sections={[...PRIVACY_SECTIONS, ...TERMS_SECTIONS]}
    />
  );
}

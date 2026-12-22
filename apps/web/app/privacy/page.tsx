import type { Metadata } from 'next';
import { LegalPageView } from '@/components/LegalPageView';
import { PRIVACY_SECTIONS } from '@/lib/legal';

export const metadata: Metadata = {
  title: 'Privacy policy - Luminova Love',
  description:
    'What Luminova keeps, how messages stay end-to-end encrypted, how linked Google and Spotify data is handled, and the controls you have.',
};

export default function PrivacyPage() {
  return (
    <LegalPageView
      eyebrow="what stays where"
      title="Privacy policy"
      intro="Plain-language notes on what a room remembers, what stays encrypted on your own device, and how optional linked accounts are handled."
      chips={['End-to-end encrypted messages', 'No ad trackers', 'Read-only account linking']}
      sections={PRIVACY_SECTIONS}
    />
  );
}

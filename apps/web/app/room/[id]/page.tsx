import { Suspense } from 'react';
import RoomClient from '@/components/RoomClient';

export default function RoomPage({ params }: { params: { id: string } }) {
  return (
    <Suspense
      fallback={
        <main className="flex min-h-screen items-center justify-center text-5xl">
          💗
        </main>
      }
    >
      <RoomClient roomCode={params.id} />
    </Suspense>
  );
}

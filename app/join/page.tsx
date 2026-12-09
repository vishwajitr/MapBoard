import type { Metadata } from 'next';
import JoinForm from './JoinForm';

export const metadata: Metadata = { title: 'List your shop on sweetspots.tech' };

export default function JoinPage() {
  return (
    <main className="page">
      <div className="page-top"><a href="/">Back to map</a></div>
      <JoinForm />
    </main>
  );
}

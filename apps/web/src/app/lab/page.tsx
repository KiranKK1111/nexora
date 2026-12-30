import type { Metadata } from 'next';
import { LabWorkspace } from '@/features/lab/LabWorkspace';

export const metadata: Metadata = { title: 'Coding Lab', description: 'Write, compile and run code in an isolated sandbox, straight from any lesson.' };

export default function LabPage() {
  return <LabWorkspace />;
}

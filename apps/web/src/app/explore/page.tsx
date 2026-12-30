import type { Metadata } from 'next';
import { CatalogExplorer } from '@/features/catalog/CatalogExplorer';
import { getExplorerDomains } from '@/features/catalog/data';

export const metadata: Metadata = { title: 'Learn', description: 'Every subject on Nexora: what is open now and what is planned.' };

export default function ExplorePage() {
  return <CatalogExplorer domains={getExplorerDomains()} />;
}

import Link from 'next/link';
import { ScrollPage } from '@/features/shell/Header';
import { routes } from '@/lib/routes';

export default function NotFound() {
  return (
    <ScrollPage>
    <div className="container-nx grid min-h-[60dvh] place-items-center py-20 text-center">
      <div>
        <div className="eyebrow">404</div>
        <h1 className="mt-3 text-[clamp(30px,5vw,44px)] font-bold">This page is not on the map</h1>
        <p className="mx-auto mt-3 max-w-[46ch] text-ink-2">The address may be mistyped, or the lesson may have moved. Search finds every concept in the roadmap.</p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link href={routes.explore()} className="btn btn-primary">
            Explore subjects
          </Link>
          <Link href={routes.home()} className="btn">
            Go home
          </Link>
        </div>
      </div>
    </div>
    </ScrollPage>
  );
}

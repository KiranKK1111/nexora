import type { ReactNode } from 'react';

/** Re-mounted on every navigation, so each screen settles in while the header stays still. */
export default function Template({ children }: { children: ReactNode }) {
  return <div className="route">{children}</div>;
}

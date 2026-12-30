'use client';

/**
 * The full VS Code workspace, embedded. It is a separate service (VS Code
 * itself, served to the browser, with the JDK, Maven, Python, Node and Git
 * installed), so this component only shows it: one frame per open window, or
 * what to do when the service is not there. The windows themselves are kept by
 * `useVsCodeWindows`.
 */
import { WORKSPACE_URL, labelOf, type VsCodeWindows } from './vscodeWindows';

/**
 * Take over a window's requests for new windows. VS Code calls `window.open` on
 * its own address for "New Window", "Open Folder in New Window" and the like;
 * those become windows in the app's list. Anything else (a link to a web page)
 * is left to the browser. The frame is same-origin, which is what allows this;
 * if it ever is not, the assignment throws and new windows open as browser tabs.
 */
function adopt(frame: HTMLIFrameElement, id: number, vs: VsCodeWindows) {
  const inner = frame.contentWindow;
  if (!inner) return;
  try {
    vs.relabel(id, labelOf(inner.location.search));
    const native = inner.open.bind(inner);
    inner.open = ((url?: string | URL, target?: string, features?: string) => {
      const to = url ? new URL(String(url), inner.location.href) : null;
      if (to && to.origin === inner.location.origin && to.pathname.startsWith(WORKSPACE_URL)) {
        vs.open(to.pathname + to.search + to.hash);
        // Always a window: VS Code reads "nothing came back" as a blocked pop-up and puts up its own dialog.
        return inner;
      }
      return native(url, target, features);
    }) as typeof inner.open;
  } catch {
    /* not same-origin: nothing to take over */
  }
}

export function VsCodeWorkspace({ vs }: { vs: VsCodeWindows }) {
  const { reach } = vs;
  if (reach === 'checking') return <p className="p-6 text-[15px] text-muted">Looking for the workspace…</p>;

  if (reach === 'down') {
    return (
      <div className="pane-scroll">
        <div className="mx-auto max-w-[720px] p-6 sm:p-10">
          <h2 className="text-[clamp(22px,2.6vw,30px)] font-bold">The VS Code workspace is not running.</h2>
          <p className="mt-3 text-[16px] leading-relaxed text-ink-2">
            This tab opens a full VS Code in the browser, with a terminal, a debugger and the Java, Maven, Python, Node and Git toolchains installed. It is a separate service from Quick run, and it has not been started on this deployment.
          </p>
          <p className="mt-5 text-[14px] font-semibold text-muted">To start it on your own machine</p>
          <pre className="mt-2 overflow-x-auto rounded-xl border border-line bg-[var(--nx-stage)] p-4 font-mono text-[13px] leading-relaxed text-ink">{`npm run workspace:export
docker compose -f infrastructure/docker/docker-compose.yml --profile workspace up -d --build`}</pre>
          <p className="mt-4 text-[14.5px] text-ink-2">It is one shared workspace with full network access, meant for a single developer on their own machine. Per-learner workspaces need accounts and are not built yet.</p>
          <button type="button" className="btn mt-6" onClick={vs.retry}>
            Check again
          </button>
        </div>
      </div>
    );
  }

  // Every window stays loaded; only the chosen one is shown. Switching is then instant and loses nothing.
  return (
    <div className="relative h-full w-full bg-[var(--nx-stage)]">
      {vs.windows.map((w, i) => (
        <iframe
          key={w.id}
          title={`VS Code, window ${i + 1}: ${w.label}`}
          src={w.src}
          onLoad={(e) => adopt(e.currentTarget, w.id, vs)}
          className="absolute inset-0 h-full w-full border-0"
          style={{ display: w.id === vs.active ? 'block' : 'none' }}
          allow="clipboard-read; clipboard-write"
        />
      ))}
    </div>
  );
}

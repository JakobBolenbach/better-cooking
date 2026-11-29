// What the App gets for improvement proposals: the review dialog's calls, the cards for proposals without a recipe and
// what to do with them. Wiring only; the rules are in src/improveService.ts.
import type { ImproveService } from "./improveService";
import type { ImproveHost } from "./ui/improveBanner";

export function improveHost(service: ImproveService, notify: (message: string) => void): ImproveHost {
  return {
    api: {
      preview: (path, view) => service.preview(path, view),
      cancel: (path) => service.cancel(path),
      apply: async (path, replace, view, skip) => {
        const r = await service.apply(path, replace, view, skip);
        if (r.ok && r.message) notify(r.message);
        return r;
      },
      discard: async (path, view) => {
        const r = await service.discard(path, view);
        if (r.message) notify(r.message);
        return r;
      },
    },
    orphans: service.orphanList(),
    onOrphan: async (path, what) => {
      const r = await service.orphan(path, what);
      if (r.message) notify(r.message);
      return r.review && r.view ? { review: r.review, view: r.view } : undefined;
    },
  };
}

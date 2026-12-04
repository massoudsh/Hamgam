import { useEffect, useState } from "react";
import type { ApiClient } from "./apiClient";
import { demoInboxHealth, demoInboxSync, prioritizeIssues } from "./issueInbox";
import type { ListingHealthSummary, SyncConnectionError } from "./types";

interface InboxSources {
  sync: SyncConnectionError[];
  health: ListingHealthSummary | null;
  unavailable: string[];
}

const sample: InboxSources = { sync: demoInboxSync, health: demoInboxHealth, unavailable: [] };

export function useIssueInbox(client: ApiClient) {
  const [revision, setRevision] = useState(0);
  const [snapshot, setSnapshot] = useState<{ revision: number; sources: InboxSources } | null>(null);

  useEffect(() => {
    if (client.isDemoMode) return;
    let cancelled = false;
    Promise.allSettled([client.getSyncConnectionErrors(), client.getListingHealth()]).then(([sync, listing]) => {
      if (cancelled) return;
      const errors = sync.status === "fulfilled" && !sync.value.demo ? sync.value.data : null;
      const health = listing.status === "fulfilled" && !listing.value.demo ? listing.value.data : null;
      setSnapshot({ revision, sources: {
        sync: errors ?? [], health,
        unavailable: [...(!errors ? ["خطاهای اتصال"] : []), ...(!health ? ["گزارش آگهی‌ها"] : [])]
      } });
    });
    return () => { cancelled = true; };
  }, [client, revision]);

  const sources = client.isDemoMode ? sample : snapshot?.sources;
  return {
    issues: prioritizeIssues(sources?.sync ?? [], sources?.health ?? null),
    health: sources?.health ?? null,
    unavailable: sources?.unavailable ?? [],
    loading: !client.isDemoMode && snapshot?.revision !== revision,
    demo: client.isDemoMode,
    onRefresh: () => setRevision((value) => value + 1)
  };
}

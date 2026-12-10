import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  LiveReliefResource,
  PublicAdvisory,
  RescueUnit,
} from "../types/incident";
import type { OperatorAuditCloudEntry } from "../lib/firebase";

export type OperatorCloudActionType =
  | "confirm"
  | "edit"
  | "reject"
  | "resolve"
  | "reopen"
  | "approve_plan"
  | "revoke_plan"
  | "publish_advisory"
  | "update_resource"
  | "update_unit";

export interface OperatorUserInfo {
  uid: string;
  displayName: string | null;
  email: string | null;
}

const loadFirebaseModule = () => import("../lib/firebase");

export function useOperatorAuth(onError: (message: string) => void) {
  const [operatorUser, setOperatorUser] = useState<OperatorUserInfo | null>(null);
  const [cloudConnected, setCloudConnected] = useState(false);
  const [cloudAuditLogs, setCloudAuditLogs] = useState<OperatorAuditCloudEntry[]>([]);

  useEffect(() => {
    let cancelled = false;
    let unsubAuth: (() => void) | null = null;
    let unsubAudit: (() => void) | null = null;

    void loadFirebaseModule()
      .then((fb) => {
        if (cancelled) return;
        void fb.testFirestoreConnection().then((ok) => {
          if (!cancelled) setCloudConnected(ok);
        });

        unsubAuth = fb.subscribeAuthState((user) => {
          if (unsubAudit) {
            unsubAudit();
            unsubAudit = null;
          }
          if (user) {
            setOperatorUser({
              uid: user.uid,
              displayName: user.displayName,
              email: user.email,
            });
            if (user.emailVerified) {
              unsubAudit = fb.subscribeOperatorAuditLogs(user.uid, (entries) => {
                setCloudAuditLogs(entries);
              });
            }
          } else {
            setOperatorUser(null);
            setCloudAuditLogs([]);
          }
        });
      })
      .catch(() => {
        if (!cancelled) setCloudConnected(false);
      });

    return () => {
      cancelled = true;
      if (unsubAuth) unsubAuth();
      if (unsubAudit) unsubAudit();
    };
  }, []);

  const signInOperator = useCallback(async () => {
    try {
      const fb = await loadFirebaseModule();
      await fb.signInOperatorWithGoogle();
    } catch (err) {
      onError(
        err instanceof Error ? err.message : "Google Sign-In was cancelled or blocked."
      );
    }
  }, [onError]);

  const signOutOperator = useCallback(async () => {
    const fb = await loadFirebaseModule();
    await fb.signOutOperator();
  }, []);

  const logActionToCloud = useCallback(
    (entry: { actionType: OperatorCloudActionType; targetId: string; summary: string }) => {
      void loadFirebaseModule()
        .then((fb) => fb.logOperatorActionToCloud(entry))
        .catch(() => {});
    },
    []
  );

  const syncAdvisory = useCallback((advisory: PublicAdvisory) => {
    void loadFirebaseModule()
      .then((fb) => fb.syncAdvisoryToCloud(advisory))
      .catch(() => {});
  }, []);

  const syncAdvisoryToggle = useCallback((id: string, active: boolean) => {
    void loadFirebaseModule()
      .then((fb) => fb.syncAdvisoryToggleToCloud(id, active))
      .catch(() => {});
  }, []);

  const syncResource = useCallback((resource: LiveReliefResource) => {
    void loadFirebaseModule()
      .then((fb) => fb.syncResourceToCloud(resource))
      .catch(() => {});
  }, []);

  const syncUnit = useCallback((unit: RescueUnit) => {
    void loadFirebaseModule()
      .then((fb) => fb.syncUnitToCloud(unit))
      .catch(() => {});
  }, []);

  const operatorDisplayName = operatorUser?.displayName || "Purba Medinipur Control Room";
  const operatorInitials = useMemo(
    () =>
      operatorUser?.displayName
        ? operatorUser.displayName
            .split(" ")
            .map((part) => part[0])
            .join("")
            .slice(0, 2)
            .toUpperCase()
        : "OP",
    [operatorUser?.displayName]
  );

  // Callers use this object in useCallback/useEffect dependency arrays — returning
  // a fresh literal every render invalidates all of them.
  return useMemo(
    () => ({
      operatorUser,
      cloudConnected,
      cloudAuditLogs,
      operatorDisplayName,
      operatorInitials,
      signInOperator,
      signOutOperator,
      logActionToCloud,
      syncAdvisory,
      syncAdvisoryToggle,
      syncResource,
      syncUnit,
    }),
    [
      operatorUser,
      cloudConnected,
      cloudAuditLogs,
      operatorDisplayName,
      operatorInitials,
      signInOperator,
      signOutOperator,
      logActionToCloud,
      syncAdvisory,
      syncAdvisoryToggle,
      syncResource,
      syncUnit,
    ]
  );
}

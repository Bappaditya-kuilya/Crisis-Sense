import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  getAuth,
  onAuthStateChanged,
  signInWithPopup,
  signOut,
  type User,
} from "firebase/auth";
import {
  collection,
  doc,
  getDocFromServer,
  getFirestore,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import firebaseConfig from "../../firebase-applet-config.json";
import type {
  LiveReliefResource,
  PublicAdvisory,
  RescueUnit,
} from "../types/incident";

export const firebaseApp = initializeApp(firebaseConfig);
export const db = getFirestore(firebaseApp, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(firebaseApp);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = "create",
  UPDATE = "update",
  DELETE = "delete",
  LIST = "list",
  GET = "get",
  WRITE = "write",
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error("Firestore Error:", JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  try {
    await getDocFromServer(doc(db, "test", "connection"));
    return true;
  } catch (error) {
    if (error instanceof Error && error.message.includes("the client is offline")) {
      console.error("Please check your Firebase configuration.");
      return false;
    }
    // Permission denied on synthetic test/connection doc still proves online connectivity
    return true;
  }
}

export function subscribeAuthState(callback: (user: User | null) => void): () => void {
  return onAuthStateChanged(auth, callback);
}

export async function signInOperatorWithGoogle(): Promise<User | null> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  if (user && user.emailVerified) {
    const profilePath = `users/${user.uid}/private/profile`;
    try {
      await setDoc(doc(db, "users", user.uid, "private", "profile"), {
        uid: user.uid,
        displayName: (user.displayName || "Operator").slice(0, 80),
        email: (user.email || "").slice(0, 160),
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, profilePath);
    }
  }
  return user;
}

export async function signOutOperator(): Promise<void> {
  await signOut(auth);
}

function sanitizeDocId(id: string): string {
  return id.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 128) || "item";
}

export async function logOperatorActionToCloud(params: {
  actionType:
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
  targetId: string;
  summary: string;
}): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const logId = sanitizeDocId(`log_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
  const path = `operatorLogs/${logId}`;
  try {
    await setDoc(doc(db, "operatorLogs", logId), {
      operatorUid: user.uid,
      operatorName: (user.displayName || user.email || "Operator").slice(0, 80),
      actionType: params.actionType,
      targetId: sanitizeDocId(params.targetId),
      summary: params.summary.slice(0, 300),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function syncAdvisoryToCloud(advisory: PublicAdvisory): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = sanitizeDocId(advisory.id);
  const path = `advisories/${docId}`;
  try {
    await setDoc(doc(db, "advisories", docId), {
      targetBlock: advisory.target_block.slice(0, 80),
      severity: advisory.severity,
      titleEn: advisory.title_en.slice(0, 140),
      bodyEn: advisory.body_en.slice(0, 500),
      active: Boolean(advisory.active),
      operatorUid: user.uid,
      publishedBy: (user.displayName || advisory.published_by || "Operator").slice(0, 80),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncAdvisoryToggleToCloud(
  advisoryId: string,
  active: boolean
): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = sanitizeDocId(advisoryId);
  const path = `advisories/${docId}`;
  try {
    await updateDoc(doc(db, "advisories", docId), {
      active: Boolean(active),
      updatedAt: serverTimestamp(),
    });
  } catch {
    // Document may be a pre-seeded local advisory not yet mirrored in cloud
  }
}

export async function syncResourceToCloud(resource: LiveReliefResource): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = sanitizeDocId(resource.id);
  const path = `reliefResources/${docId}`;
  try {
    await setDoc(doc(db, "reliefResources", docId), {
      name: resource.name.slice(0, 120),
      resourceType: resource.type,
      totalCapacity: resource.total_capacity,
      occupiedCount: resource.occupied_count,
      status: resource.status,
      operatorUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function syncUnitToCloud(unit: RescueUnit): Promise<void> {
  const user = auth.currentUser;
  if (!user || !user.emailVerified) return;

  const docId = sanitizeDocId(unit.id);
  const path = `rescueUnits/${docId}`;
  try {
    await setDoc(doc(db, "rescueUnits", docId), {
      callsign: unit.callsign.slice(0, 80),
      status: unit.status,
      assignedLocation: (unit.assigned_location || "").slice(0, 160),
      operatorUid: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface OperatorAuditCloudEntry {
  id: string;
  operatorName: string;
  actionType: string;
  targetId: string;
  summary: string;
}

export function subscribeOperatorAuditLogs(
  uid: string,
  onUpdate: (entries: OperatorAuditCloudEntry[]) => void
): () => void {
  const path = "operatorLogs";
  const q = query(
    collection(db, path),
    where("operatorUid", "==", uid),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      const entries: OperatorAuditCloudEntry[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          operatorName: String(data.operatorName ?? "Operator"),
          actionType: String(data.actionType ?? "action"),
          targetId: String(data.targetId ?? ""),
          summary: String(data.summary ?? ""),
        };
      });
      onUpdate(entries);
    },
    (error) => {
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

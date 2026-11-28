/*
 * Signaling: the two devices exchange their (encrypted) connection details through one
 * short-lived Firestore document, kamers/{room}. After the connection is up the document
 * is deleted; it also carries an expiry time the security rules enforce (10 minutes).
 * Firestore never sees a file – and thanks to crypto.ts not even readable connection details.
 */
import type { Firestore } from "firebase/firestore";

// A Firebase web config is not a secret; access is controlled by firestore.rules.
const config = {
  apiKey: "AIzaSyCt_iu6iDkUHSBQBBC7erG0FdIq2ITHdxg",
  authDomain: "dscdrop.firebaseapp.com",
  projectId: "dscdrop",
  appId: "1:687202435547:web:a1a93c7f27396c03e467fe",
};

const LEVENSDUUR_MS = 10 * 60 * 1000;

let fsPromise: Promise<{ db: Firestore; m: typeof import("firebase/firestore") }> | null = null;
/** Firebase is loaded lazily: the start screen shows before the SDK is even downloaded. */
function fs() {
  fsPromise ??= (async () => {
    const [{ initializeApp }, m] = await Promise.all([import("firebase/app"), import("firebase/firestore")]);
    return { db: m.getFirestore(initializeApp(config)), m };
  })();
  return fsPromise;
}

/** Host: creates the room with the encrypted offer. */
export async function maakKamer(kamer: string, aanbod: string): Promise<void> {
  const { db, m } = await fs();
  await m.setDoc(m.doc(db, "kamers", kamer), {
    aanbod,
    verloopt: m.Timestamp.fromMillis(Date.now() + LEVENSDUUR_MS),
  });
}

/** Host: waits for the guest's encrypted answer. Returns a function that stops listening. */
export function wachtOpAntwoord(kamer: string, opAntwoord: (antwoord: string) => void, opFout: (e: unknown) => void): () => void {
  let stop: (() => void) | null = null, gestopt = false;
  fs().then(({ db, m }) => {
    if (gestopt) return;
    stop = m.onSnapshot(m.doc(db, "kamers", kamer), (snap) => {
      const a = snap.data()?.antwoord;
      if (typeof a === "string") opAntwoord(a);
    }, opFout);
  }, opFout);
  return () => { gestopt = true; stop?.(); };
}

/** Guest: reads the encrypted offer; null when the room doesn't exist (anymore) or has expired. */
export async function leesAanbod(kamer: string): Promise<string | null> {
  const { db, m } = await fs();
  const snap = await m.getDoc(m.doc(db, "kamers", kamer));
  const d = snap.data();
  if (!d || typeof d.aanbod !== "string" || d.verloopt?.toMillis?.() < Date.now() || "antwoord" in d) return null;
  return d.aanbod;
}

/** Guest: stores the encrypted answer (the rules allow this exactly once). */
export async function stuurAntwoord(kamer: string, antwoord: string): Promise<void> {
  const { db, m } = await fs();
  await m.updateDoc(m.doc(db, "kamers", kamer), { antwoord });
}

/** Clean up once connected (or when the host gives up). Never throws. */
export async function verwijderKamer(kamer: string): Promise<void> {
  try { const { db, m } = await fs(); await m.deleteDoc(m.doc(db, "kamers", kamer)); } catch { /* already gone */ }
}

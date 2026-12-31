import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { initialRoad, validRoad } from "./roadState";
import type { GarmentPackage } from "../../lib/types";

// One structured clone per sample keeps shared images and references in saved
// looks intact. Browser storage is local, including designer uploads.
const STORE = "boards";
let connection: Promise<IDBDatabase> | undefined;
function openBoards() {
  return connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open("atelier-gate-flora-v4", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(new Error("Storage unavailable"));
  });
}

export function useBoard(base: GarmentPackage, dragging: boolean) {
  const [road, setRoad] = useState(() => initialRoad(base));
  const [ready, setReady] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const db = useRef<IDBDatabase | null>(null);
  const saved = useRef(road);
  useEffect(() => {
    let closed = false;
    const fail = () => {
      if (!closed) { setSaveFailed(true); setReady(true); }
    };
    void openBoards().then(database => {
      if (closed) return;
      const read = database.transaction(STORE).objectStore(STORE).get(base.id);
      read.onsuccess = () => {
        if (closed) return;
        if (read.result !== undefined) {
          if (!validRoad(read.result, base.id)) { fail(); return; }
          saved.current = read.result;
          setRoad(read.result);
        }
        db.current = database;
        setReady(true);
      };
      read.onerror = fail;
    }).catch(fail);
    return () => { closed = true; };
  }, [base.id]);

  // Queue the write before the new choice is painted. An immediate reload can
  // tear down the page before a passive effect or an implicit commit runs.
  useLayoutEffect(() => {
    if (!ready || dragging || !db.current || road === saved.current) return;
    try {
      const tx = db.current.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(road, base.id);
      tx.oncomplete = () => { saved.current = road; setSaveFailed(false); };
      tx.onabort = () => setSaveFailed(true);
      tx.commit?.();
    } catch {
      setSaveFailed(true);
    }
  }, [road, dragging, ready, base.id]);
  return { road, setRoad, ready, saveFailed };
}

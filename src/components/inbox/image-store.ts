// Images picked into a capture, kept in this browser until their upload and
// record have both landed, so a reload or a lost connection loses none: the
// inbox sends what is left again when it opens. Each belongs to the writer and
// workspace signed in, its scope, like the words in capture-store, and signing
// out forgets them all. Where the browser keeps nothing, nothing is kept.

export type HeldImage = {
  /** The file's name in the note's folder, chosen when it was picked. */
  key: string;
  scope: string;
  noteId: string;
  /** When the capture it is in was made, should it need making again. */
  createdAt: string;
  file: Blob;
};

const database = "hone-captures";
const images = "images";

let opening: Promise<IDBDatabase | null> | null = null;

function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  opening ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open(database, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(images, { keyPath: "key" });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, ask: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const request = ask(db.transaction(images, mode).objectStore(images));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Opens the store ahead of the first image, so holding one is a single write
 * that lands before a reload straight after picking it can cut it off.
 */
export function warmImages() {
  void open();
}

export async function holdImage(image: HeldImage): Promise<void> {
  await run("readwrite", (store) => store.put(image));
}

export async function releaseImage(key: string): Promise<void> {
  await run("readwrite", (store) => store.delete(key));
}

/** The images this writer picked here whose upload has not been confirmed. */
export async function heldImages(scope: string): Promise<HeldImage[]> {
  const all = (await run<HeldImage[]>("readonly", (store) => store.getAll())) ?? [];
  return all.filter((image) => image.scope === scope);
}

/** On signing out: forgets every writer's held images. */
export async function clearImages(): Promise<void> {
  await run("readwrite", (store) => store.clear());
}

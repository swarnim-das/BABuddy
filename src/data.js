import { firestore, hasFirebaseConfig } from "./firebase";

const STORAGE_KEY = "babuddy-local-db";
const STORAGE_EVENT = "babuddy-storage-change";
const PROJECTS = "projects";

function nowIso() {
  return new Date().toISOString();
}

function createEmptyDb() {
  return {
    projects: [],
    requirements: {},
    stories: {},
    contacts: {},
    questions: {},
  };
}

function readDb() {
  if (typeof window === "undefined") {
    return createEmptyDb();
  }

  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (!raw) {
    const db = createEmptyDb();
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    return db;
  }

  try {
    const parsed = JSON.parse(raw);
    return {
      ...createEmptyDb(),
      ...parsed,
    };
  } catch {
    return createEmptyDb();
  }
}

function writeDb(db) {
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
  window.dispatchEvent(new CustomEvent(STORAGE_EVENT));
}

function makeId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function sortByCreatedAt(items) {
  return [...items].sort((a, b) => {
    const aTime = a.createdAt || "";
    const bTime = b.createdAt || "";
    return aTime.localeCompare(bTime);
  });
}

function collectionBucketName(collectionName) {
  return collectionName;
}

function getProjectBucket(db, collectionName, projectId) {
  const bucketName = collectionBucketName(collectionName);
  if (!db[bucketName][projectId]) {
    db[bucketName][projectId] = [];
  }
  return db[bucketName][projectId];
}

function subscribeLocal(listener) {
  const notify = () => listener();
  window.addEventListener(STORAGE_EVENT, notify);
  return () => window.removeEventListener(STORAGE_EVENT, notify);
}

async function importFirestoreFns() {
  return import("firebase/firestore");
}

async function createFirestoreProject(project) {
  const { addDoc, collection, serverTimestamp } = await importFirestoreFns();
  const payload = {
    ...project,
    createdAt: serverTimestamp(),
  };
  const docRef = await addDoc(collection(firestore, PROJECTS), payload);
  return { id: docRef.id, ...project, createdAt: nowIso() };
}

async function updateFirestoreProject(projectId, updates) {
  const { doc, updateDoc } = await importFirestoreFns();
  await updateDoc(doc(firestore, PROJECTS, projectId), updates);
}

async function deleteFirestoreProject(projectId) {
  const { collection, deleteDoc, doc, getDocs } = await importFirestoreFns();
  const childCollections = ["requirements", "stories", "contacts", "questions"];

  for (const name of childCollections) {
    const snap = await getDocs(collection(firestore, PROJECTS, projectId, name));
    await Promise.all(snap.docs.map((item) => deleteDoc(item.ref)));
  }

  await deleteDoc(doc(firestore, PROJECTS, projectId));
}

async function saveFirestoreItem(projectId, collectionName, item, itemId) {
  const { addDoc, collection, doc, serverTimestamp, setDoc, updateDoc } = await importFirestoreFns();
  const basePath = collection(firestore, PROJECTS, projectId, collectionName);

  if (itemId) {
    await updateDoc(doc(firestore, PROJECTS, projectId, collectionName, itemId), {
      ...item,
      updatedAt: serverTimestamp(),
    });
    return { id: itemId, ...item };
  }

  const payload = {
    ...item,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (collectionName === "requirements" && item.id) {
    await setDoc(doc(firestore, PROJECTS, projectId, collectionName, item.id), payload);
    return { id: item.id, ...item };
  }

  const docRef = await addDoc(basePath, payload);
  return { id: docRef.id, ...item };
}

async function deleteFirestoreItem(projectId, collectionName, itemId) {
  const { deleteDoc, doc } = await importFirestoreFns();
  await deleteDoc(doc(firestore, PROJECTS, projectId, collectionName, itemId));
}

function mapFirestoreDoc(docSnap) {
  const data = docSnap.data();
  const createdAt = data.createdAt?.toDate?.()?.toISOString?.() || data.createdAt || nowIso();
  const updatedAt = data.updatedAt?.toDate?.()?.toISOString?.() || data.updatedAt || createdAt;
  return {
    id: docSnap.id,
    ...data,
    createdAt,
    updatedAt,
  };
}

export function isUsingFirestore() {
  return hasFirebaseConfig;
}

export function subscribeToProjects(listener) {
  if (!hasFirebaseConfig) {
    const emit = () => listener(sortByCreatedAt(readDb().projects));
    emit();
    return subscribeLocal(emit);
  }

  let unsubscribe = () => {};

  importFirestoreFns().then(({ collection, onSnapshot, orderBy, query }) => {
    unsubscribe = onSnapshot(query(collection(firestore, PROJECTS), orderBy("createdAt", "asc")), (snap) => {
      listener(snap.docs.map(mapFirestoreDoc));
    });
  });

  return () => unsubscribe();
}

export async function createProject(project) {
  if (hasFirebaseConfig) {
    return createFirestoreProject(project);
  }

  const db = readDb();
  const created = {
    id: makeId("project"),
    ...project,
    createdAt: nowIso(),
  };
  db.projects.push(created);
  writeDb(db);
  return created;
}

export async function updateProject(projectId, updates) {
  if (hasFirebaseConfig) {
    return updateFirestoreProject(projectId, updates);
  }

  const db = readDb();
  db.projects = db.projects.map((project) =>
    project.id === projectId ? { ...project, ...updates } : project,
  );
  writeDb(db);
}

export async function deleteProject(projectId) {
  if (hasFirebaseConfig) {
    return deleteFirestoreProject(projectId);
  }

  const db = readDb();
  db.projects = db.projects.filter((project) => project.id !== projectId);
  delete db.requirements[projectId];
  delete db.stories[projectId];
  delete db.contacts[projectId];
  delete db.questions[projectId];
  writeDb(db);
}

export function subscribeToProjectCollection(projectId, collectionName, listener) {
  if (!projectId) {
    listener([]);
    return () => {};
  }

  if (!hasFirebaseConfig) {
    const emit = () => {
      const db = readDb();
      listener(sortByCreatedAt(getProjectBucket(db, collectionName, projectId)));
    };
    emit();
    return subscribeLocal(emit);
  }

  let unsubscribe = () => {};

  importFirestoreFns().then(({ collection, onSnapshot, orderBy, query }) => {
    unsubscribe = onSnapshot(
      query(collection(firestore, PROJECTS, projectId, collectionName), orderBy("createdAt", "asc")),
      (snap) => listener(snap.docs.map(mapFirestoreDoc)),
    );
  });

  return () => unsubscribe();
}

export async function saveProjectItem(projectId, collectionName, item, itemId = null) {
  if (hasFirebaseConfig) {
    return saveFirestoreItem(projectId, collectionName, item, itemId);
  }

  const db = readDb();
  const bucket = getProjectBucket(db, collectionName, projectId);
  const recordId = itemId || item.id || makeId(collectionName.slice(0, -1));
  const existing = bucket.find((entry) => entry.id === recordId);
  const record = {
    id: recordId,
    ...item,
    createdAt: existing?.createdAt || item.createdAt || nowIso(),
    updatedAt: nowIso(),
  };

  if (existing) {
    const index = bucket.findIndex((entry) => entry.id === recordId);
    bucket[index] = record;
  } else {
    bucket.push(record);
  }

  writeDb(db);
  return record;
}

export async function deleteProjectItem(projectId, collectionName, itemId) {
  if (hasFirebaseConfig) {
    return deleteFirestoreItem(projectId, collectionName, itemId);
  }

  const db = readDb();
  db[collectionName][projectId] = getProjectBucket(db, collectionName, projectId).filter(
    (entry) => entry.id !== itemId,
  );
  writeDb(db);
}

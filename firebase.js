import { initializeApp } from "https://www.gstatic.com/firebasejs/10.14.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js";
import {
  getFirestore,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  collection,
  addDoc,
  onSnapshot,
  query,
  where,
  arrayUnion
} from "https://www.gstatic.com/firebasejs/10.14.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyDG-sMzzHbYMofs4UTwddW7ZZUkZDwFgDI",
  authDomain: "cycle-calalder.firebaseapp.com",
  projectId: "cycle-calalder",
  storageBucket: "cycle-calalder.firebasestorage.app",
  messagingSenderId: "218034094057",
  appId: "1:218034094057:web:7158e6e1dee870415f1578"
};

const firebaseApp = initializeApp(firebaseConfig);
const auth = getAuth(firebaseApp);
const db = getFirestore(firebaseApp);

window.CycleAuth = {
  onAuthStateChanged(callback) {
    return onAuthStateChanged(auth, callback);
  },
  signUp(email, password) {
    return createUserWithEmailAndPassword(auth, email, password);
  },
  logIn(email, password) {
    return signInWithEmailAndPassword(auth, email, password);
  },
  signInWithGoogle() {
    return signInWithPopup(auth, new GoogleAuthProvider());
  },
  logOut() {
    return signOut(auth);
  },
  async getUserDoc(uid) {
    const snap = await getDoc(doc(db, "users", uid));
    return snap.exists() ? snap.data() : null;
  },
  async saveUserDoc(uid, data) {
    await setDoc(doc(db, "users", uid), data);
  },
  async deleteUserDoc(uid) {
    await deleteDoc(doc(db, "users", uid));
  },
  async getAccessRequest(uid) {
    const snap = await getDoc(doc(db, "accessRequests", uid));
    return snap.exists() ? snap.data() : null;
  },
  async createAccessRequest(uid, email, name) {
    await setDoc(doc(db, "accessRequests", uid), {
      uid,
      email: email || '',
      name: name || '',
      status: 'pending',
      requestedAt: new Date().toISOString()
    });
  },

  // Shared-calendar groups. Live-subscribes so new groups (and group edits
  // made by other members) show up without a manual refresh. Returns an
  // unsubscribe function.
  subscribeToUserGroups(uid, callback) {
    const q = query(collection(db, "groups"), where("memberUids", "array-contains", uid));
    return onSnapshot(q, (snap) => {
      callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.error('Groups subscription failed', err);
      callback([]);
    });
  },
  async createGroup(data) {
    const ref = doc(collection(db, "groups"));
    await setDoc(ref, { ...data, id: ref.id });
    return ref.id;
  },
  async getGroup(groupId) {
    const snap = await getDoc(doc(db, "groups", groupId));
    return snap.exists() ? snap.data() : null;
  },
  async joinGroup(groupId, uid, memberInfo) {
    await updateDoc(doc(db, "groups", groupId), {
      memberUids: arrayUnion(uid),
      [`memberInfo.${uid}`]: memberInfo
    });
  },
  async updateGroup(groupId, data) {
    await updateDoc(doc(db, "groups", groupId), data);
  },

  // Shared-calendar events: live-subscribed per group so events another
  // member adds show up immediately. Returns an unsubscribe function.
  subscribeToGroupEvents(groupId, callback) {
    return onSnapshot(collection(db, "groups", groupId, "events"), (snap) => {
      callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.error('Group events subscription failed', err);
      callback([]);
    });
  },
  async addGroupEvent(groupId, data) {
    await addDoc(collection(db, "groups", groupId, "events"), data);
  },
  async updateGroupEvent(groupId, eventId, data) {
    await updateDoc(doc(db, "groups", groupId, "events", eventId), data);
  },
  async deleteGroupEvent(groupId, eventId) {
    await deleteDoc(doc(db, "groups", groupId, "events", eventId));
  },

  // Shared-calendar notes: a free-text board for the group, same
  // live-subscribe pattern as events.
  subscribeToGroupNotes(groupId, callback) {
    return onSnapshot(collection(db, "groups", groupId, "notes"), (snap) => {
      callback(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    }, (err) => {
      console.error('Group notes subscription failed', err);
      callback([]);
    });
  },
  async addGroupNote(groupId, data) {
    await addDoc(collection(db, "groups", groupId, "notes"), data);
  },
  async deleteGroupNote(groupId, noteId) {
    await deleteDoc(doc(db, "groups", groupId, "notes", noteId));
  }
};

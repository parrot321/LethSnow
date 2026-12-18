import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import {
  getAuth,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  onSnapshot,
  runTransaction,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyD6wolTEEtHdj6vJQfIYqiQdnRaUWbntxs",
  authDomain: "lethsnow-81391.firebaseapp.com",
  projectId: "lethsnow-81391",
  storageBucket: "lethsnow-81391.firebasestorage.app",
  messagingSenderId: "443297012173",
  appId: "1:443297012173:web:5789d65aba970f21494c84",
  measurementId: "G-4NN6J0BW4S"
};

export const isConfigured =
  firebaseConfig.apiKey && !firebaseConfig.apiKey.startsWith("PASTE_");

const app = isConfigured ? initializeApp(firebaseConfig) : null;
export const auth = app ? getAuth(app) : null;
export const db = app ? getFirestore(app) : null;

export const fbAuth = {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
  sendPasswordResetEmail
};

export const fs = {
  collection, doc, getDoc, addDoc, setDoc, updateDoc, deleteDoc,
  query, where, onSnapshot, runTransaction, serverTimestamp
};

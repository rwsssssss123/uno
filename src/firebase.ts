import { initializeApp } from 'firebase/app';
import { getFirestore } from 'firebase/firestore';

const firebaseConfig = {
  apiKey: "AIzaSyBdhbts1uWDDBN3ABBUTuEX-iGya1bcNe4",
  authDomain: "gen-lang-client-0187377126.firebaseapp.com",
  projectId: "gen-lang-client-0187377126",
  storageBucket: "gen-lang-client-0187377126.firebasestorage.app",
  messagingSenderId: "39394149319",
  appId: "1:39394149319:web:9bb4bc265beaa4519f8fe2"
};

const app = initializeApp(firebaseConfig);

// Use the designated Firestore Database ID
export const db = getFirestore(app, "ai-studio-multiplayer2duno-1d1e13d9-8191-40fc-96e4-ea675c8a79cf");


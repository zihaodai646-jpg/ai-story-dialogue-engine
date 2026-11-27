import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  doc,
  getDoc,
  getDocFromServer,
} from 'firebase/firestore';
import { db, isFirebaseEnabled } from '../firebase';
import { Template, PlotPoint, Character } from '../types';
import { INITIAL_PLOT_POINTS, INITIAL_CHARACTERS } from '../constants';

const TEMPLATES_COLLECTION = 'templates';

export const gameService = {
  async testConnection() {
    if (!isFirebaseEnabled || !db) return false;
    try {
      await getDocFromServer(doc(db, 'test', 'connection'));
      return true;
    } catch (error) {
      if (error instanceof Error && error.message.includes('the client is offline')) {
        console.error('Please check your Firebase configuration.');
      }
      return false;
    }
  },

  async seedInitialData() {
    if (!isFirebaseEnabled || !db) return null;
    const templatesRef = collection(db, TEMPLATES_COLLECTION);
    const q = query(templatesRef);
    const snapshot = await getDocs(q);

    if (snapshot.empty) {
      console.log('Seeding initial data...');
      const templateDoc = await addDoc(templatesRef, {
        title: 'School Days 第一章',
        description: '伊藤诚与言叶、世界的纠葛故事。',
        createdAt: new Date().toISOString(),
      });

      const plotPointsRef = collection(db, TEMPLATES_COLLECTION, templateDoc.id, 'plotPoints');
      for (let i = 0; i < INITIAL_PLOT_POINTS.length; i++) {
        await addDoc(plotPointsRef, {
          text: INITIAL_PLOT_POINTS[i],
          order: i,
        });
      }

      const charactersRef = collection(db, TEMPLATES_COLLECTION, templateDoc.id, 'characters');
      for (const char of INITIAL_CHARACTERS) {
        await addDoc(charactersRef, char);
      }

      return templateDoc.id;
    }
    return snapshot.docs[0].id;
  },

  async getTemplate(templateId: string) {
    if (!isFirebaseEnabled || !db) return null;
    const docRef = doc(db, TEMPLATES_COLLECTION, templateId);
    const docSnap = await getDoc(docRef);
    if (docSnap.exists()) {
      return { id: docSnap.id, ...docSnap.data() } as Template;
    }
    return null;
  },

  async getPlotPoints(templateId: string) {
    if (!isFirebaseEnabled || !db) return [] as PlotPoint[];
    const ref = collection(db, TEMPLATES_COLLECTION, templateId, 'plotPoints');
    const q = query(ref, orderBy('order', 'asc'));
    const snapshot = await getDocs(q);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as unknown as PlotPoint));
  },

  async getCharacters(templateId: string) {
    if (!isFirebaseEnabled || !db) return [] as Character[];
    const ref = collection(db, TEMPLATES_COLLECTION, templateId, 'characters');
    const snapshot = await getDocs(ref);
    return snapshot.docs.map((d) => ({ id: d.id, ...d.data() } as unknown as Character));
  },
};

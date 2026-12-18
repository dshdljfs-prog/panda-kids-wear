/* Run against the local Firestore Emulator only, with the wardrobe block merged into the store rules. */
const {test} = require('node:test');
const {readFileSync} = require('node:fs');
const {initializeTestEnvironment, assertFails, assertSucceeds} = require('@firebase/rules-unit-testing');
const {collection, doc, getDoc, getDocs, query, where, setDoc, updateDoc, deleteDoc, serverTimestamp, limit} = require('firebase/firestore');

test('PANDA wardrobe permissions keep account data scoped and preserve existing catalogue rules', async () => {
  if (!/^127\.0\.0\.1:\d+$/.test(process.env.FIRESTORE_EMULATOR_HOST || '')) throw Error('This test requires a loopback Firestore emulator');
  const env = await initializeTestEnvironment({projectId:'demo-panda-wardrobe', firestore:{rules:readFileSync(process.env.PANDA_RULES, 'utf8')}});
  try {
    await env.clearFirestore();
    const a = env.authenticatedContext('fixture-alice').firestore();
    const b = env.authenticatedContext('fixture-bob').firestore();
    const admin = env.authenticatedContext('fixture-owner', {email:'dshdljfs@gmail.com', email_verified:true}).firestore();
    const unverified = env.authenticatedContext('fixture-unverified', {email:'dshdljfs@gmail.com',email_verified:false}).firestore();
    const guest = env.unauthenticatedContext().firestore();
    const prod = (db, id = 'fixture-top') => doc(db,'pkw_products',id);
    const sv = (db, uid = 'fixture-alice', id = 'fixture-top') => doc(db,'pkw_wardrobe_saves',`${uid}~${id}`);
    const out = (db, uid = 'fixture-alice', slot = '0') => doc(db,'pkw_wardrobes',uid,'outfits',slot);
    const product = {name_ar:'تيشيرت',name_en:'Test top',cat:'boys',price:200};
    const save = (extra = {}) => ({uid:'fixture-alice',productId:'fixture-top',seenPrice:200,savedAt:serverTimestamp(),...extra});
    const outfit = (extra = {}) => ({title:'Fixture outfit',items:[{productId:'fixture-top',size:'2-3'},{productId:'fixture-shorts',size:''}],updatedAt:serverTimestamp(),...extra});
    await assertFails(setDoc(prod(a),product));
    await assertSucceeds(setDoc(prod(admin),product));
    await assertSucceeds(setDoc(prod(admin,'fixture-shorts'),{...product,price:125}));
    await assertSucceeds(setDoc(prod(admin,'fixture-hidden'),{...product,hidden:true}));
    await assertSucceeds(getDoc(prod(guest)));
    await assertSucceeds(getDoc(sv(a))); // initial missing read for save transaction
    await assertFails(getDoc(sv(b)));
    await assertFails(setDoc(sv(guest),save()));
    await assertFails(setDoc(sv(b),save()));
    await assertFails(setDoc(sv(a),save({uid:'fixture-bob'})));
    await assertFails(setDoc(sv(a),save({seenPrice:199})));
    await assertFails(setDoc(sv(a),save({nonWardrobeData:'forbidden'})));
    await assertFails(setDoc(sv(a,'fixture-alice','fixture-missing'),save({productId:'fixture-missing'})));
    await assertFails(setDoc(sv(a,'fixture-alice','fixture-hidden'),save({productId:'fixture-hidden'})));
    await assertSucceeds(setDoc(sv(a),save()));
    await assertFails(getDoc(sv(guest)));
    await assertFails(getDoc(sv(b)));
    await assertFails(getDocs(collection(a,'pkw_wardrobe_saves')));
    await assertSucceeds(getDocs(query(collection(a,'pkw_wardrobe_saves'),where('uid','==','fixture-alice'))));
    await assertFails(getDocs(query(collection(b,'pkw_wardrobe_saves'),where('uid','==','fixture-alice'))));
    await assertFails(getDocs(query(collection(unverified,'pkw_wardrobe_saves'),limit(250))));
    await assertSucceeds(getDocs(query(collection(admin,'pkw_wardrobe_saves'),limit(250))));
    await assertFails(updateDoc(sv(admin),{seenPrice:150}));
    await assertFails(deleteDoc(sv(b)));
    await assertFails(updateDoc(sv(a),{seenPrice:150}));
    await assertSucceeds(updateDoc(prod(admin),{price:150}));
    await assertSucceeds(updateDoc(sv(a),{seenPrice:150}));
    await assertFails(updateDoc(sv(a),{productId:'fixture-shorts',seenPrice:125}));
    await assertSucceeds(setDoc(out(a),outfit()));
    await assertSucceeds(getDoc(out(a)));
    await assertFails(getDoc(out(guest)));
    await assertFails(getDoc(out(b)));
    await assertFails(getDoc(out(admin)));
    await assertFails(setDoc(out(b),outfit()));
    await assertFails(setDoc(out(a,'fixture-alice','20'),outfit()));
    await assertFails(setDoc(out(a,'fixture-alice','2'),outfit({items:[{productId:'fixture-top',size:''}]})));
    await assertFails(setDoc(out(a,'fixture-alice','2'),outfit({items:[{productId:'fixture-top',size:'x'.repeat(33)},{productId:'fixture-shorts',size:''}]})));
    await assertSucceeds(updateDoc(out(a),outfit({title:'Changed fixture'})));
    await assertSucceeds(deleteDoc(out(a)));
    await assertSucceeds(deleteDoc(sv(a)));
  } finally { await env.cleanup(); }
});

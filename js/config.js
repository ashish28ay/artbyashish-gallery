// ═══════════════════════════════════════════════════════════════
//  SITE CONFIG — the only file you edit by hand (once, during setup)
//  Everything else (paintings, text, photos) is edited in /admin.html
// ═══════════════════════════════════════════════════════════════

export const CONFIG = {
  // 1) FIREBASE — paste the values from:
  //    Firebase Console → Project settings (gear icon) → General →
  //    "Your apps" → Web app → "SDK setup and configuration" → Config
  //    Leave projectId empty ("") and the site will simply read
  //    data/content.json instead (no admin panel saving).
  firebase: {
    apiKey: "AIzaSyCjK_am7F28X-ODOqrix7W6DIMTB29IM1k",
    authDomain: "artbyashish-11731.firebaseapp.com",
    projectId: "artbyashish-11731",
    storageBucket: "artbyashish-11731.firebasestorage.app",
    messagingSenderId: "155521265538",
    appId: "1:155521265538:web:2228bb9a516971b52c299b"
  },

  // 2) CLOUDINARY — used by the admin panel to upload painting photos.
  //    cloudName is already your existing account (from your current site).
  //    uploadPreset: create an UNSIGNED preset (see README step 4) and paste its name.
  cloudinary: {
    cloudName: "ddvmhldwx",
    uploadPreset: "u6xvvgd9"
  }
};

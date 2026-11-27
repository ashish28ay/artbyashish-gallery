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
    apiKey: "",
    authDomain: "",
    projectId: "",
    storageBucket: "",
    messagingSenderId: "",
    appId: ""
  },

  // 2) CLOUDINARY — used by the admin panel to upload painting photos.
  //    cloudName is already your existing account (from your current site).
  //    uploadPreset: create an UNSIGNED preset (see README step 4) and paste its name.
  cloudinary: {
    cloudName: "ddvmhldwx",
    uploadPreset: ""
  }
};

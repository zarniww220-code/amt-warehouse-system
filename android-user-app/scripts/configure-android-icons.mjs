import fs from "node:fs";
import path from "node:path";

const appDir = path.resolve("android/app");
const resDir = path.join(appDir, "src/main/res");
if (!fs.existsSync(path.join(appDir, "build.gradle"))) {
  throw new Error("Generated Android project not found. Run Capacitor add/sync first.");
}

const dirs = [
  "drawable",
  "mipmap-anydpi",
  "mipmap-anydpi-v26",
  "values",
];
for (const dir of dirs) fs.mkdirSync(path.join(resDir, dir), { recursive: true });

const background = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#101010" android:pathData="M0,0h512v512h-512z"/>
</vector>
`;

const foreground = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="108dp" android:height="108dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#202020" android:strokeColor="#F5C542"
        android:strokeWidth="18" android:pathData="M118,76h276c23,0 42,19 42,42v276c0,23 -19,42 -42,42h-276c-23,0 -42,-19 -42,-42v-276c0,-23 19,-42 42,-42z"/>
    <path android:fillColor="#F5C542"
        android:pathData="M160,164h192v36h-192z M160,238h192v36h-192z M160,312h120v36h-120z M326,304h38v44h-38z"/>
</vector>
`;

const adaptive = (name) => `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/amt_icon_background"/>
    <foreground android:drawable="@drawable/amt_icon_foreground"/>
    <monochrome android:drawable="@drawable/amt_icon_foreground"/>
</adaptive-icon>
`;

const legacy = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/amt_icon_background"/>
    <foreground android:drawable="@drawable/amt_icon_foreground"/>
</adaptive-icon>
`;

fs.writeFileSync(path.join(resDir, "drawable/amt_icon_background.xml"), background);
fs.writeFileSync(path.join(resDir, "drawable/amt_icon_foreground.xml"), foreground);
for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
  fs.writeFileSync(path.join(resDir, "mipmap-anydpi-v26", name), adaptive(name));
  fs.writeFileSync(path.join(resDir, "mipmap-anydpi", name), legacy(name));
}

const valuesPath = path.join(resDir, "values/amt_icon_colors.xml");
fs.writeFileSync(valuesPath, `<?xml version="1.0" encoding="utf-8"?>
<resources>
    <color name="amt_icon_background">#101010</color>
    <color name="amt_icon_yellow">#F5C542</color>
</resources>
`);

const manifestPath = path.join(appDir, "src/main/AndroidManifest.xml");
const manifest = fs.readFileSync(manifestPath, "utf8");
if (!manifest.includes('android:icon="@mipmap/ic_launcher"')) {
  throw new Error("Android manifest does not reference the expected launcher icon.");
}
if (!manifest.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
  throw new Error("Android manifest does not reference the expected round launcher icon.");
}
console.log("Configured AMT Warehouse adaptive and legacy launcher icons.");

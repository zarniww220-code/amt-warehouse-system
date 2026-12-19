import fs from "node:fs";
import path from "node:path";

const appDir = path.resolve("android/app");
const resDir = path.join(appDir, "src/main/res");
if (!fs.existsSync(path.join(appDir, "build.gradle"))) {
  throw new Error("Generated Android project not found. Run Capacitor add/sync first.");
}

for (const dir of ["drawable", "mipmap-anydpi", "mipmap-anydpi-v26"]) {
  fs.mkdirSync(path.join(resDir, dir), { recursive: true });
}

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
    <group android:scaleX="0.86" android:scaleY="0.86" android:pivotX="256" android:pivotY="256">
        <path android:fillColor="#202020" android:strokeColor="#F5C542"
            android:strokeWidth="18" android:pathData="M118,76h276c23,0 42,19 42,42v276c0,23 -19,42 -42,42h-276c-23,0 -42,-19 -42,-42v-276c0,-23 19,-42 42,-42z"/>
        <path android:fillColor="#F5C542"
            android:pathData="M160,164h192v36h-192z M160,238h192v36h-192z M160,312h120v36h-120z M326,304h38v44h-38z"/>
    </group>
</vector>
`;

const adaptive = `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/amt_icon_background"/>
    <foreground android:drawable="@drawable/amt_icon_foreground"/>
    <monochrome android:drawable="@drawable/amt_icon_foreground"/>
</adaptive-icon>
`;

const legacy = `<?xml version="1.0" encoding="utf-8"?>
<vector xmlns:android="http://schemas.android.com/apk/res/android"
    android:width="48dp" android:height="48dp"
    android:viewportWidth="512" android:viewportHeight="512">
    <path android:fillColor="#101010" android:pathData="M0,0h512v512h-512z"/>
    <group android:scaleX="0.86" android:scaleY="0.86" android:pivotX="256" android:pivotY="256">
        <path android:fillColor="#202020" android:strokeColor="#F5C542"
            android:strokeWidth="18" android:pathData="M118,76h276c23,0 42,19 42,42v276c0,23 -19,42 -42,42h-276c-23,0 -42,-19 -42,-42v-276c0,-23 19,-42 42,-42z"/>
        <path android:fillColor="#F5C542"
            android:pathData="M160,164h192v36h-192z M160,238h192v36h-192z M160,312h120v36h-120z M326,304h38v44h-38z"/>
    </group>
</vector>
`;

fs.writeFileSync(path.join(resDir, "drawable/amt_icon_background.xml"), background);
fs.writeFileSync(path.join(resDir, "drawable/amt_icon_foreground.xml"), foreground);
for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
  fs.writeFileSync(path.join(resDir, "mipmap-anydpi-v26", name), adaptive);
  fs.writeFileSync(path.join(resDir, "mipmap-anydpi", name), legacy);
}

const manifest = fs.readFileSync(path.join(appDir, "src/main/AndroidManifest.xml"), "utf8");
if (!manifest.includes('android:icon="@mipmap/ic_launcher"')) {
  throw new Error("Android manifest does not reference the expected launcher icon.");
}
if (!manifest.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
  throw new Error("Android manifest does not reference the expected round launcher icon.");
}
console.log("Configured AMT Warehouse adaptive and legacy launcher icons.");

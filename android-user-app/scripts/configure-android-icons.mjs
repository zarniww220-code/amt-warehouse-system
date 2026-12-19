import fs from "node:fs";
import path from "node:path";

const appDir = path.resolve("android/app");
const resDir = path.join(appDir, "src/main/res");
if (!fs.existsSync(path.join(appDir, "build.gradle"))) {
  throw new Error("Generated Android project not found. Run Capacitor add/sync first.");
}

// Use the exact approved AMT Warehouse artwork for the Android Home Screen icon.
const sourceIcon = path.resolve("assets/amt-approved-launcher-icon.png");
if (!fs.existsSync(sourceIcon)) throw new Error("Approved AMT launcher icon asset is missing.");
const iconBytes = fs.readFileSync(sourceIcon);
if (iconBytes.length < 1000 || iconBytes.subarray(0, 8).toString("hex") !== "89504e470d0a1a0a") {
  throw new Error("Approved launcher icon is not a valid PNG.");
}
const iconDir = path.join(resDir, "mipmap-nodpi");
fs.mkdirSync(iconDir, { recursive: true });
for (const name of ["ic_launcher.png", "ic_launcher_round.png"]) {
  fs.writeFileSync(path.join(iconDir, name), iconBytes);
}

// Remove adaptive/vector alternatives so Android always uses the approved artwork,
// without applying a system mask that could crop its rounded-square border.
for (const dir of ["mipmap-anydpi", "mipmap-anydpi-v26"]) {
  for (const name of ["ic_launcher.xml", "ic_launcher_round.xml"]) {
    const target = path.join(resDir, dir, name);
    if (fs.existsSync(target)) fs.rmSync(target);
  }
}
for (const name of ["amt_icon_background.xml", "amt_icon_foreground.xml"]) {
  const target = path.join(resDir, "drawable", name);
  if (fs.existsSync(target)) fs.rmSync(target);
}

const manifest = fs.readFileSync(path.join(appDir, "src/main/AndroidManifest.xml"), "utf8");
if (!manifest.includes('android:icon="@mipmap/ic_launcher"')) {
  throw new Error("Android manifest does not reference the expected launcher icon.");
}
if (!manifest.includes('android:roundIcon="@mipmap/ic_launcher_round"')) {
  throw new Error("Android manifest does not reference the expected round launcher icon.");
}
console.log("Configured Android launcher icons from the exact approved AMT Warehouse PNG.");

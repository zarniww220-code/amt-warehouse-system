import fs from "node:fs";
import path from "node:path";

const required = [
  "ANDROID_KEYSTORE_PATH",
  "ANDROID_KEYSTORE_PASSWORD",
  "ANDROID_KEY_ALIAS",
  "ANDROID_KEY_PASSWORD",
];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Missing required signing environment variable: ${name}`);
  }
}

const appDir = path.resolve("android/app");
const gradleFile = path.join(appDir, "build.gradle");
const signingFile = path.join(appDir, "amt-release-signing.gradle");
const keystorePath = path.resolve(process.env.ANDROID_KEYSTORE_PATH);

if (!fs.existsSync(keystorePath)) {
  throw new Error("Android signing keystore file is missing.");
}
if (!fs.existsSync(gradleFile)) {
  throw new Error("Generated Android app build.gradle was not found.");
}

let gradle = fs.readFileSync(gradleFile, "utf8");
const marker = "amt-release-signing.gradle";
if (gradle.includes(marker)) {
  throw new Error("Release signing configuration is already attached.");
}

// Increment the Android package version so this APK updates the installed v1.0.3 app.
if (!/versionCode\s+\d+/.test(gradle) || !/versionName\s+"[^"]+"/.test(gradle)) {
  throw new Error("Could not find Android versionCode/versionName in generated build.gradle.");
}
gradle = gradle.replace(/versionCode\s+\d+/, "versionCode 3");
gradle = gradle.replace(/versionName\s+"[^"]+"/, 'versionName "1.0.5"');
fs.writeFileSync(gradleFile, gradle, "utf8");

const signingConfig = `android {
    signingConfigs {
        amtRelease {
            storeFile rootProject.file(System.getenv("ANDROID_KEYSTORE_PATH"))
            storePassword System.getenv("ANDROID_KEYSTORE_PASSWORD")
            keyAlias System.getenv("ANDROID_KEY_ALIAS")
            keyPassword System.getenv("ANDROID_KEY_PASSWORD")
        }
    }

    buildTypes {
        release {
            signingConfig signingConfigs.amtRelease
        }
    }
}
`;

fs.writeFileSync(signingFile, signingConfig, "utf8");
fs.appendFileSync(gradleFile, `\n\napply from: '${marker}'\n`, "utf8");
console.log("Android version set to 1.0.5 (versionCode 3); release signing configuration attached.");

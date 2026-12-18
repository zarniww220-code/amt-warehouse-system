import fs from 'node:fs';
import path from 'node:path';

const appRoot = process.cwd();
const repoRoot = path.resolve(appRoot, '..');
const webDir = path.join(appRoot, 'www');
fs.mkdirSync(webDir, { recursive: true });

const required = [
  ['user.html', 'index.html'],
  ['user-app.js', 'user-app.js'],
  ['service-worker.js', 'service-worker.js'],
  ['manifest.webmanifest', 'manifest.webmanifest'],
  ['amt-user-icon.svg', 'amt-user-icon.svg']
];

for (const [source, destination] of required) {
  const sourcePath = path.join(repoRoot, source);
  if (!fs.existsSync(sourcePath)) {
    throw new Error(`Required User App source file is missing: ${source}`);
  }
  fs.copyFileSync(sourcePath, path.join(webDir, destination));
}

const supabaseUmd = path.join(
  appRoot,
  'node_modules',
  '@supabase',
  'supabase-js',
  'dist',
  'umd',
  'supabase.js'
);
if (!fs.existsSync(supabaseUmd)) {
  throw new Error('Supabase UMD bundle was not found after npm install.');
}
fs.copyFileSync(supabaseUmd, path.join(webDir, 'supabase.js'));

const indexPath = path.join(webDir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
html = html.replace(
  '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>',
  '<script src="./supabase.js"></script>'
);
html = html.replace(
  '<section class="installCard" id="installCard">',
  '<section class="installCard hidden" id="installCard">'
);
html = html.replace(
  '<link rel="manifest" href="./manifest.webmanifest">',
  ''
);
html = html.replace(
  '<script src="./user-app.js"></script>',
  '<link rel="stylesheet" href="./android-app.css">\n<script src="./user-app.js"></script>'
);
fs.writeFileSync(indexPath, html);

fs.writeFileSync(
  path.join(webDir, 'android-app.css'),
  '/* Native Android shell: hide browser/PWA installation instructions. */\n.installCard{display:none!important;}\n'
);

console.log('Prepared bundled AMT Warehouse User App assets.');

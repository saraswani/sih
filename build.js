/**
 * PrivacyShield - Production Packaging Script
 * Creates a clean production-ready .zip file for Chrome Web Store / Add-ons deployment.
 */

import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const DIST_DIR = path.join(__dirname, 'dist');
const STAGING_DIR = path.join(DIST_DIR, 'privacyshield-extension');
const ZIP_OUTPUT = path.join(DIST_DIR, 'privacyshield-extension-v1.0.0.zip');

// Core files and directories required for extension runtime
const INCLUDED_ENTRIES = [
  'manifest.json',
  'background.js',
  'content.js',
  'config.js',
  'README.md',
  'icons',
  'lib',
  'models',
  'options',
  'popup'
];

function cleanDirectory(dir) {
  if (fs.existsSync(dir)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  fs.mkdirSync(dir, { recursive: true });
}

function copyRecursiveSync(src, dest) {
  const exists = fs.existsSync(src);
  const stats = exists && fs.statSync(src);
  const isDirectory = exists && stats.isDirectory();

  if (isDirectory) {
    fs.mkdirSync(dest, { recursive: true });
    fs.readdirSync(src).forEach((childItemName) => {
      // Skip .gitkeep in production packaging if empty
      if (childItemName === '.gitkeep') return;
      copyRecursiveSync(
        path.join(src, childItemName),
        path.join(dest, childItemName)
      );
    });
  } else if (exists) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

console.log('🚀 Starting PrivacyShield Production Build...');

// 1. Prepare dist & staging directories
cleanDirectory(DIST_DIR);
fs.mkdirSync(STAGING_DIR, { recursive: true });

// 2. Copy production files to staging
console.log('📦 Staging production files...');
for (const entry of INCLUDED_ENTRIES) {
  const srcPath = path.join(__dirname, entry);
  const destPath = path.join(STAGING_DIR, entry);

  if (fs.existsSync(srcPath)) {
    copyRecursiveSync(srcPath, destPath);
    console.log(`  ✓ Included: ${entry}`);
  } else {
    console.warn(`  ⚠️ Warning: Entry not found: ${entry}`);
  }
}

// 3. Create ZIP archive using PowerShell Compress-Archive
console.log('🤐 Compressing production zip package...');
try {
  const psCommand = `powershell -Command "Compress-Archive -Path '${STAGING_DIR}/*\' -DestinationPath '${ZIP_OUTPUT}' -Force"`;
  execSync(psCommand, { stdio: 'inherit' });
  console.log(`\n✅ Production build complete!`);
  console.log(`📍 Output Zip: ${ZIP_OUTPUT}`);
  
  const stats = fs.statSync(ZIP_OUTPUT);
  console.log(`📊 File Size: ${(stats.size / (1024 * 1024)).toFixed(2)} MB`);
} catch (err) {
  console.error('❌ Compression failed:', err.message);
  process.exit(1);
}

import {writeFile} from 'node:fs/promises';

const response = await fetch('https://fonts.google.com/metadata/fonts');
if (!response.ok) {
  throw new Error(`Google Fonts metadata request failed: ${response.status}`);
}

const metadata = await response.json();
if (!Array.isArray(metadata.familyMetadataList)) {
  throw new Error('Google Fonts metadata did not contain familyMetadataList');
}

const families = [...new Set(metadata.familyMetadataList
    .map(font => font.family)
    .filter(Boolean))]
    .sort((left, right) => left.localeCompare(right));

await writeFile(
    new URL('../app/studio/google-fonts.json', import.meta.url),
    `${JSON.stringify(families)}\n`);
console.log(`Updated ${families.length} Google Font families`);

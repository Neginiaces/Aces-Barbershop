import sharp from 'sharp';

const SRC =
  'C:/Users/abtin/.cursor/projects/c-Users-abtin-aces-barbershop/assets/c__Users_abtin_AppData_Roaming_Cursor_User_workspaceStorage_0768d59ec1affd290bbe4272cbc5ebfd_images_ACES_LOGO-4c3b1c8d-6a94-4055-9ac9-872ffc86638c.png';
const OUT = 'assets/brand/aces-hero-logo.png';
const TARGET = { r: 0x09, g: 0x46, b: 0x1f }; // --army (#09461f)

const { data, info } = await sharp(SRC).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const { width, height } = info;
const bg = [data[0], data[1], data[2]];
const thresh = 30;

const out = Buffer.from(data);
for (let i = 0; i < out.length; i += 4) {
  const dr =
    Math.abs(out[i] - bg[0]) + Math.abs(out[i + 1] - bg[1]) + Math.abs(out[i + 2] - bg[2]);
  if (dr <= thresh) {
    out[i + 3] = 0;
  } else {
    out[i] = TARGET.r;
    out[i + 1] = TARGET.g;
    out[i + 2] = TARGET.b;
    out[i + 3] = dr > 90 ? 255 : Math.min(255, Math.round(((dr - thresh) / (90 - thresh)) * 255));
  }
}

const cleaned = await sharp(out, { raw: { width, height, channels: 4 } }).png().toBuffer();
const trimmed = await sharp(cleaned).trim({ threshold: 1 }).png().toBuffer();
const meta = await sharp(trimmed).metadata();

const margin = Math.max(10, Math.round(Math.max(meta.width, meta.height) * 0.025));

await sharp(trimmed)
  .extend({
    top: margin,
    bottom: margin,
    left: margin,
    right: margin,
    background: { r: 0, g: 0, b: 0, alpha: 0 },
  })
  .png({ compressionLevel: 9 })
  .toFile(OUT);

const finalMeta = await sharp(OUT).metadata();
console.log(`wrote ${OUT} ${finalMeta.width}x${finalMeta.height}`);

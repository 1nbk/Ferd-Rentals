// Resizes the pictures and puts them on the website.
// Save a photo in pictures/ with the right name, such as ford-f-150.jpg or home.jpg,
// and run: npm run pictures
// While a photo is missing, the drawing with that name in public/images is used.
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { adminClient } from './lib/admin-client.mjs';
import { connect } from './lib/db.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const slug = (text) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// What the sample photos show. Update these with the photos.
const descriptions = {
  'ford-f-150': 'blue Ford F-150',
  'mercedes-benz-c300': 'dark grey Mercedes-Benz',
  'hyundai-elantra': 'red Hyundai Elantra',
  'toyota-corolla': 'dark grey Toyota Corolla',
  'bmw-x3': 'black BMW X3',
};

function findPicture(name) {
  const find = (folder) => ['jpg', 'jpeg', 'png', 'webp'].map((type) => `${root}${folder}/${name}.${type}`).find(existsSync);
  const own = find('pictures');
  if (own) return { file: own, isDrawing: false };
  const drawing = find('public/images');
  return drawing && { file: drawing, isDrawing: true };
}

// rotate() keeps phone photos upright. Hidden details such as location are dropped.
// These copies stay close to the original, because Next.js compresses them again for each screen.
const resize = (file, width) =>
  sharp(file).rotate().resize({ width, withoutEnlargement: true }).webp({ quality: 92, smartSubsample: true });

// Cars fill the screen. Small photos are enlarged with sharpening, which looks better than
// letting the browser stretch them. A larger original is still the only real fix.
async function carPicture(file, name) {
  const { width, height, orientation = 1 } = await sharp(file).metadata();
  const shown = orientation > 4 ? height : width;
  if (shown >= 1800) return resize(file, 2560);
  console.log(`${name}: this photo is only ${shown} pixels wide. Use one of at least 2000 for a sharp picture on laptops.`);
  return sharp(file).rotate().resize({ width: Math.min(shown * 2, 2240), kernel: 'lanczos3' })
    .sharpen({ sigma: 1.1, m1: 0.4, m2: 2 }).webp({ quality: 90, smartSubsample: true });
}

// The home photo is used whole on laptops. Phones get its full height but only the part they
// can show, cut 90% of the way across to match the object-position in src/app/page.tsx.
async function phoneCut(file) {
  const { data, info } = await sharp(file).rotate().toBuffer({ resolveWithObject: true });
  const width = Math.min(info.width, Math.round(info.height * 0.75));
  return sharp(data).extract({ left: Math.round((info.width - width) * 0.9), top: 0, width, height: info.height }).toBuffer();
}

// Small, blurred and tinted here, so phones never have to blur it. The tint is strong enough
// for white text over any photo.
async function backdrop(file) {
  const small = await sharp(file).rotate().resize({ width: 480 }).blur(14).toBuffer({ resolveWithObject: true });
  const { width, height } = small.info;
  const tint = { create: { width, height, channels: 4, background: { r: 16, g: 35, b: 61, alpha: 0.72 } } };
  return sharp(small.data).composite([{ input: await sharp(tint).png().toBuffer() }]).webp({ quality: 75 });
}

// You can also add home-phone, a tall photo used only on phones.
const ownHome = findPicture('home');
const phonePicture = findPicture('home-phone');
const wide = ownHome ?? findPicture('home-laptop');
const tall = ownHome && !ownHome.isDrawing && phonePicture?.isDrawing !== false ? ownHome : phonePicture;
await resize(wide.file, 2880).toFile(`${root}src/pictures/home-laptop.webp`);
await resize(await phoneCut(tall.file), 1600).toFile(`${root}src/pictures/home-phone.webp`);
// The second home picture, which takes turns with the first.
const second = findPicture('home-2') ?? wide;
await resize(second.file, 2880).toFile(`${root}src/pictures/home-2-laptop.webp`);
await resize(await phoneCut(second.file), 1300).toFile(`${root}src/pictures/home-2-phone.webp`);
await (await backdrop(wide.file)).toFile(`${root}src/pictures/backdrop.webp`);
console.log(`Home: ${wide.isDrawing ? 'drawing, because pictures/home.jpg is missing' : 'your photo'}`);

const db = await connect();
try {
  const storage = adminClient().storage.from('car-photos');
  // One picture for each model. Pictures added in any other way are left alone.
  const { rows } = await db.query(`select distinct on (c.make, c.model) c.id, c.make, c.model,
      f.id as photo_id, f.storage_path, f.alt_text, f.is_sample
    from public.cars c left join public.car_photos f on f.car_id = c.id
    where c.archived_at is null order by c.make, c.model, f.id is null, c.created_at, f.sort_order`);
  for (const car of rows) {
    const name = `${car.make} ${car.model}`;
    const picture = findPicture(slug(name));
    if (!picture) { console.log(`No file for ${name}: pictures/${slug(name)}.jpg`); continue; }
    if (car.photo_id && !/^(samples|pictures)\//.test(car.storage_path)) { console.log(`Left alone: ${name}`); continue; }
    // Drawings are cut out and very wide, so they get empty space to match the shape of a photo.
    const image = await (picture.isDrawing
      ? sharp(picture.file).resize({ width: 1280, height: 800, fit: 'contain', background: '#0000' }).webp({ quality: 80 })
      : await carPicture(picture.file, name)).toBuffer();
    // A new name for new content, so phones never show an old saved copy.
    const path = `pictures/${slug(name)}-${createHash('sha256').update(image).digest('hex').slice(0, 10)}.webp`;
    const alt = picture.isDrawing ? `Placeholder drawing, not a photo of the real ${name}` : descriptions[slug(name)] ?? name;
    if (path === car.storage_path && alt === car.alt_text && car.is_sample) { console.log(`No change: ${name}`); continue; }
    const { error } = await storage.upload(path, image, { contentType: 'image/webp', cacheControl: '31536000', upsert: true });
    if (error) throw error;
    // Every picture added here is a sample. Real photos come later, through the admin area.
    await db.query(car.photo_id
      ? 'update public.car_photos set storage_path = $2, alt_text = $3, is_sample = true where id = $1'
      : 'insert into public.car_photos (car_id, storage_path, alt_text, is_sample) values ($1, $2, $3, true)',
    [car.photo_id ?? car.id, path, alt]);
    console.log(`Updated ${name}: ${picture.isDrawing ? 'drawing, because the photo is missing' : 'your photo'}`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await db.end();
}

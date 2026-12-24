export const MAX_PHOTO_SIDE = 512;
export const PHOTO_SHAPES = Object.freeze(['relief', 'bubble', 'swirl']);

export function fitPhoto(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) throw Error('The photo has an invalid size.');
  const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

function photoPixels(width, height) {
  if (![width, height].every(value => Number.isInteger(value) && value >= 1 && value <= MAX_PHOTO_SIDE)) throw Error('The photo must fit within 512 by 512 pixels.');
  return width * height;
}

function base64url(raw) {
  return btoa(raw).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function packGrayPhoto(pixels, width, height) {
  if (pixels.length !== photoPixels(width, height)) throw Error('The photo size does not match its pixels.');
  let raw = '';
  for (const value of pixels) {
    if (!Number.isInteger(value) || value < 0 || value > 255) throw Error('The photo has an invalid gray shade.');
    raw += String.fromCharCode(value);
  }
  return base64url(raw);
}

function readPhotoData(photo) {
  const count = photoPixels(photo.width, photo.height), data = photo.data;
  if (typeof data !== 'string' || data.length !== Math.ceil(count * 4 / 3) || !/^[A-Za-z0-9_-]+$/.test(data)) throw Error('The photo data is invalid.');
  // Unused bits in the last base64 character must be zero.
  const mask = count % 3 === 1 ? 15 : count % 3 === 2 ? 3 : 0;
  if ('ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'.indexOf(data.at(-1)) & mask) throw Error('The photo data is invalid.');
  return data;
}

export function unpackPhoto(photo) {
  const raw = atob(readPhotoData(photo).replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, value => value.charCodeAt(0));
}

export function validatePhotos(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3) throw Error('Use one photo for each of the three presents.');
  const photos = value.map(photo => {
    if (photo === null) return null;
    if (!photo || typeof photo !== 'object' || !PHOTO_SHAPES.includes(photo.shape)) throw Error('Choose a photo shape.');
    readPhotoData(photo);
    return { data: photo.data, width: photo.width, height: photo.height, shape: photo.shape };
  });
  return photos.some(Boolean) ? photos : undefined;
}

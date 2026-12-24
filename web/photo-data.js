export const PHOTO_SIDE = 128;
export const PHOTO_BYTES = PHOTO_SIDE * PHOTO_SIDE / 4;
export const PHOTO_SHAPES = Object.freeze(['relief', 'bubble', 'swirl']);

export function packPhoto(levels) {
  if (levels.length !== PHOTO_SIDE * PHOTO_SIDE) throw Error('The photo must be 128 by 128 pixels.');
  const bytes = new Uint8Array(PHOTO_BYTES);
  for (let i = 0; i < levels.length; i++) {
    if (!Number.isInteger(levels[i]) || levels[i] < 0 || levels[i] > 3) throw Error('The photo has an invalid gray shade.');
    bytes[i >> 2] |= levels[i] << (6 - (i % 4) * 2);
  }
  return btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function unpackPhoto(data) {
  if (typeof data !== 'string' || data.length !== 5462 || !/^[A-Za-z0-9_-]+$/.test(data)) throw Error('The photo data is invalid.');
  const raw = atob(data.replaceAll('-', '+').replaceAll('_', '/'));
  if (raw.length !== PHOTO_BYTES || !/[AQgw]$/.test(data)) throw Error('The photo data is invalid.');
  return Uint8Array.from({ length: PHOTO_SIDE * PHOTO_SIDE }, (_, i) => (raw.charCodeAt(i >> 2) >> (6 - (i % 4) * 2)) & 3);
}

export function validatePhotos(value) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value) || value.length !== 3) throw Error('Use one photo for each of the three presents.');
  const photos = value.map(photo => {
    if (photo === null) return null;
    if (!photo || typeof photo !== 'object' || !PHOTO_SHAPES.includes(photo.shape)) throw Error('Choose a photo shape.');
    unpackPhoto(photo.data);
    return { data: photo.data, shape: photo.shape };
  });
  return photos.some(Boolean) ? photos : undefined;
}

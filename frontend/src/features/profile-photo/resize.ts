/** The square the photo is cut to and saved at: sharp at the profile card's 80 px on 3x screens. */
export const PHOTO_SIZE = 256
export const MAX_SOURCE_BYTES = 10 * 1024 * 1024

/**
 * Centre-crops `file` to a square, scales it to PHOTO_SIZE and re-encodes it as JPEG. Re-encoding
 * also drops the photo's metadata, such as where it was taken. Returns a data URL.
 */
export async function squarePhoto(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" })
  try {
    const side = Math.min(bitmap.width, bitmap.height)
    const canvas = document.createElement("canvas")
    canvas.width = PHOTO_SIZE
    canvas.height = PHOTO_SIZE
    const context = canvas.getContext("2d")
    if (!context) throw new Error("Canvas unavailable")
    context.fillStyle = "#fff"
    context.fillRect(0, 0, PHOTO_SIZE, PHOTO_SIZE)
    context.drawImage(
      bitmap,
      (bitmap.width - side) / 2,
      (bitmap.height - side) / 2,
      side,
      side,
      0,
      0,
      PHOTO_SIZE,
      PHOTO_SIZE,
    )
    return canvas.toDataURL("image/jpeg", 0.85)
  } finally {
    bitmap.close()
  }
}

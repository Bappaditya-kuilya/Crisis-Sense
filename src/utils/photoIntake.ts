export const MAX_PHOTO_BYTES = 1_800_000;
export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/jpg", "image/png", "image/webp"] as const;

/** Returns a user-facing validation error, or null when the file is acceptable. */
export function validatePhotoFile(file: Pick<File, "type" | "size">): string | null {
  if (
    !ACCEPTED_PHOTO_TYPES.includes(file.type.toLowerCase() as (typeof ACCEPTED_PHOTO_TYPES)[number])
  ) {
    return "Please attach a JPEG, PNG, or WebP disaster field photo.";
  }
  if (file.size > MAX_PHOTO_BYTES) {
    return "Photo must be under 1.8 MB.";
  }
  return null;
}

/** Reads a Blob/File as a data URL for the triage vision stage. */
export function readFileAsDataUrl(blob: Blob): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () =>
      typeof reader.result === "string"
        ? resolve(reader.result)
        : reject(new Error("Failed to read photo."));
    reader.onerror = () => reject(new Error("Failed to read photo."));
    reader.readAsDataURL(blob);
  });
}

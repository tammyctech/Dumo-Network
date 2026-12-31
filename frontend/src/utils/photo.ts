// Phone photos can be many megabytes and fail on mobile data or on the server.
// 2400px on the long side keeps the handwriting on a result sheet readable.
async function shrinkPhoto(image:File):Promise<File> {
  try {
    const bitmap = await createImageBitmap(image,{imageOrientation:"from-image"});
    const scale = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
    if (scale === 1 && image.size <= 1.5*1024*1024) { bitmap.close(); return image; }
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width*scale); canvas.height = Math.round(bitmap.height*scale);
    const context = canvas.getContext("2d");
    if (!context) { bitmap.close(); return image; }
    context.fillStyle = "#fff"; context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
    const blob = await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,"image/jpeg",0.85));
    if (!blob || blob.size >= image.size) return image;
    return new File([blob], image.name.replace(/\.[^.]+$/,"")+".jpg", {type:"image/jpeg"});
  } catch { return image; }
}

// Wrap the original Blob without creating a second full-size ArrayBuffer.
 // This keeps large phone photos from needlessly doubling their in-memory footprint.
export async function preparePhoto(image:File):Promise<File> {
  const copy = new File([image], image.name, { type: image.type, lastModified: image.lastModified });
  return shrinkPhoto(copy);
}

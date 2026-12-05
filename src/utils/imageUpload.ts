const MAX_RAW_FILE_BYTES = 20 * 1024 * 1024;
const DIRECT_PASS_BYTES = 1.2 * 1024 * 1024;
const MAX_DIMENSION_PX = 1600;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ফাইল পড়া যায়নি।'));
    reader.readAsDataURL(file);
  });
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('ছবি প্রসেস করা যায়নি।'));
    img.src = src;
  });
}

export async function prepareImageDataUrl(file: File): Promise<string> {
  if (!file) {
    throw new Error('কোনো ছবি নির্বাচন করা হয়নি।');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('ছবির সাইজ ২০ মেগাবাইটের কম হতে হবে।');
  }

  const rawDataUrl = await readFileAsDataUrl(file);
  const validDirectMatch = /^data:image\/(png|jpeg|jpg|webp);base64,/i.test(rawDataUrl);

  if (validDirectMatch && file.size <= DIRECT_PASS_BYTES) {
    return rawDataUrl;
  }

  try {
    const img = await loadImageElement(rawDataUrl);
    const srcW = img.naturalWidth || img.width;
    const srcH = img.naturalHeight || img.height;
    if (!srcW || !srcH) {
      return rawDataUrl;
    }

    const scale = Math.min(1, MAX_DIMENSION_PX / Math.max(srcW, srcH));
    const targetW = Math.max(1, Math.round(srcW * scale));
    const targetH = Math.max(1, Math.round(srcH * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return rawDataUrl;
    }

    const isPng = file.type === 'image/png';
    if (!isPng) {
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, targetW, targetH);
    }
    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Prefer WEBP for crisp small payloads; fall back to JPEG if needed
    const webpUrl = canvas.toDataURL('image/webp', 0.86);
    if (webpUrl.startsWith('data:image/webp;base64,')) {
      if (webpUrl.length < 4 * 1024 * 1024) {
        return webpUrl;
      }
      const smallerWebp = canvas.toDataURL('image/webp', 0.72);
      if (smallerWebp.startsWith('data:image/webp;base64,')) {
        return smallerWebp;
      }
    }

    const jpegUrl = canvas.toDataURL('image/jpeg', 0.86);
    if (jpegUrl.length < 4 * 1024 * 1024) {
      return jpegUrl;
    }
    return canvas.toDataURL('image/jpeg', 0.72);
  } catch {
    if (validDirectMatch && file.size <= 10 * 1024 * 1024) {
      return rawDataUrl;
    }
    throw new Error('এই ছবিটি অপ্টিমাইজ করা যায়নি। অনুগ্রহ করে JPG, PNG বা WEBP ফরম্যাটের ছোট ছবি দিন।');
  }
}

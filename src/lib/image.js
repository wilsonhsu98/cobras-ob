// 把使用者選的照片縮小成 JPEG 資料網址，直接存進 Firestore。
// 單一文件上限 1 MiB，這裡抓 25 萬字元（約 180KB 的圖）以內；太大就逐步縮小與降低品質。
const MAX_CHARS = 250_000;
const ATTEMPTS = [[800, 0.72], [640, 0.7], [480, 0.65], [360, 0.6]];
const DEFAULT_OPTS = { maxChars: MAX_CHARS, attempts: ATTEMPTS };

async function loadImage(file) {
  if ('createImageBitmap' in window) {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); } catch { /* 退回 <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = reject;
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

// area 是裁切視窗（CropSheet）回傳的範圍，單位是原圖像素 { x, y, width, height, rotation }。
// rotation 是使用者把照片順時針轉的角度（0／90／180／270，沒有就是 0），x、y、width、height 是「轉完之後」的圖上的範圍。
const rotationOf = (area) => (((Math.round((area?.rotation || 0) / 90) * 90) % 360) + 360) % 360;
// 轉完之後的圖有多大：轉 90、270 度寬高對調
const rotatedSize = (img, rotation) => (rotation % 180 ? { width: img.height, height: img.width } : { width: img.width, height: img.height });

// 四捨五入可能讓邊界多出 1px，先夾回（轉完之後的）圖片範圍內
function clampArea(size, area) {
  const x = Math.max(0, Math.min(area.x, size.width - 1));
  const y = Math.max(0, Math.min(area.y, size.height - 1));
  return {
    x,
    y,
    width: Math.max(1, Math.min(area.width, size.width - x)),
    height: Math.max(1, Math.min(area.height, size.height - y)),
  };
}

// 把「原圖先順時針轉 rotation 度、再取 src 範圍」畫滿整個 canvas（outW × outH）。
// 不另外建一張轉好的大圖（手機拍的照片動輒一千多萬像素，多一張很吃記憶體），而是用變形矩陣直接把原圖轉過去畫：
// 矩陣 [a, b, c, d, e, f] 把原圖的點 (x, y) 搬到轉完之後的 (a·x + c·y + e, b·x + d·y + f)
function drawCrop(ctx, img, src, rotation, outW, outH) {
  const { width: w, height: h } = img;
  const m = { 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, h, 0], 180: [-1, 0, 0, -1, w, h], 270: [0, -1, 1, 0, 0, w] }[rotation];
  ctx.save();
  ctx.scale(outW / src.width, outH / src.height);
  ctx.translate(-src.x, -src.y);
  ctx.transform(...m);
  ctx.drawImage(img, 0, 0);
  ctx.restore();
}

// 沒給 area 就用整張圖。opts 可以換掉縮圖的上限與嘗試順序（長邊像素、JPEG 品質）
export async function imageToDataUrl(file, area, opts = DEFAULT_OPTS) {
  const img = await loadImage(file);
  try {
    const rotation = rotationOf(area);
    const size = rotatedSize(img, rotation);
    const src = area ? clampArea(size, area) : { x: 0, y: 0, ...size };
    const long = Math.max(src.width, src.height);
    for (const [max, quality] of opts.attempts) {
      const scale = Math.min(1, max / long);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(src.width * scale));
      canvas.height = Math.max(1, Math.round(src.height * scale));
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#fff'; // 透明背景轉 JPEG 會變黑，先鋪白底
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      drawCrop(ctx, img, src, rotation, canvas.width, canvas.height);
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= opts.maxChars) return url;
    }
    throw new Error('照片太大，無法縮小到可以儲存的大小');
  } finally {
    img.close?.();
  }
}

// 抽獎的獎項圖：4:3，長邊最多 640px，約 10 萬字元（約 75KB）以內；rules 上限 15 萬字元。
// 開抽時全隊的手機都會載入目前這場抽獎的所有獎項圖（約 10 張），所以比球具照片小
const PRIZE_OPTS = { maxChars: 100_000, attempts: [[640, 0.78], [560, 0.7], [480, 0.65], [400, 0.6], [320, 0.55]] };
export const imageToPrizeDataUrl = (file, area) => imageToDataUrl(file, area, PRIZE_OPTS);

// 頭像：裁成正方形（area 是使用者在 CropSheet 拖曳、縮放選的範圍；沒給就從中間裁），縮成 160px 的 JPEG（約 8～12KB）。
// 全隊的頭像會在打開 app 時一次載入，所以刻意縮得很小；rules 上限 8 萬字元
const AVATAR_SIZE = 160;
const AVATAR_MAX_CHARS = 60_000;
const AVATAR_QUALITIES = [0.82, 0.7, 0.58];

export async function imageToAvatarDataUrl(file, area) {
  const img = await loadImage(file);
  try {
    const rotation = rotationOf(area);
    const size = rotatedSize(img, rotation);
    const side = Math.min(size.width, size.height);
    const src = area
      ? clampArea(size, area)
      : { x: (size.width - side) / 2, y: (size.height - side) / 2, width: side, height: side };
    const canvas = document.createElement('canvas');
    canvas.width = AVATAR_SIZE;
    canvas.height = AVATAR_SIZE;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // 透明背景轉 JPEG 會變黑，先鋪白底
    ctx.fillRect(0, 0, AVATAR_SIZE, AVATAR_SIZE);
    drawCrop(ctx, img, src, rotation, AVATAR_SIZE, AVATAR_SIZE);
    for (const quality of AVATAR_QUALITIES) {
      const url = canvas.toDataURL('image/jpeg', quality);
      if (url.length <= AVATAR_MAX_CHARS) return url;
    }
    throw new Error('照片無法縮小到可以儲存的大小');
  } finally {
    img.close?.();
  }
}

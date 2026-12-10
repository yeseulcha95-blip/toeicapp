import { api } from './api'

/**
 * 휴대폰 사진(보통 3~8MB)을 올리기 전에 줄여요. 긴 쪽 1600px, JPEG 80% → 보통 0.2~0.5MB.
 * 체험 모드는 기기 저장 공간이 작아서 더 작게 줄여요.
 */
export async function shrinkPhoto(file: File, sharp = false): Promise<Blob> {
  if (!file.type.startsWith('image/')) throw new Error('사진 파일만 올릴 수 있어요')
  const demo = api.mode === 'demo'
  // 답지는 글씨가 읽혀야 해서 조금 더 크게
  const max = demo ? (sharp ? 1100 : 900) : sharp ? 2200 : 1600
  const quality = demo ? (sharp ? 0.7 : 0.6) : sharp ? 0.85 : 0.8
  if (file.type === 'image/gif' && !demo) return file // 움직이는 사진은 그대로
  let bmp: ImageBitmap | HTMLImageElement
  try {
    bmp = await createImageBitmap(file, { imageOrientation: 'from-image' } as ImageBitmapOptions)
  } catch {
    bmp = await new Promise<HTMLImageElement>((res, rej) => {
      const img = new Image()
      img.onload = () => res(img)
      img.onerror = () => rej(new Error('사진을 열지 못했어요. 다른 사진으로 해 주세요.'))
      img.src = URL.createObjectURL(file)
    })
  }
  const w0 = bmp.width
  const h0 = bmp.height
  const scale = Math.min(1, max / Math.max(w0, h0))
  const w = Math.max(1, Math.round(w0 * scale))
  const h = Math.max(1, Math.round(h0 * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  if (!ctx) return file
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, w, h)
  ctx.drawImage(bmp, 0, 0, w, h)
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', quality))
  return blob ?? file
}

/** 고른 사진을 줄여서 올리고 저장 경로를 돌려줘요 */
export async function uploadPhotoFile(file: File): Promise<string> {
  return api.uploadPhoto(await shrinkPhoto(file))
}

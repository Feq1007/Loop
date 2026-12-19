/** 把浏览器 File 读成 base64（不带 data: 前缀），用于会话附件上传。 */
export async function fileToBase64(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const step = 0x8000;
  for (let index = 0; index < bytes.length; index += step) {
    binary += String.fromCharCode(...bytes.subarray(index, index + step));
  }
  return btoa(binary);
}

export const MAX_ATTACHMENT_BYTES = 20 * 1024 * 1024;

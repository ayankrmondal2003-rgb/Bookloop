// Bundled locally so no image, camera frame or handover code leaves the device.
import {BinaryBitmap, HybridBinarizer, RGBLuminanceSource, DecodeHintType, QRCodeReader, EAN13Reader} from '@zxing/library';
import qrcode from 'qrcode-generator';

export function decode(image, isbn) {
  const canvas=document.createElement('canvas');
  const w=image.width,h=image.height,scale=Math.min(1,1600/Math.max(w,h));
  canvas.width=Math.round(w*scale);
  canvas.height=Math.round(h*scale);
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#fff';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.drawImage(image,0,0,canvas.width,canvas.height);
  const pixels=ctx.getImageData(0,0,canvas.width,canvas.height);
  const source=new RGBLuminanceSource(new Int32Array(pixels.data.buffer),canvas.width,canvas.height);
  const bitmap=new BinaryBitmap(new HybridBinarizer(source));
  const reader=isbn?new EAN13Reader():new QRCodeReader();
  try {
    return reader.decode(bitmap).getText();
  } catch (error) {
    if (isbn) throw error;
    // Straight, tightly framed tickets can confuse the camera-oriented finder.
    // Try sampling the module grid directly when the image is a clean QR.
    return new QRCodeReader().decode(bitmap,new Map([[DecodeHintType.PURE_BARCODE,true]])).getText();
  }
}

export function draw(canvas,code) {
  const qr=qrcode(0,'M');
  qr.addData(code);
  qr.make();
  const n=qr.getModuleCount(),size=10;
  canvas.width=canvas.height=(n+8)*size;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='white';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle='#152f4a';
  for(let y=0;y<n;y++) for(let x=0;x<n;x++) {
    if(qr.isDark(y,x)) ctx.fillRect((x+4)*size,(y+4)*size,size,size);
  }
}

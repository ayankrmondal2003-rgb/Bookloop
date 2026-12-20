// Guidance only. Never estimate condition, sharpen, inpaint, crop or retouch.
const views = [
  ['Front cover','Fit all four corners in the frame. Keep the title in focus.'],
  ['Back cover','Show the barcode, edges and any marks on the back.'],
  ['Spine','Stand the book upright. Include both ends of the binding.'],
  ['Page or damage','Show the worst wear, notes or tears. If there are none, show a sample page.']
];
function measure(source,w,h) {
  const c=document.createElement('canvas'), ratio=Math.min(1,384/Math.max(w,h));
  c.width=Math.max(1,Math.round(w*ratio)); c.height=Math.max(1,Math.round(h*ratio));
  const ctx=c.getContext('2d',{willReadFrequently:true});
  ctx.drawImage(source,0,0,c.width,c.height);
  const rgba=ctx.getImageData(0,0,c.width,c.height).data;
  const grey=new Float32Array(c.width*c.height);
  let sum=0,sq=0,total=0,n=0;
  for(let i=0;i<grey.length;i++){
    const j=i*4;
    sum+=grey[i]=.2126*rgba[j]+.7152*rgba[j+1]+.0722*rgba[j+2];
  }
  // Variance of the 4-neighbour Laplacian on a standard-size thumbnail.
  for(let y=1;y<c.height-1;y++) for(let x=1;x<c.width-1;x++) {
    const p=x+y*c.width;
    const lap=4*grey[p]-grey[p-1]-grey[p+1]-grey[p-c.width]-grey[p+c.width];
    total+=lap; sq+=lap*lap; n++;
  }
  const brightness=sum/grey.length, sharpness=n?sq/n-(total/n)**2:0;
  const warnings=[];
  if(brightness<57) warnings.push('Too dark. Move closer to a window.');
  if(sharpness<65) warnings.push('Possibly blurry. Hold steady and tap to focus.');
  if(Math.max(w,h)<600) warnings.push('Low resolution. Try a larger photo.');
  return {brightness,sharpness,warnings};
}
async function prepare(source,w,h) {
  if(!w||!h||w*h>64000000) throw new Error('Choose a photo smaller than 64 megapixels.');
  const {warnings}=measure(source,w,h);
  const c=document.createElement('canvas');
  for(let edge=2000;edge>=600;edge=Math.floor(edge*.8)) {
    const scale=Math.min(1,edge/Math.max(w,h));
    c.width=Math.max(1,Math.round(w*scale)); c.height=Math.max(1,Math.round(h*scale));
    const ctx=c.getContext('2d');
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(source,0,0,c.width,c.height);
    for(const q of [.93,.85,.78]){
      const data=c.toDataURL('image/jpeg',q);
      if(data.startsWith('data:image/jpeg;base64,') && data.length<700*1024*4/3)
        return {data,warnings,reviewed:!warnings.length};
    }
    await new Promise(resolve=>setTimeout(resolve,0));
  }
  throw new Error('This photo is too large. Please choose a smaller file.');
}
async function prepareFile(file) {
  if(file.size>30*1024*1024) throw new Error('Choose a photo under 30 MB.');
  let bitmap;
  try { bitmap=await createImageBitmap(file,{imageOrientation:'from-image'}); }
  catch { throw new Error('Could not open this image. Try a JPEG, PNG or WebP photo.'); }
  try { return await prepare(bitmap,bitmap.width,bitmap.height); }
  finally { bitmap.close(); }
}

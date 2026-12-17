import { pipeline, env, RawImage } from '/transformers.min.js';

env.allowRemoteModels=false;
env.allowLocalModels=true;
env.localModelPath='/models/';
env.useBrowserCache=false;
env.useWasmCache=false;
env.backends.onnx.wasm.numThreads=1;
env.backends.onnx.wasm.proxy=false;
env.backends.onnx.wasm.wasmPaths={
  mjs:new URL('/ort-wasm-simd-threaded.asyncify.mjs',location.origin).href,
  wasm:new URL('/ort-wasm-simd-threaded.asyncify.wasm',location.origin).href
};
const phrases=Object.entries({
  road:'a pothole, crack or damaged asphalt in the roadway',
  light:'a street lamp or public outdoor lighting pole',
  signal:'a traffic light at a road intersection',
  works:'road construction with temporary barriers or roadworks',
  sidewalk:'a broken pedestrian pavement, sidewalk or curb',
  transit:'a bus stop shelter or public transport stop sign',
  waste:'an overflowing trash bin or garbage dumped outdoors',
  other:'an unrelated picture without a visible urban maintenance issue'
});
let classifier;

export async function analyzePhoto(photo) {
  try {
    classifier??=pipeline('zero-shot-image-classification','Xenova/clip-vit-base-patch32',{dtype:'q8',device:'wasm'});
    const bytes=Uint8Array.from(atob(photo.split(',')[1]),char=>char.charCodeAt(0));
    const image=await RawImage.fromBlob(new Blob([bytes],{type:'image/jpeg'}));
    const results=await (await classifier)(image,phrases.map(([,text])=>text),
      {hypothesis_template:'A documentary photograph of {}.'});
    return results.slice(0,3).map(({label,score})=>({
      category:phrases.find(([,phrase])=>phrase===label)[0],
      score:Math.round(score*1000)/1000
    }));
  } catch(error) {
    classifier=null;
    throw error;
  }
}

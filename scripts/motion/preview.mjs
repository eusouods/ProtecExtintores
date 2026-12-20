// Optional demo for the local, simulated navigation test. No production data.
import {writeFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';
import gifenc from 'gifenc';
import {PNG} from 'pngjs';
const {GIFEncoder, quantize, applyPalette} = gifenc;

export async function preview({send, evaluate}, file) {
  const gif = GIFEncoder();
  async function frame(ms) {
    const {data} = await send('Page.captureScreenshot', {format:'png',optimizeForSpeed:true});
    const pixels = PNG.sync.read(Buffer.from(data,'base64'));
    const rgba = Uint8Array.from(pixels.data);
    const palette = quantize(rgba, 192, {format:'rgb444'});
    gif.writeFrame(applyPalette(rgba,palette),pixels.width,pixels.height,{palette,delay:ms,repeat:0});
  }
  await evaluate(()=>window.scrollTo({top:0,behavior:'instant'}));
  await delay(650);
  await frame(1400);
  for (const selector of ['[data-settings-open=fiscal]', '[data-fiscal-next]', '[data-fiscal-back]', '[data-settings-section=fiscal] .settings-hub-back']) {
    console.log('Prévia local', selector);
    await evaluate(sel=>{
      document.querySelector(sel).click();
      window.scrollTo({top:0,behavior:'instant'});
    },selector);
    await delay(480);
    await frame(1750);
  }
  gif.finish();
  await writeFile(file,gif.bytes(),{flag:'wx'});
  console.log('Prévia exportada',file);
}

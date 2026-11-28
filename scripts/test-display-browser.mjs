// Observe the canvas that Three.js uses as the machine's screen texture.
export async function observeDisplay(page) {
 await page.addInitScript(() => {
  const context = CanvasRenderingContext2D.prototype;
  const clear = context.fillRect;
  const draw = context.fillText;
  context.fillRect = function(x,y,w,h) {
   if(this.canvas.width===600 && this.canvas.height===480 && w===600 && h===480){
    window.ecopointScreen={lines:[],canvas:this.canvas};
   }
   return clear.call(this,x,y,w,h);
  };
  context.fillText = function(text,...args) {
   if(window.ecopointScreen?.canvas===this.canvas)window.ecopointScreen.lines.push(text);
   return draw.call(this,text,...args);
  };
 });
}
export async function hasLine(page,text,timeout=20000) {
 await page.waitForFunction(line=>window.ecopointScreen?.lines.includes(line),text,{timeout});
}

import { EventEmitter } from "node:events";

// Compare the actual draw commands. A reset must reconstruct the same drawing
// as a fresh attempt, including cases where no visible mark remains.
export class Ink extends EventEmitter {
  active = true;
  rotation = 0;
  visible = true;
  alpha = 1;
  name = "";
  commands: Array<[string, ...number[]]> = [];
  at: number[] = [];
  scale: number[] = [];
  clear() { this.commands = []; return this; }
  draw(method: string, args: number[]) { this.commands.push([method, ...args]); return this; }
  fillStyle(...args: number[]) { return this.draw("fill", args); }
  fillCircle(...args: number[]) { return this.draw("dot", args); }
  fillEllipse(...args: number[]) { return this.draw("ellipse", args); }
  fillRoundedRect(...args: number[]) { return this.draw("plate", args); }
  strokeRoundedRect(...args: number[]) { return this.draw("mount", args); }
  strokeEllipse(...args: number[]) { return this.draw("edge", args); }
  strokeCircle(...args: number[]) { return this.draw("bubble", args); }
  lineStyle(...args: number[]) { return this.draw("style", args); }
  lineBetween(...args: number[]) { return this.draw("line", args); }
  setPosition(...args: number[]) { this.at = args; return this; }
  setScale(...args: number[]) { this.scale = args; return this; }
  setAlpha(a: number) { this.alpha = a; return this; }
  setName(name: string) { this.name = name; return this; }
  setVisible(value: boolean) { this.visible = value; return this; }
  setRotation(value: number) { this.rotation = value; return this; }
  setDepth() { return this; }
  destroy() { this.active = false; this.emit("destroy"); }
  marks() { return JSON.stringify(this.commands); }
}

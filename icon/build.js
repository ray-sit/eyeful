// Renders the SVGs to every size the app and extension need. Run: bun run icons
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SIZES = [16, 24, 32, 48, 64, 128, 256];
const svg = (name) => `data:image/svg+xml;base64,${fs.readFileSync(path.join(__dirname, name)).toString('base64')}`;

/** An .ico is a directory of images; Windows accepts PNG data for each of them. */
function toIco(images) {
  const header = Buffer.alloc(6 + 16 * images.length);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(images.length, 4);
  let offset = header.length;
  images.forEach(({ size, png }, i) => {
    const at = 6 + 16 * i;
    header.writeUInt8(size % 256, at); // 0 means 256
    header.writeUInt8(size % 256, at + 1);
    header.writeUInt16LE(1, at + 4);
    header.writeUInt16LE(32, at + 6);
    header.writeUInt32LE(png.length, at + 8);
    header.writeUInt32LE(offset, at + 12);
    offset += png.length;
  });
  return Buffer.concat([header, ...images.map(({ png }) => png)]);
}

app.whenReady().then(async () => {
  const win = new BrowserWindow({ show: false });
  await win.loadURL('about:blank');
  const draw = async (size, margin = 0) => {
    const source = svg(size <= 32 ? 'eyeful-small.svg' : 'eyeful.svg');
    const inner = size - 2 * margin;
    const data = await win.webContents.executeJavaScript(`(async () => {
      const image = new Image(${inner}, ${inner});
      image.src = ${JSON.stringify(source)};
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = ${size};
      canvas.getContext('2d').drawImage(image, ${margin}, ${margin}, ${inner}, ${inner});
      return canvas.toDataURL('image/png').split(',')[1];
    })()`);
    return Buffer.from(data, 'base64');
  };

  const images = [];
  for (const size of SIZES) images.push({ size, png: await draw(size) });
  fs.writeFileSync(path.join(root, 'src', 'icon.ico'), toIco(images));

  // The Chrome Web Store wants clear space around the largest one.
  for (const [size, margin] of [[16], [32], [48], [128, 16]]) {
    fs.writeFileSync(path.join(root, 'extension', 'icons', `${size}.png`), await draw(size, margin));
  }
  app.quit();
}).catch((err) => {
  console.error(err);
  app.exit(1);
});

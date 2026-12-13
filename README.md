# Sock Puppet Stage

A knitted sock puppet on a little theater stage, running live in the browser.

- **Hand tracking (camera):** press **Use my hand**. Make a sock puppet with your hand, thumb below and fingers above. Bring thumb and fingers together to close the mouth, pull them apart to open it. Turn your hand to turn the puppet from full left, through front, to full right. **Set front** makes your current hand angle count as facing front.
- **Touch / mouse:** the facing buttons and slider, **Hold to talk** (or the space bar), **Chatter**, and drag the stage to move the puppet. Arrow keys turn and nod.

Built with three.js and MediaPipe Hand Landmarker (both loaded from jsDelivr). Works in Safari on iPhone; the camera needs the page served over https, which GitHub Pages does.

## Files

- `index.html`: the whole page.
- `puppet.json`: the puppet as glTF with its buffer embedded (made from Blender).
- `knit_normal.png`, `knit_ao.png`, `felt_normal.png`: fabric textures.
- `tools/build_sock_puppet.py`: builds the puppet in Blender by script (`pip install bpy`).
- `tools/export_web.py`: turns `sock_puppet.blend` into `puppet.json` and the textures. Expects the .blend one folder up.

## Full screen and TV

Press **Full screen** (or the F key) to hide the controls and show only the stage, sideways. Tap **Controls** in the top right corner to get them back.

On iPhone, Safari can't make a page full screen, so add the site to your home screen (Share, then Add to Home Screen) and open it from there. It opens straight to the bare stage. Turn the phone sideways and use Screen Mirroring to put it on the TV.

On a computer plugged into a TV, Full screen fills the whole TV.

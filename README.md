# Sock Puppet Stage

Knitted sock puppets on a little theater stage, running live in the browser. Several people can join one show from their own phones or computers, each with their own puppet.

- **Hand tracking (camera):** press **Use my hand**. Make a sock puppet with your hand, thumb below and fingers above. Bring thumb and fingers together to close the mouth, pull them apart to open it. Turn your hand to turn the puppet from full left, through front, to full right. **Set front** makes your current hand angle count as facing front.
- **Touch / mouse:** the facing buttons and slider, **Hold to talk** (or the space bar), **Chatter**, and drag the stage to move the puppet. Arrow keys turn and nod.

Built with three.js and MediaPipe Hand Landmarker (both loaded from jsDelivr). Works in Safari on iPhone; the camera needs the page served over https, which GitHub Pages does.

## Files

- `index.html`: the page: stage, controls, picker and Play together.
- `puppets.js`: the eight puppet looks (knit patterns, eyes, ears, hair, noses) and the code that draws each one.
- `room.js`: shows with a 4-letter code, passed between screens over two free public MQTT relays.
- `vendor/qrcode.mjs`: QR code maker (qrcode-generator 1.4.4, MIT licence).
- `puppet.json`: the puppet as glTF with its buffer embedded (made from Blender).
- `knit_normal.png`, `knit_ao.png`, `felt_normal.png`: fabric textures.
- `tools/build_sock_puppet.py`: builds the puppet in Blender by script (`pip install bpy`).
- `tools/export_web.py`: turns `sock_puppet.blend` into `puppet.json` and the textures. Expects the .blend one folder up.

## Full screen and TV

Press **Full screen** (or the F key) to hide the controls and show only the stage, sideways. Tap **Controls** in the top right corner to get them back.

On iPhone, Safari can't make a page full screen, so add the site to your home screen (Share, then Add to Home Screen) and open it from there. It opens straight to the bare stage. Turn the phone sideways and use Screen Mirroring to put it on the TV.

On a computer plugged into a TV, Full screen fills the whole TV.

## Puppets

Press **Puppets** to pick one of eight: Teal Classic, Candy Stripe, Oatmeal, Professor Argyle, Rainbow, Midnight, Mustard and Lilac Dots. Your pick is remembered on that device.

## Play together

1. On the TV or the big screen, press **Play together**, then **Use this screen as the TV**. It goes full screen and shows only the stage, with a QR code and a 4-letter show code in the corner (press Q to hide or show them).
2. Each friend scans the QR code with their phone, or opens the site, presses **Play together** and types the code.
3. They pick a puppet, type a name if they like, and press **Go on stage**. With **Use my hand** ticked, the phone's camera works the puppet.

**Start a show** does the same but keeps you on stage as a performer. Up to six puppets fit on the stage; the stage widens as each one comes on. Anyone else can join as a watcher with **Just watch**.

There are no accounts and no server of our own. Screens find each other through two free public relays (HiveMQ and EMQX) at the same time, so if one is down the other carries the show. Only puppet moves are sent, never camera pictures. Anyone who knows or guesses a show's code could watch or join it, so start a new show for each get-together.

## Install it on a phone

The site is an installable web app (manifest, icons and a service worker), so it opens full screen like an app and works offline after the first visit.

- **iPhone / iPad (Safari):** Share button, then **Add to Home Screen**.
- **Android (Chrome):** menu (⋮), then **Install app** (or **Add to Home screen**).
## Seen the tour? Suggest a change

This app gets better with ideas from the people who use it.

- **Suggest a change:** tap the button in the app, or [open a suggestion](https://github.com/markplaga/Sock-Puppet-Stage/issues/new?template=suggestion.yml). Approved ideas get built, with your name on them.
- **Show what you made:** post it in [Show and tell](https://github.com/markplaga/Sock-Puppet-Stage/discussions/categories/show-and-tell), or tag Mark's Workshop on Instagram.

### Ideas from the community

<!-- Add one line per shipped suggestion: - Feature name, suggested by @username (#issue) -->
_Yours could be first._

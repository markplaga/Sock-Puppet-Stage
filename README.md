# Sock Puppet Stage

Knitted sock puppets on a little theater stage, running live in the browser. Several people can join one show from their own phones or computers, each with their own puppet.

- **Hand tracking (camera):** press **Use my hand**. Make a sock puppet with your hand, thumb below and fingers above. Bring thumb and fingers together to close the mouth, pull them apart to open it. Turn your hand to turn the puppet from full left, through front, to full right. **Set front** makes your current hand angle count as facing front.
- **Touch / mouse:** the facing buttons and slider, **Hold to talk** (or the space bar), **Chatter**, and drag the stage to move the puppet. Arrow keys turn and nod.

Built with three.js and MediaPipe Hand Landmarker (both loaded from jsDelivr). Works in Safari on iPhone; the camera needs the page served over https, which GitHub Pages does.

## Files

- `index.html`: the page: stage, controls, picker and Play together.
- `puppets.js`: the first eleven puppet looks (knit patterns, eyes, ears, hair, noses, caps) and the code that draws each one.
- `wardrobe.js`: the newer looks (Argyle Grandpa, Knit Dragon, Wool Sheep and more): fabrics such as felt, velvet, fur and denim, plus each look's hats, hair, glasses and other sewn-on parts. `LIVE` at the bottom of the file says how many of them show.
- `room.js`: shows with a 4-letter code, passed between screens over two free public MQTT relays.
- `vendor/qrcode.mjs`: QR code maker (qrcode-generator 1.4.4, MIT licence).
- `puppet.json`: the puppet as glTF with its buffer embedded (made from Blender).
- `monkey.json`: the sock monkey's stuffed muzzle, red heel lips and ears, skinned to the same rig (made from Blender).
- `knit_normal.png`, `knit_ao.png`, `felt_normal.png`: fabric textures.
- `tools/build_sock_puppet.py`: builds the puppet in Blender by script (`pip install bpy`).
- `tools/export_web.py`: turns `sock_puppet.blend` into `puppet.json` and the textures. Expects the .blend one folder up.
- `tools/build_sock_monkey.py`: builds the sock monkey parts in Blender on top of the plain puppet, writes `monkey.json` and renders a still.

## Full screen and TV

Press **Full screen** (or the F key) to hide the controls and show only the stage, sideways. Tap **Controls** in the top right corner to get them back.

On iPhone, Safari can't make a page full screen, so add the site to your home screen (Share, then Add to Home Screen) and open it from there. It opens straight to the bare stage. Turn the phone sideways and use Screen Mirroring to put it on the TV.

On a computer plugged into a TV, Full screen fills the whole TV.

## Camera angle

The audience looks down on the stage from above, at 38 degrees, so the eyes, buttons and ears on top of each puppet's head face you. To try another angle, add `?tilt=` and a number of degrees to the address, for example `markplaga.github.io/Sock-Puppet-Stage/?tilt=25` (0 looks straight on, 70 is the most).

## Puppets

Press **Puppets** to pick one of 41. The buttons along the top (All, Classics, People, Animals, Creatures) narrow the list; on a phone the cards show three across. The Classics are Teal Classic, Candy Stripe, Oatmeal, Professor Argyle, Rainbow, Midnight, Mustard, Lilac Dots, Sock Monkey, Raggedy Ann and Raggedy Andy. The other 30 are original looks in other fabrics: Argyle Grandpa, Toe-Sock Jester, Tube-Sock Coach, Fuzzy Monster, Knit Dragon, Velvet Opera Diva, Button-Eyed Ragdoll, Wool Sheep, Felt Owl Professor, Denim Cowboy, Mohair Mad Scientist, Corduroy Bear, Sequin Fish, Fleece Snowman, Tweed Detective, Silk Ghost, Chenille Caterpillar, Plaid Lumberjack, Pom-Pom Alien, Terrycloth Pirate, Lace Grandma, Faux-Fur Lion, Spandex Superhero, Burlap Scarecrow, Tie-Dye Hippie, Velour Robot, Herringbone Butler, Felt Frog Prince, Patchwork Quilt Cat and Glow Yarn Night Critter. The cards' pictures are drawn after the stage opens, a few at a time. The two rag dolls follow Johnny Gruelle's original storybook drawings (Raggedy Ann Stories, 1918; Raggedy Andy Stories, 1920). Your pick is remembered on that device.

**Two puppets, one on each hand:** in **Puppets**, choose **Two puppets, one on each hand**. Pick a puppet for **Left hand**, then one for **Right hand** (**Swap hands** trades them). With **Use my hand** on, the camera follows both hands: your left hand works the puppet on the left of the stage, your right hand the one on the right, and each hand has its own half of the camera picture to move in. The little camera preview marks each hand L or R. Without the camera, **Buttons: right puppet / left puppet** says which puppet the talk button, facing and dragging move. In a shared show both puppets appear for everyone and count as two of the six places on stage.

## Play together

1. On the TV or the big screen, press **Play together**, then **Use this screen as the TV**. It goes full screen and shows only the stage, with a QR code and a 4-letter show code in the corner (press Q to hide or show them).
2. Each friend scans the QR code with their phone, or opens the site, presses **Play together** and types the code.
3. They pick a puppet, type a name if they like, and press **Go on stage**. With **Use my hand** ticked, the phone's camera works the puppet.

**Start a show** does the same but keeps you on stage as a performer. Up to six puppets fit on the stage (someone working two puppets takes two places); the stage widens as each one comes on. Anyone else can join as a watcher with **Just watch**.

There are no accounts and no server of our own. Screens find each other through two free public relays (HiveMQ and EMQX) at the same time, so if one is down the other carries the show. Only puppet moves are sent, never camera pictures. Anyone who knows or guesses a show's code could watch or join it, so start a new show for each get-together.

## Install it on a phone

The site is an installable web app (manifest, icons and a service worker), so it opens full screen like an app and works offline after the first visit.

- **iPhone / iPad (Safari):** Share button, then **Add to Home Screen**.
- **Android (Chrome):** menu (⋮), then **Install app** (or **Add to Home screen**).

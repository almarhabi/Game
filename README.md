# Neo Jeddah

A first-person life simulator in a rain-soaked, neon-lit future Jeddah. It runs in the browser on WebGL 2. The city lives at night: the clock runs from dusk to dawn, then the next evening begins.

You start with a small flat, an old car and SAR 850. Take delivery, taxi and street-race jobs, look after yourself, buy better cars, and explore the city, its night souq and the corniche.

## Play it

```bash
npm install
npm run dev        # then open http://localhost:5173
```

For a production copy, run `npm run build` and then `npm run preview`. The `dist` folder is a static site that works from any web server and any sub-path.

To put it online, set Settings > Pages > Source to **GitHub Actions** once. After that, every push to `main` builds the game and deploys it to GitHub Pages (`.github/workflows/pages.yml`).

You need a desktop browser with WebGL 2 and a dedicated graphics card for High and above. The first load is about 195 MB, and the rest of the crowd (about 45 MB) arrives while you play.

## Controls

| Key | Action |
| --- | --- |
| W A S D | Walk, or drive and steer |
| Shift / Space / C | Run / jump or handbrake / crouch or change car camera |
| E | Interact, enter or leave the car |
| Tab, M | Phone, map |
| L, H, R, Z X, G | Headlights, horn, radio, indicators, recover an overturned car |

Gamepads and touch screens work too.

**iPads and other tablets.** Safari on an iPad does not offer 32-bit float render targets. The game then keeps the few values that need full precision as integer bits and uses 16-bit floats for everything else. Tablets start on Medium, or Low without a strong graphics chip. High and Ultra can be chosen in the settings, Extreme cannot. If the browser closes the page for lack of memory, the next visit starts on Low with smaller textures.

## Graphics

| Preset | What it adds |
| --- | --- |
| Low | Baked and bounced city light, light probes, screen-space occlusion and reflections |
| Medium | A second, mirrored view of the city that fills wet streets and the sea where screen-space reflections run out |
| High | Shadow maps for the 16 lamps that matter most around you, light shafts in haze and rain |
| Ultra, Cinematic | Contact-hardening shadows, denser volumetrics, supersampling |
| Extreme | Rays traced through a bounding volume hierarchy of the city: reflections, indirect light and sun shadows |

**About ray tracing.** Browsers do not give web pages access to RTX or DXR ray-tracing hardware. Extreme therefore traces its rays in an ordinary shader. The rays are real, but it is much slower than hardware ray tracing in a native game. Every other preset is rasterised, wet-street reflections included. The rooms behind windows were path traced offline in Blender Cycles and are shown with depth in real time.

## Code map

| Folder | Contents |
| --- | --- |
| `src/render` | Deferred pipeline, sky, lamps, shadows, reflections, volumetrics, ray tracer |
| `src/world` | City, buildings, shops, souq, apartment, materials |
| `src/sim` | Vehicle physics, traffic, pedestrians, walking |
| `src/game`, `src/ui`, `src/audio` | Jobs, economy, saves, weather, interface, synthesised sound |
| `tools` | Offline asset pipeline |

Asset sources and licences are in [docs/CREDITS.md](docs/CREDITS.md).

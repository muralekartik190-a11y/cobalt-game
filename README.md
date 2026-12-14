# Cobalt Pressure: Mine Escape

A single-screen HTML5 Canvas platform game. Equalize the mine's pressure tanks,
cross the timed safety barriers, and escape all five sectors.

## Play

Open `index.html` in a modern browser. No build step or external dependencies
are required. The game also works from a local static web server.

## Controls

| Key | Action |
| --- | --- |
| Left / Right arrows or A / D | Move |
| Space, Up arrow, or W | Jump |
| E | Increase pressure at the nearest valve |
| Shift + E | Decrease pressure at the nearest valve |
| P or Escape | Pause or resume |
| ? | Open the field guide during a shift or pause |
| R | Restart the current sector |
| Enter | Start, continue, or resume from a result screen |
| Left / Right arrows or A / D | Select an unlocked sector on the title screen |
| 1–5 | Select an unlocked sector directly |
| X twice | Reset saved progress from the title screen (any other key cancels) |
| M | Toggle game sound effects |

Move close to a labeled valve before changing its tank. Match each tank's
pressure target, then reach the airlock before the timer expires. The U-tube
manometers show pressure differences; linked tanks that remain too far apart
build strain and can blow out.

## Sectors

1. **Pressure Training** — learn the valve and equalization controls.
2. **Barrier Timing** — cross a barrier during its cyan window; red and amber
   barriers block the route. Each state also has a distinct stripe/dot pattern
   and text label.
3. **Linked Tank Network** — equalize a linked pair before pressure strain
   becomes critical.
4. **Magnetic Mine** — manage linked pressure while jumping over loose ore
   during tremors.
5. **Final Pressure Crisis** — balance three linked tanks, avoid ore, and time
   two barriers.

Sectors unlock in order after the previous sector is completed. The highest
unlocked sector and campaign score are saved in browser `localStorage` under
`cobalt-pressure-mine-escape`.

The game honors the operating system's `prefers-reduced-motion` setting by
removing screen shake and reducing animated movement effects.

## Tests

Run the dependency-free game logic smoke tests with Node.js:

```powershell
node --test
```

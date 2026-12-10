# Virtual Pet ("Питомец") — Design & Architecture Concept

Saved per Ivan's request on 2026-12-10 for future implementation as the central core around which **Kirill World ("Мир Кирилла")** evolves.

---

## 1. Core Idea & Role in the App

- **Hub entry**: A dedicated large button **«Питомец»** on the main hub (`game/web/games.json` -> `/games/pet/`).
  - With 6 cards total (`Мультики`, `Питомец`, `Пазлы`, `Гонки`, `Мастерская`, `Картинки`), `game/web/index.html` fits a clean 2x3 landscape grid on the 1920x1200 tablet with zero scrolling and extra-large toddler touch targets.
- **First launch (Pet Selection)**:
  - If no pet is selected yet in `localStorage` (`kw:pet:selected`), show **«Выбери друга!»** with 3–4 expressive, illustrated cartoon characters (e.g., Puppy 🐶, Kitten 🐱, Baby Dino/Dragon 🦖, Bear Cub 🐻).
  - A small collar/house switcher icon lets the child/parent pick another pet later without losing unlocked room items or cooked food.
- **Target audience**: Toddler (~2.5 years old) — zero reading required; everything relies on expressive visuals, drag-and-drop / direct touch reactions, synth sounds (`kw.sound`), and spoken Russian voice cues (`kw.say`).

---

## 2. Three Gameplay & Workshop-Link Strategies

### Option A — Shared Pantry & Living Room ("Общий холодильник и живой домик")
- Every recipe or craft finished in **Мастерская** (`/games/workshop/`) saves tangible items into a shared `localStorage` inventory (`kw:inventory`):
  - **Kitchen & Garden food** (`pizza`, `soup`, `salad`, `cake`, `pancakes`, `sandwich`, `juice`, `omelet`, `orchard` apples/pears) stock the pet's fridge/shelf.
  - Dragging a dish to the pet's mouth makes the pet open its mouth, chew with happy sound effects, and react joyfully.
  - Starter fallback: at least a basic apple is always available so the child never hits a dead end, plus a big **«🍳 Приготовить»** button jumps straight to the Workshop Kitchen (`?from=pet`) and returns automatically to the pet holding the freshly cooked dish.
  - **Build, Garage & Garden crafts** (`toy-light` star lamp, `shelf` with book, `painting` rainbow, `flower` sunflower pot, `lantern`) appear permanently inside the pet's room as interactive decorations (toggle the nightlight before sleep, water the sunflower, roll the toy car).
- Direct care on the pet screen: petting/tickling, bouncing a ball, washing with a soapy sponge + bubbles + shower rinse, and tucking under a blanket to sleep.

### Option B — Wish Bubble Quest Loop ("Пузырь желаний": Заказ -> Мастерская -> Радость)
- Above the pet appears a large visual thought bubble showing what the pet wants right now (e.g., pancakes 🥞, orange juice 🍊, bath bubbles 🫧, nightlight 🌟 before sleep, fixing its toy car wheel 🛞).
- Tapping the bubble opens that exact scenario in **Мастерская** (with a mini pet avatar cheering in the corner), and finishing the scenario immediately transitions back to the pet eating, playing with, or using what the child just made.

### Option C — Hybrid Core ("Живой дом + желания") — Recommended
- Combines **Option A + Option B**:
  1. **Persistent cozy room** upgraded by Workshop crafts + **stocked fridge** filled by Kitchen/Garden cooking + **free sandbox play** (petting, ball, bath, sleep) at any time.
  2. **Periodic wish bubble** offering a clear 1-tap quest into a matching Workshop scenario with automatic return and celebration.
  3. **Future expansion hook** for all other sections of Kirill World:
     - Solving a vehicle/animal puzzle in **Пазлы** puts that toy on the pet's shelf/rug.
     - Viewing themes in **Картинки** unlocks stickers/posters in the pet's album.
     - Collecting stars in **Гонки** unlocks treats, hats, or room themes for the pet.

---

## 3. Character Art & Animation Options

1. **AI-Illustrated Storybook Characters + Layered Canvas/SVG Overlays**:
   - Generate warm, high-detail cartoon character illustrations and a cozy room background (consistent storybook style) with distinct emotion/action states (idle/happy, hungry/mouth open, chewing, soapy bath, sleeping) plus animated particles (hearts, crumbs, bubbles, `Zzz`).
2. **Full Multi-Part Vector Rig (60 FPS Interactive SVG Puppet)**:
   - Layered vector body parts (head, ears, blinking eyes tracking the child's finger, opening mouth, wagging tail, breathing belly) in a clean *Toca Boca* / 2D cartoon aesthetic with instant physics response to every touch.
